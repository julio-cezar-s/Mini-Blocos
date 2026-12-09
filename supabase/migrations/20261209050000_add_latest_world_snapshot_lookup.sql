-- Return only the newest complete production snapshot for an authenticated room member.
create or replace function public.get_latest_world_snapshot(
  p_session_id uuid,p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_session_id is null or p_user_id is null then
    raise exception 'invalid_snapshot_lookup' using errcode='22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'snapshot_id',s.snapshot_id,
    'session_id',s.session_id,
    'epoch',s.epoch,
    'revision',s.revision,
    'checksum',s.checksum,
    'size_bytes',s.size_bytes,
    'format_version',s.format_version,
    'storage_path',s.storage_path,
    'created_at',s.created_at
  )
  into v_result
  from private.world_snapshots s
  join private.world_sessions w on w.session_id=s.session_id
  join private.world_members m on m.session_id=s.session_id
  where s.session_id=p_session_id
    and s.status='complete'
    and s.is_test=false
    and s.storage_path is not null
    and s.checksum is not null
    and s.size_bytes between 1 and 20971520
    and w.status in ('active','recovering')
    and m.user_id=p_user_id
    and m.member_status in ('online','disconnected')
    and m.left_at is null
    and (s.epoch<w.epoch or (s.epoch=w.epoch and s.revision<w.revision))
  order by s.epoch desc,s.revision desc,s.created_at desc
  limit 1;

  return v_result;
end;
$$;

revoke all on function public.get_latest_world_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.get_latest_world_snapshot(uuid,uuid) to service_role;
