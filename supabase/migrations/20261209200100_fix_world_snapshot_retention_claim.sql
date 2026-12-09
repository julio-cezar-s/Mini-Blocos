create or replace function public.claim_world_snapshot_retention(
  p_session_id uuid,p_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_host uuid; v_status text; v_result jsonb;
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
    select s.snapshot_id,row_number() over (
      order by s.epoch desc,s.revision desc,s.created_at desc,s.snapshot_id desc
    ) as position
    from private.world_snapshots s
    where s.session_id=p_session_id and s.status='complete' and s.is_test=false
  )
  update private.world_snapshots s set cleanup_pending=true
  from ranked r
  join private.world_storage_reservations res
    on res.snapshot_id=r.snapshot_id and res.status='finalized'
  where s.snapshot_id=r.snapshot_id and r.position>3 and s.cleanup_pending=false
    and s.storage_path=res.storage_path and s.size_bytes between 1 and 20971520;

  with ranked as (
    select s.snapshot_id,row_number() over (
      order by s.epoch desc,s.revision desc,s.created_at desc,s.snapshot_id desc
    ) as position
    from private.world_snapshots s
    where s.session_id=p_session_id and s.status='complete' and s.is_test=false
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'snapshot_id',s.snapshot_id,'session_id',s.session_id,'storage_path',s.storage_path,
    'size_bytes',s.size_bytes,'reservation_id',res.reservation_id,'epoch',s.epoch,'revision',s.revision
  )), '[]'::jsonb) into v_result
  from ranked r join private.world_snapshots s on s.snapshot_id=r.snapshot_id
  join private.world_storage_reservations res on res.snapshot_id=s.snapshot_id and res.status='finalized'
  where r.position>3 and s.cleanup_pending=true and s.storage_path=res.storage_path
    and s.size_bytes between 1 and 20971520;
  return coalesce(v_result,'[]'::jsonb);
end;
$function$;
