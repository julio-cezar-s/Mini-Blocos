create or replace function public.heartbeat_world_session(
  p_session_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, private, public
as $$
declare
  v_result jsonb;
begin
  if p_session_id is null or p_user_id is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  update private.world_members as m
  set last_seen_at = pg_catalog.clock_timestamp()
  from private.world_sessions as s
  where m.session_id = p_session_id
    and m.user_id = p_user_id
    and m.member_status = 'online'
    and m.left_at is null
    and s.session_id = m.session_id
    and s.status in ('active', 'recovering')
  returning pg_catalog.jsonb_build_object(
    'session_id', m.session_id,
    'epoch', s.epoch,
    'revision', s.revision,
    'status', s.status,
    'last_seen_at', m.last_seen_at
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.heartbeat_world_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.heartbeat_world_session(uuid, uuid) to service_role;
