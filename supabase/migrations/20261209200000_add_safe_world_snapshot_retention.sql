alter table private.world_snapshots
  add column if not exists cleanup_pending boolean not null default false;

create or replace function public.claim_world_snapshot_retention(
  p_session_id uuid, p_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_host uuid; v_status text; v_result jsonb;
begin
  if p_session_id is null or p_user_id is null then
    raise exception 'invalid_snapshot_retention_request' using errcode='22023';
  end if;
  select host_user_id,status into v_host,v_status
  from private.world_sessions where session_id=p_session_id for update;
  if not found then raise exception 'world_session_not_found' using errcode='P0002'; end if;
  if v_host<>p_user_id then raise exception 'snapshot_host_required' using errcode='42501'; end if;
  if v_status not in ('active','recovering') then
    raise exception 'world_session_not_active' using errcode='55000';
  end if;

  with ranked as (
    select s.snapshot_id,
      row_number() over (order by s.epoch desc,s.revision desc,s.created_at desc,s.snapshot_id desc) as position
    from private.world_snapshots s
    where s.session_id=p_session_id and s.status='complete' and s.is_test=false
      and s.cleanup_pending=false
  ), marked as (
    update private.world_snapshots s set cleanup_pending=true
    from ranked r
    join private.world_storage_reservations res
      on res.snapshot_id=r.snapshot_id and res.status='finalized'
    where s.snapshot_id=r.snapshot_id and r.position>3
      and s.storage_path=res.storage_path
      and s.size_bytes between 1 and 20971520
    returning s.snapshot_id,s.session_id,s.storage_path,s.size_bytes,
      res.reservation_id,s.epoch,s.revision
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'snapshot_id',snapshot_id,'session_id',session_id,'storage_path',storage_path,
    'size_bytes',size_bytes,'reservation_id',reservation_id,'epoch',epoch,'revision',revision
  )), '[]'::jsonb) into v_result from marked;
  return v_result;
end;
$function$;

