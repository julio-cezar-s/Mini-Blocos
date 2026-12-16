-- Keep a recovering session closed until its new host has stored a snapshot
-- in the newly claimed epoch. Recovery uploads are allowed while status='recovering'.

create or replace function public.reserve_world_snapshot(
  p_session_id uuid, p_user_id uuid, p_epoch bigint, p_revision bigint, p_size_bytes bigint
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_host uuid; v_status text; v_epoch bigint; v_revision bigint;
  v_max bigint; v_used bigint; v_reserved bigint; v_expired bigint;
  v_id uuid:=pg_catalog.gen_random_uuid(); v_path text; v_expires timestamptz; v_snapshot uuid;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null or p_revision is null
    or p_size_bytes is null or p_epoch<1 or p_revision<0 or p_size_bytes<1 or p_size_bytes>20971520 then
    raise exception 'invalid_reservation_request' using errcode='22023';
  end if;
  select host_user_id,status,epoch,revision into v_host,v_status,v_epoch,v_revision
    from private.world_sessions where session_id=p_session_id for update;
  if not found then raise exception 'world_session_not_found' using errcode='P0002'; end if;
  if v_host<>p_user_id then raise exception 'snapshot_host_required' using errcode='42501'; end if;
  if v_status not in ('active','recovering') then raise exception 'world_session_not_active' using errcode='55000'; end if;
  if p_epoch<>v_epoch or p_revision<>v_revision then raise exception 'world_version_conflict' using errcode='40001'; end if;
  select max_bytes,used_bytes,reserved_bytes into v_max,v_used,v_reserved
    from private.world_storage_quota where singleton=true for update;
  if not found then raise exception 'storage_quota_unavailable' using errcode='55000'; end if;
  select coalesce(sum(reserved_bytes),0) into v_expired from private.world_storage_reservations
    where status='reserved' and expires_at<=pg_catalog.clock_timestamp();
  update private.world_storage_reservations set status='released'
    where status='reserved' and expires_at<=pg_catalog.clock_timestamp();
  update private.world_snapshots set status='failed'
    where snapshot_id in (select snapshot_id from private.world_storage_reservations
      where status='released' and expires_at<=pg_catalog.clock_timestamp() and snapshot_id is not null);
  v_reserved:=v_reserved-v_expired;
  if v_reserved<0 then raise exception 'storage_quota_inconsistent' using errcode='55000'; end if;
  if v_used+v_reserved+p_size_bytes>v_max then raise exception 'storage_quota_exceeded' using errcode='P0001'; end if;
  v_path:=p_session_id::text||'/'||p_epoch::text||'/'||p_revision::text||'/'||v_id::text||'.bin';
  v_expires:=pg_catalog.clock_timestamp()+interval '30 minutes';
  insert into private.world_snapshots(session_id,epoch,revision,payload,created_by,status,storage_path,size_bytes,format_version)
    values(p_session_id,p_epoch,p_revision,'{}'::jsonb,p_user_id,'pending',v_path,p_size_bytes,1)
    returning snapshot_id into v_snapshot;
  insert into private.world_storage_reservations(reservation_id,session_id,user_id,storage_path,reserved_bytes,status,expires_at,epoch,revision,snapshot_id)
    values(v_id,p_session_id,p_user_id,v_path,p_size_bytes,'reserved',v_expires,p_epoch,p_revision,v_snapshot);
  update private.world_storage_quota set reserved_bytes=v_reserved+p_size_bytes,updated_at=pg_catalog.clock_timestamp()
    where singleton=true;
  return pg_catalog.jsonb_build_object('reservation_id',v_id,'snapshot_id',v_snapshot,'storage_path',v_path,
    'reserved_bytes',p_size_bytes,'expires_at',v_expires,'epoch',p_epoch,'revision',p_revision);
exception when unique_violation then
  raise exception 'snapshot_revision_already_reserved' using errcode='23505';
end; $function$;

create or replace function public.finalize_world_snapshot(
  p_reservation_id uuid, p_user_id uuid, p_actual_size bigint, p_checksum text
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_session_id uuid; v_host uuid; v_session_status text; v_epoch bigint; v_revision bigint;
  v_res private.world_storage_reservations%rowtype;
  v_snapshot_status text; v_snapshot_checksum text; v_snapshot_size bigint;
begin
  if p_reservation_id is null or p_user_id is null or p_actual_size is null
    or p_actual_size<1 or p_actual_size>20971520 or p_checksum is null
    or p_checksum !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_snapshot_confirmation' using errcode='22023';
  end if;
  select session_id into v_session_id from private.world_storage_reservations
    where reservation_id=p_reservation_id and user_id=p_user_id;
  if not found then raise exception 'reservation_not_found' using errcode='P0002'; end if;
  select host_user_id,status,epoch,revision into v_host,v_session_status,v_epoch,v_revision
    from private.world_sessions where session_id=v_session_id for update;
  if not found then raise exception 'world_session_not_found' using errcode='P0002'; end if;
  perform 1 from private.world_storage_quota where singleton=true for update;
  if not found then raise exception 'storage_quota_unavailable' using errcode='55000'; end if;
  select * into v_res from private.world_storage_reservations
    where reservation_id=p_reservation_id and user_id=p_user_id for update;
  if not found then raise exception 'reservation_not_found' using errcode='P0002'; end if;
  if v_res.status='finalized' then
    select status,checksum,size_bytes into v_snapshot_status,v_snapshot_checksum,v_snapshot_size
      from private.world_snapshots where snapshot_id=v_res.snapshot_id;
    if v_snapshot_status='complete' and v_snapshot_checksum=p_checksum and v_snapshot_size=p_actual_size then
      return pg_catalog.jsonb_build_object('ok',true,'idempotent',true,'snapshot_id',v_res.snapshot_id,
        'size_bytes',p_actual_size,'checksum',p_checksum,'epoch',v_res.epoch,'revision',v_res.revision,
        'next_revision',v_res.revision+1);
    end if;
    raise exception 'snapshot_confirmation_conflict' using errcode='23505';
  end if;
  if v_res.status<>'reserved' or v_res.expires_at<=pg_catalog.clock_timestamp() then
    raise exception 'reservation_not_active' using errcode='55000';
  end if;
  if p_actual_size<>v_res.reserved_bytes then raise exception 'snapshot_size_mismatch' using errcode='22023'; end if;
  if v_host<>p_user_id then raise exception 'snapshot_host_required' using errcode='42501'; end if;
  if v_session_status not in ('active','recovering') or v_epoch<>v_res.epoch or v_revision<>v_res.revision then
    raise exception 'world_version_conflict' using errcode='40001';
  end if;
  if v_revision>=9007199254740991 then raise exception 'world_revision_limit' using errcode='22003'; end if;
  update private.world_snapshots set status='complete',checksum=p_checksum,size_bytes=p_actual_size
    where snapshot_id=v_res.snapshot_id and status='pending';
  if not found then raise exception 'snapshot_manifest_not_pending' using errcode='55000'; end if;
  update private.world_storage_reservations set status='finalized',finalized_at=pg_catalog.clock_timestamp()
    where reservation_id=p_reservation_id;
  update private.world_storage_quota set reserved_bytes=reserved_bytes-v_res.reserved_bytes,
    used_bytes=used_bytes+p_actual_size,updated_at=pg_catalog.clock_timestamp()
    where singleton=true and reserved_bytes>=v_res.reserved_bytes
      and used_bytes+p_actual_size+reserved_bytes-v_res.reserved_bytes<=max_bytes;
  if not found then raise exception 'storage_quota_inconsistent' using errcode='55000'; end if;
  update private.world_sessions set revision=revision+1,updated_at=pg_catalog.clock_timestamp()
    where session_id=v_session_id and epoch=v_res.epoch and revision=v_res.revision
      and status in ('active','recovering') and host_user_id=p_user_id;
  if not found then raise exception 'world_version_conflict' using errcode='40001'; end if;
  return pg_catalog.jsonb_build_object('ok',true,'snapshot_id',v_res.snapshot_id,'size_bytes',p_actual_size,
    'checksum',p_checksum,'epoch',v_res.epoch,'revision',v_res.revision,'next_revision',v_res.revision+1);
end; $function$;

create or replace function public.complete_world_host_recovery(
  p_session_id uuid, p_user_id uuid, p_epoch bigint
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_status text; v_host uuid; v_seen timestamptz; v_revision bigint; v_snapshot_id uuid;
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
    where session_id=p_session_id and user_id=p_user_id and member_status='online' and left_at is null for update;
  if not found or v_seen<=pg_catalog.clock_timestamp()-interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','new_host_not_active');
  end if;
  select snapshot_id into v_snapshot_id from private.world_snapshots
    where session_id=p_session_id and epoch=p_epoch and revision<v_revision
      and status='complete' and is_test=false and storage_path is not null
      and checksum ~ '^[0-9a-f]{64}$' and size_bytes between 1 and 20971520
    order by revision desc,created_at desc limit 1;
  if v_snapshot_id is null then
    return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_snapshot_required');
  end if;
  update private.world_sessions set status='active',updated_at=pg_catalog.clock_timestamp()
    where session_id=p_session_id and host_user_id=p_user_id and epoch=p_epoch and status='recovering';
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_epoch_conflict'); end if;
  return pg_catalog.jsonb_build_object('ok',true,'status','active','host_user_id',p_user_id,'epoch',p_epoch,
    'snapshot_id',v_snapshot_id,'revision',v_revision);
end;
$function$;
