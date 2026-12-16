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
  v_session private.world_sessions%rowtype;
  v_result jsonb;
  v_stale_count integer := 0;
begin
  if p_session_id is null or p_user_id is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  select * into v_session
    from private.world_sessions
   where session_id = p_session_id
   for update;

  if not found or v_session.status not in ('active', 'recovering') then
    return null;
  end if;

  update private.world_members
     set member_status = 'disconnected'
   where session_id = p_session_id
     and user_id <> p_user_id
     and member_status = 'online'
     and left_at is null
     and last_seen_at < pg_catalog.clock_timestamp() - interval '45 seconds';
  get diagnostics v_stale_count = row_count;

  update private.world_members
     set last_seen_at = pg_catalog.clock_timestamp()
   where session_id = p_session_id
     and user_id = p_user_id
     and member_status = 'online'
     and left_at is null;
  if not found then return null; end if;

  select pg_catalog.jsonb_build_object(
    'session_id', p_session_id,
    'host_user_id', v_session.host_user_id,
    'epoch', v_session.epoch,
    'revision', v_session.revision,
    'status', v_session.status,
    'last_seen_at', m.last_seen_at,
    'stale_members', v_stale_count
  ) into v_result
  from private.world_members m
  where m.session_id = p_session_id and m.user_id = p_user_id;

  return v_result;
end;
$$;

revoke all on function public.heartbeat_world_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.heartbeat_world_session(uuid, uuid) to service_role;