create or replace function public.finalize_world_snapshot_retention(
  p_snapshot_id uuid,p_session_id uuid,p_user_id uuid,p_storage_removed boolean
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_host uuid; v_status text;
  v_snapshot private.world_snapshots%rowtype;
  v_res private.world_storage_reservations%rowtype;
begin
  if p_snapshot_id is null or p_session_id is null or p_user_id is null
    or p_storage_removed is distinct from true then
    raise exception 'invalid_snapshot_retention_finalize' using errcode='22023';
  end if;
  select host_user_id,status into v_host,v_status
  from private.world_sessions where session_id=p_session_id for update;
  if not found then raise exception 'world_session_not_found' using errcode='P0002'; end if;
  if v_host<>p_user_id then raise exception 'snapshot_host_required' using errcode='42501'; end if;
  if v_status not in ('active','recovering') then
    raise exception 'world_session_not_active' using errcode='55000';
  end if;

  select * into v_snapshot from private.world_snapshots
  where snapshot_id=p_snapshot_id and session_id=p_session_id for update;
  if not found then return pg_catalog.jsonb_build_object('ok',true,'already_removed',true); end if;
  if v_snapshot.is_test or v_snapshot.status<>'complete' or not v_snapshot.cleanup_pending
    or v_snapshot.size_bytes is null or v_snapshot.size_bytes<1
    or v_snapshot.storage_path is null then
    raise exception 'snapshot_not_eligible_for_retention' using errcode='55000';
  end if;
  if exists (
    select 1 from (
      select snapshot_id,row_number() over (
        order by epoch desc,revision desc,created_at desc,snapshot_id desc
      ) as position
      from private.world_snapshots
      where session_id=p_session_id and status='complete' and is_test=false
    ) ranked where ranked.snapshot_id=p_snapshot_id and ranked.position<=3
  ) then raise exception 'snapshot_is_within_retention_window' using errcode='55000'; end if;

  select * into v_res from private.world_storage_reservations
  where snapshot_id=p_snapshot_id and status='finalized'
    and storage_path=v_snapshot.storage_path for update;
  if not found then raise exception 'snapshot_reservation_not_found' using errcode='P0002'; end if;
  perform 1 from private.world_storage_quota where singleton=true for update;
  if not found then raise exception 'storage_quota_unavailable' using errcode='55000'; end if;
  update private.world_storage_quota
  set used_bytes=used_bytes-v_snapshot.size_bytes,updated_at=pg_catalog.clock_timestamp()
  where singleton=true and used_bytes>=v_snapshot.size_bytes;
  if not found then raise exception 'storage_quota_inconsistent' using errcode='55000'; end if;
  delete from private.world_storage_reservations where reservation_id=v_res.reservation_id;
  delete from private.world_snapshots where snapshot_id=p_snapshot_id;
  return pg_catalog.jsonb_build_object('ok',true,'snapshot_id',p_snapshot_id,
    'freed_bytes',v_snapshot.size_bytes);
end;
$function$;

create or replace function public.get_latest_world_snapshot(p_session_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_result jsonb;
begin
  if p_session_id is null or p_user_id is null then
    raise exception 'invalid_snapshot_lookup' using errcode='22023';
  end if;
  select pg_catalog.jsonb_build_object(
    'snapshot_id',s.snapshot_id,'session_id',s.session_id,'epoch',s.epoch,
    'revision',s.revision,'checksum',s.checksum,'size_bytes',s.size_bytes,
    'format_version',s.format_version,'storage_path',s.storage_path,'created_at',s.created_at
  ) into v_result
  from private.world_snapshots s
  join private.world_sessions w on w.session_id=s.session_id
  join private.world_members m on m.session_id=s.session_id
  where s.session_id=p_session_id and s.status='complete' and s.is_test=false
    and s.cleanup_pending=false and s.storage_path is not null and s.checksum is not null
    and s.size_bytes between 1 and 20971520 and w.status in ('active','recovering')
    and m.user_id=p_user_id and m.member_status in ('online','disconnected') and m.left_at is null
    and (s.epoch<w.epoch or (s.epoch=w.epoch and s.revision<w.revision))
  order by s.epoch desc,s.revision desc,s.created_at desc limit 1;
  return v_result;
end;
$$;

create or replace function public.complete_world_host_recovery(
  p_session_id uuid,p_user_id uuid,p_epoch bigint
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_status text; v_host uuid; v_seen timestamptz; v_revision bigint; v_snapshot_id uuid;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null or p_epoch<2 then
    raise exception 'invalid_recovery_confirmation' using errcode='22023';
  end if;
  select status,host_user_id,revision into v_status,v_host,v_revision
  from private.world_sessions where session_id=p_session_id for update;
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','session_not_found'); end if;
  if v_host<>p_user_id or v_status<>'recovering' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','host_recovery_not_owned');
  end if;
  if (select epoch from private.world_sessions where session_id=p_session_id)<>p_epoch then
    return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_epoch_conflict');
  end if;
  select last_seen_at into v_seen from private.world_members
  where session_id=p_session_id and user_id=p_user_id and member_status='online' and left_at is null
  for update;
  if not found or v_seen<=pg_catalog.clock_timestamp()-interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','new_host_not_active');
  end if;
  select snapshot_id into v_snapshot_id from private.world_snapshots
  where session_id=p_session_id and epoch=p_epoch and revision<v_revision
    and status='complete' and is_test=false and cleanup_pending=false
    and storage_path is not null and checksum ~ '^[0-9a-f]{64}$'
    and size_bytes between 1 and 20971520
  order by revision desc,created_at desc limit 1;
  if v_snapshot_id is null then
    return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_snapshot_required');
  end if;
  update private.world_sessions set status='active',updated_at=pg_catalog.clock_timestamp()
  where session_id=p_session_id and host_user_id=p_user_id and epoch=p_epoch and status='recovering';
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_epoch_conflict'); end if;
  return pg_catalog.jsonb_build_object('ok',true,'status','active','host_user_id',p_user_id,
    'epoch',p_epoch,'snapshot_id',v_snapshot_id,'revision',v_revision);
end;
$function$;

revoke all on function public.claim_world_snapshot_retention(uuid,uuid) from public,anon,authenticated;
revoke all on function public.finalize_world_snapshot_retention(uuid,uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.get_latest_world_snapshot(uuid,uuid) from public,anon,authenticated;
revoke all on function public.complete_world_host_recovery(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.claim_world_snapshot_retention(uuid,uuid) to service_role;
grant execute on function public.finalize_world_snapshot_retention(uuid,uuid,uuid,boolean) to service_role;
grant execute on function public.get_latest_world_snapshot(uuid,uuid) to service_role;
grant execute on function public.complete_world_host_recovery(uuid,uuid,bigint) to service_role;
