-- Resume an interrupted recovery using the room code, but only for the elected host identity.
create or replace function public.resume_world_host_recovery_by_code(
  p_room_code text,
  p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session private.world_sessions%rowtype;
  v_member private.world_members%rowtype;
begin
  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{4,8}$' or p_user_id is null then
    raise exception 'invalid_recovery_resume' using errcode = '22023';
  end if;

  select * into v_session
    from private.world_sessions
   where room_code = p_room_code
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'session_not_found');
  end if;

  if v_session.status <> 'recovering' or v_session.host_user_id <> p_user_id then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'recovery_not_owned');
  end if;

  select * into v_member
    from private.world_members
   where session_id = v_session.session_id
     and user_id = p_user_id
     and left_at is null
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'host_membership_missing');
  end if;

  update private.world_members
     set member_status = 'online',
         last_seen_at = pg_catalog.clock_timestamp()
   where session_id = v_session.session_id
     and user_id = p_user_id
     and left_at is null;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'session_id', v_session.session_id,
    'room_code', v_session.room_code,
    'seed', v_session.seed,
    'host_user_id', v_session.host_user_id,
    'epoch', v_session.epoch,
    'revision', v_session.revision,
    'status', v_session.status
  );
end;
$$;

revoke all on function public.resume_world_host_recovery_by_code(text, uuid)
  from public, anon, authenticated;
grant execute on function public.resume_world_host_recovery_by_code(text, uuid)
  to service_role;
