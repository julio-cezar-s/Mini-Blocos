-- Safely identify abandoned production snapshot objects after all signed upload URLs have expired.
-- We wait 3 hours from reservation creation: signed upload URLs last up to 2 hours,
-- leaving an additional hour for an in-flight upload to settle.
create or replace function public.get_expired_world_snapshot_cleanup_info(
  p_reservation_id uuid,
  p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if p_reservation_id is null or p_user_id is null then
    raise exception 'invalid_snapshot_cleanup_request' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'reservation_id', r.reservation_id,
    'snapshot_id', s.snapshot_id,
    'session_id', r.session_id,
    'storage_path', r.storage_path,
    'size_bytes', s.size_bytes,
    'created_at', r.created_at,
    'status', r.status,
    'snapshot_status', s.status
  )
  into v_result
  from private.world_storage_reservations r
  join private.world_snapshots s on s.snapshot_id = r.snapshot_id
  where r.reservation_id = p_reservation_id
    and r.user_id = p_user_id
    and s.created_by = p_user_id
    and s.is_test = false
    and r.status = 'released'
    and s.status = 'failed'
    and r.created_at <= pg_catalog.clock_timestamp() - interval '3 hours'
    and r.storage_path = r.session_id::text || '/' ||
      r.epoch::text || '/' || r.revision::text || '/' ||
      r.reservation_id::text || '.bin'
    and s.storage_path = r.storage_path
  for update of r, s;

  if v_result is null then
    raise exception 'expired_snapshot_not_found' using errcode = 'P0002';
  end if;

  return v_result;
end;
$function$;

revoke all on function public.get_expired_world_snapshot_cleanup_info(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_expired_world_snapshot_cleanup_info(uuid, uuid)
  to service_role;
