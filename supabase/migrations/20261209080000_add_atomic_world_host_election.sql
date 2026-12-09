-- Atomic host election. The caller must be the oldest live non-host member
-- and must present the exact latest verified production snapshot manifest.
create or replace function public.claim_world_host(
  p_session_id uuid,
  p_user_id uuid,
  p_expected_epoch bigint,
  p_snapshot_id uuid,
  p_snapshot_checksum text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session private.world_sessions%rowtype;
  v_host_seen timestamptz;
  v_host_status text;
  v_candidate uuid;
  v_snapshot private.world_snapshots%rowtype;
  v_latest_id uuid;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_session_id is null or p_user_id is null or p_expected_epoch is null
     or p_expected_epoch < 1 or p_snapshot_id is null
     or p_snapshot_checksum is null or p_snapshot_checksum !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_host_claim' using errcode='22023';
  end if;

  select * into v_session
    from private.world_sessions
   where session_id=p_session_id
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok',false,'reason','session_not_found');
  end if;
  if v_session.status <> 'active' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','session_not_active');
  end if;
  if v_session.epoch <> p_expected_epoch then
    return pg_catalog.jsonb_build_object('ok',false,'reason','epoch_conflict','epoch',v_session.epoch);
  end if;

  select member_status,last_seen_at into v_host_status,v_host_seen
    from private.world_members
   where session_id=p_session_id and user_id=v_session.host_user_id
     and left_at is null
   for update;

  if found and v_host_status='online' and v_host_seen > v_now - interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','host_still_active');
  end if;
  if found and v_host_seen > v_now - interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','host_not_expired');
  end if;

  select user_id into v_candidate
    from private.world_members
   where session_id=p_session_id
     and user_id<>v_session.host_user_id
     and member_status='online'
     and left_at is null
     and last_seen_at > v_now - interval '45 seconds'
   order by joined_at asc,user_id asc
   limit 1;

  if v_candidate is null then
    return pg_catalog.jsonb_build_object('ok',false,'reason','no_eligible_candidate');
  end if;
  if v_candidate <> p_user_id then
    return pg_catalog.jsonb_build_object('ok',false,'reason','not_elected_candidate');
  end if;

  select * into v_snapshot
    from private.world_snapshots
   where session_id=p_session_id
     and status='complete'
     and is_test=false
     and storage_path is not null
     and checksum is not null
     and size_bytes between 1 and 20971520
   order by epoch desc,revision desc,created_at desc
   limit 1;

  if not found or v_snapshot.snapshot_id<>p_snapshot_id
     or v_snapshot.checksum<>p_snapshot_checksum
     or v_snapshot.epoch>v_session.epoch
     or (v_snapshot.epoch=v_session.epoch and v_snapshot.revision>=v_session.revision) then
    return pg_catalog.jsonb_build_object('ok',false,'reason','latest_snapshot_required');
  end if;

  if v_session.epoch >= 9007199254740991 then
    raise exception 'world_epoch_limit' using errcode='22003';
  end if;

  update private.world_sessions
     set host_user_id=p_user_id,
         epoch=epoch+1,
         revision=0,
         status='recovering',
         updated_at=v_now
   where session_id=p_session_id
     and host_user_id=v_session.host_user_id
     and epoch=p_expected_epoch
     and status='active';

  if not found then
    return pg_catalog.jsonb_build_object('ok',false,'reason','election_conflict');
  end if;

  return pg_catalog.jsonb_build_object(
    'ok',true,
    'host_user_id',p_user_id,
    'previous_host_user_id',v_session.host_user_id,
    'epoch',v_session.epoch+1,
    'revision',0,
    'status','recovering',
    'snapshot_id',v_snapshot.snapshot_id,
    'snapshot_epoch',v_snapshot.epoch,
    'snapshot_revision',v_snapshot.revision,
    'checksum',v_snapshot.checksum,
    'size_bytes',v_snapshot.size_bytes,
    'storage_path',v_snapshot.storage_path,
    'format_version',v_snapshot.format_version
  );
end;
$$;

create or replace function public.complete_world_host_recovery(
  p_session_id uuid,
  p_user_id uuid,
  p_epoch bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_host uuid;
  v_seen timestamptz;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null or p_epoch<2 then
    raise exception 'invalid_recovery_confirmation' using errcode='22023';
  end if;

  select status,host_user_id into v_status,v_host
    from private.world_sessions
   where session_id=p_session_id
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok',false,'reason','session_not_found');
  end if;
  if v_host<>p_user_id or v_status<>'recovering' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','host_recovery_not_owned');
  end if;

  select last_seen_at into v_seen
    from private.world_members
   where session_id=p_session_id and user_id=p_user_id
     and member_status='online' and left_at is null
   for update;

  if not found or v_seen <= pg_catalog.clock_timestamp()-interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','new_host_not_active');
  end if;

  update private.world_sessions
     set status='active',updated_at=pg_catalog.clock_timestamp()
   where session_id=p_session_id and host_user_id=p_user_id
     and epoch=p_epoch and status='recovering';

  if not found then
    return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_epoch_conflict');
  end if;

  return pg_catalog.jsonb_build_object('ok',true,'status','active','host_user_id',p_user_id,'epoch',p_epoch);
end;
$$;

revoke all on function public.claim_world_host(uuid,uuid,bigint,uuid,text) from public,anon,authenticated;
revoke all on function public.complete_world_host_recovery(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.claim_world_host(uuid,uuid,bigint,uuid,text) to service_role;
grant execute on function public.complete_world_host_recovery(uuid,uuid,bigint) to service_role;
