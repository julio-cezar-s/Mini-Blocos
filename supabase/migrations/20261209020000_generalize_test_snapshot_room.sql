create or replace function public.reserve_test_world_snapshot(
  p_session_id uuid, p_user_id uuid, p_epoch bigint, p_revision bigint
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  if p_session_id is null or p_user_id is null then
    raise exception 'invalid_test_session' using errcode='22023';
  end if;
  perform 1 from private.world_sessions
   where session_id=p_session_id and host_user_id=p_user_id and status='active'
   for share;
  if not found then
    raise exception 'test_host_session_only' using errcode='42501';
  end if;
  v_result := public.reserve_world_snapshot(p_session_id,p_user_id,p_epoch,p_revision,1024);
  update private.world_snapshots set is_test=true
   where snapshot_id=(v_result->>'snapshot_id')::uuid and session_id=p_session_id
     and created_by=p_user_id and status='pending' and size_bytes=1024;
  if not found then raise exception 'test_snapshot_mark_failed' using errcode='55000'; end if;
  return v_result;
end;
$function$;

create or replace function public.get_test_snapshot_cleanup_info(
  p_reservation_id uuid, p_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  select pg_catalog.jsonb_build_object(
    'reservation_id',r.reservation_id,'session_id',r.session_id,
    'storage_path',r.storage_path,'status',r.status,'size_bytes',s.size_bytes
  ) into v_result
  from private.world_storage_reservations r
  join private.world_snapshots s on s.snapshot_id=r.snapshot_id
  join private.world_sessions w on w.session_id=r.session_id
  where r.reservation_id=p_reservation_id and r.user_id=p_user_id
    and s.created_by=p_user_id and s.is_test=true and s.size_bytes=1024
    and w.host_user_id=p_user_id and r.status in ('reserved','uploaded','finalized','released')
    and ((r.status='released' and s.status='failed') or
         (r.status in ('reserved','uploaded') and s.status='pending') or
         (r.status='finalized' and s.status='complete'))
  for update of r,s;
  if v_result is null then raise exception 'test_snapshot_not_found' using errcode='P0002'; end if;
  return v_result;
end;
$function$;

create or replace function public.cleanup_test_world_snapshot(
  p_reservation_id uuid, p_user_id uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $function$
declare v_res private.world_storage_reservations%rowtype; v_test boolean; v_size bigint; v_host uuid;
begin
  if p_reservation_id is null or p_user_id is null then
    raise exception 'invalid_cleanup_request' using errcode='22023';
  end if;
  perform 1 from private.world_storage_quota where singleton=true for update;
  select r.* into v_res
    from private.world_storage_reservations r
    join private.world_snapshots s on s.snapshot_id=r.snapshot_id
    where r.reservation_id=p_reservation_id and r.user_id=p_user_id and s.created_by=p_user_id
    for update of r,s;
  if not found then raise exception 'test_snapshot_not_found' using errcode='P0002'; end if;
  select s.is_test,s.size_bytes,w.host_user_id into v_test,v_size,v_host
    from private.world_snapshots s
    join private.world_sessions w on w.session_id=s.session_id
    where s.snapshot_id=v_res.snapshot_id for update of s;
  if v_test is distinct from true or v_size <> 1024 or v_host <> p_user_id then
    raise exception 'test_snapshot_not_found' using errcode='P0002';
  end if;
  if v_res.status='finalized' then
    update private.world_storage_quota set used_bytes=used_bytes-v_size,updated_at=pg_catalog.clock_timestamp()
     where singleton=true and used_bytes>=v_size;
  elsif v_res.status in ('reserved','uploaded') then
    update private.world_storage_quota set reserved_bytes=reserved_bytes-v_res.reserved_bytes,updated_at=pg_catalog.clock_timestamp()
     where singleton=true and reserved_bytes>=v_res.reserved_bytes;
  elsif v_res.status='released' then
    return true;
  else raise exception 'test_reservation_state_invalid' using errcode='55000';
  end if;
  if not found then raise exception 'storage_quota_inconsistent' using errcode='55000'; end if;
  update private.world_storage_reservations set status='released' where reservation_id=p_reservation_id;
  update private.world_snapshots set status='failed' where snapshot_id=v_res.snapshot_id;
  return true;
end;
$function$;

revoke all on function public.reserve_test_world_snapshot(uuid,uuid,bigint,bigint) from public,anon,authenticated;
revoke all on function public.get_test_snapshot_cleanup_info(uuid,uuid) from public,anon,authenticated;
revoke all on function public.cleanup_test_world_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_test_world_snapshot(uuid,uuid,bigint,bigint) to service_role;
grant execute on function public.get_test_snapshot_cleanup_info(uuid,uuid) to service_role;
grant execute on function public.cleanup_test_world_snapshot(uuid,uuid) to service_role;