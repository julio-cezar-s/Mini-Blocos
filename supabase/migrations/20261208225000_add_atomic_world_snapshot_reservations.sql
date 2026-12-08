-- Atomic quota reservations for world snapshots.
-- All entry points are service_role-only and are called through authenticated Edge Functions.

create or replace function public.reserve_world_snapshot(
  p_session_id uuid, p_user_id uuid, p_epoch bigint, p_revision bigint, p_size_bytes bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_host_user_id uuid; v_session_status text; v_current_epoch bigint; v_current_revision bigint;
  v_expired_bytes bigint; v_max_bytes bigint; v_used_bytes bigint; v_reserved_bytes bigint;
  v_reservation_id uuid := pg_catalog.gen_random_uuid(); v_storage_path text; v_expires_at timestamptz;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null or p_revision is null
     or p_size_bytes is null or p_epoch < 1 or p_revision < 0
     or p_size_bytes < 1 or p_size_bytes > 20971520 then
    raise exception 'invalid_reservation_request' using errcode = '22023';
  end if;
  select s.host_user_id, s.status, s.epoch, s.revision into v_host_user_id, v_session_status, v_current_epoch, v_current_revision
    from private.world_sessions s where s.session_id = p_session_id for share;
  if not found then raise exception 'world_session_not_found' using errcode = 'P0002'; end if;
  if v_host_user_id <> p_user_id then raise exception 'snapshot_host_required' using errcode = '42501'; end if;
  if v_session_status <> 'active' then raise exception 'world_session_not_active' using errcode = '55000'; end if;
  if p_epoch <> v_current_epoch or p_revision <> v_current_revision then
    raise exception 'world_version_conflict' using errcode = '40001';
  end if;
  select q.max_bytes, q.used_bytes, q.reserved_bytes into v_max_bytes, v_used_bytes, v_reserved_bytes
    from private.world_storage_quota q where q.singleton = true for update;
  if not found then raise exception 'storage_quota_unavailable' using errcode = '55000'; end if;
  select coalesce(pg_catalog.sum(r.reserved_bytes), 0) into v_expired_bytes
    from private.world_storage_reservations r
   where r.status = 'reserved' and r.expires_at <= pg_catalog.clock_timestamp();
  update private.world_storage_reservations set status = 'released'
   where status = 'reserved' and expires_at <= pg_catalog.clock_timestamp();
  v_reserved_bytes := v_reserved_bytes - v_expired_bytes;
  if v_reserved_bytes < 0 then raise exception 'storage_quota_inconsistent' using errcode = '55000'; end if;
  if v_used_bytes + v_reserved_bytes + p_size_bytes > v_max_bytes then
    raise exception 'storage_quota_exceeded' using errcode = 'P0001';
  end if;
  v_storage_path := p_session_id::text || '/' || p_epoch::text || '/' || p_revision::text || '/' || v_reservation_id::text || '.bin';
  v_expires_at := pg_catalog.clock_timestamp() + interval '30 minutes';
  insert into private.world_storage_reservations(reservation_id,session_id,user_id,storage_path,reserved_bytes,status,expires_at)
  values(v_reservation_id,p_session_id,p_user_id,v_storage_path,p_size_bytes,'reserved',v_expires_at);
  update private.world_storage_quota set reserved_bytes = v_reserved_bytes + p_size_bytes, updated_at = pg_catalog.clock_timestamp()
   where singleton = true;
  return pg_catalog.jsonb_build_object('reservation_id',v_reservation_id,'storage_path',v_storage_path,'reserved_bytes',p_size_bytes,'expires_at',v_expires_at);
end; $$;

create or replace function public.release_world_snapshot_reservation(p_reservation_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_reserved_bytes bigint; v_status text;
begin
  if p_reservation_id is null or p_user_id is null then raise exception 'invalid_release_request' using errcode = '22023'; end if;
  perform 1 from private.world_storage_quota where singleton = true for update;
  select r.reserved_bytes,r.status into v_reserved_bytes,v_status from private.world_storage_reservations r
   where r.reservation_id = p_reservation_id and r.user_id = p_user_id for update;
  if not found or v_status <> 'reserved' then return false; end if;
  update private.world_storage_reservations set status = 'released' where reservation_id = p_reservation_id;
  update private.world_storage_quota set reserved_bytes = reserved_bytes - v_reserved_bytes, updated_at = pg_catalog.clock_timestamp()
   where singleton = true and reserved_bytes >= v_reserved_bytes;
  if not found then raise exception 'storage_quota_inconsistent' using errcode = '55000'; end if;
  return true;
end; $$;

create or replace function public.release_expired_world_snapshot_reservations()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_released_bytes bigint; v_released_count bigint;
begin
  perform 1 from private.world_storage_quota where singleton = true for update;
  select coalesce(pg_catalog.sum(r.reserved_bytes),0),pg_catalog.count(*) into v_released_bytes,v_released_count
    from private.world_storage_reservations r where r.status = 'reserved' and r.expires_at <= pg_catalog.clock_timestamp();
  update private.world_storage_reservations set status = 'released'
   where status = 'reserved' and expires_at <= pg_catalog.clock_timestamp();
  if v_released_bytes > 0 then
    update private.world_storage_quota set reserved_bytes = reserved_bytes - v_released_bytes, updated_at = pg_catalog.clock_timestamp()
     where singleton = true and reserved_bytes >= v_released_bytes;
    if not found then raise exception 'storage_quota_inconsistent' using errcode = '55000'; end if;
  end if;
  return v_released_count;
end; $$;

revoke all on function public.reserve_world_snapshot(uuid,uuid,bigint,bigint,bigint) from public,anon,authenticated;
revoke all on function public.release_world_snapshot_reservation(uuid,uuid) from public,anon,authenticated;
revoke all on function public.release_expired_world_snapshot_reservations() from public,anon,authenticated;
grant execute on function public.reserve_world_snapshot(uuid,uuid,bigint,bigint,bigint) to service_role;
grant execute on function public.release_world_snapshot_reservation(uuid,uuid) to service_role;
grant execute on function public.release_expired_world_snapshot_reservations() to service_role;
