create or replace function public.get_world_snapshot_reservation(
  p_reservation_id uuid,p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v private.world_storage_reservations%rowtype;
begin
  if p_reservation_id is null or p_user_id is null then
    raise exception 'invalid_reservation_lookup' using errcode='22023';
  end if;
  select * into v from private.world_storage_reservations
  where reservation_id=p_reservation_id and user_id=p_user_id;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object(
    'reservation_id',v.reservation_id,
    'session_id',v.session_id,
    'user_id',v.user_id,
    'storage_path',v.storage_path,
    'reserved_bytes',v.reserved_bytes,
    'status',v.status,
    'expires_at',v.expires_at
  );
end;
$$;
revoke all on function public.get_world_snapshot_reservation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.get_world_snapshot_reservation(uuid,uuid) to service_role;
