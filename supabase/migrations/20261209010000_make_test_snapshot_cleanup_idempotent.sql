-- Permite repetir a limpeza de snapshots fictícios mesmo
-- quando a execução anterior já liberou a reserva no banco.

create or replace function public.get_test_snapshot_cleanup_info(
  p_reservation_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if p_reservation_id is null or p_user_id is null then
    raise exception 'invalid_cleanup_request'
      using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'reservation_id', r.reservation_id,
    'snapshot_id', s.snapshot_id,
    'session_id', r.session_id,
    'storage_path', r.storage_path,
    'status', r.status,
    'snapshot_status', s.status,
    'size_bytes', s.size_bytes
  )
  into v_result
  from private.world_storage_reservations r
  join private.world_snapshots s
    on s.snapshot_id = r.snapshot_id
  join private.world_sessions w
    on w.session_id = r.session_id
  where r.reservation_id = p_reservation_id
    and r.user_id = p_user_id
    and s.created_by = p_user_id
    and s.is_test = true
    and s.size_bytes = 1024
    and w.session_id =
      '62255c0e-9fcd-4d17-b335-d6070c67efe9'::uuid
    and w.room_code = 'RDNCA'
    and r.storage_path =
      r.session_id::text || '/' ||
      r.epoch::text || '/' ||
      r.revision::text || '/' ||
      r.reservation_id::text || '.bin'
    and s.storage_path = r.storage_path
    and (
      (r.status in ('reserved', 'uploaded')
        and s.status = 'pending')
      or
      (r.status = 'finalized'
        and s.status = 'complete')
      or
      (r.status = 'released'
        and s.status = 'failed')
    )
  for update of r, s;

  if v_result is null then
    raise exception 'test_snapshot_not_found'
      using errcode = 'P0002';
  end if;

  return v_result;
end;
$function$;

revoke all on function
  public.get_test_snapshot_cleanup_info(uuid, uuid)
  from public, anon, authenticated;

grant execute on function
  public.get_test_snapshot_cleanup_info(uuid, uuid)
  to service_role;
