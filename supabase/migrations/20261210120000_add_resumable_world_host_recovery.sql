-- Allow only the already-elected host to resume an interrupted recovery.
-- This does not elect a host, advance the epoch, or activate the session.
create or replace function public.resume_world_host_recovery(
  p_session_id uuid,
  p_user_id uuid,
  p_expected_epoch bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session private.world_sessions%rowtype;
  v_member private.world_members%rowtype;
begin
  if p_session_id is null or p_user_id is null
     or p_expected_epoch is null or p_expected_epoch < 2 then
    raise exception 'invalid_recovery_resume' using errcode = '22023';
  end if;

  select * into v_session
    from private.world_sessions
   where session_id = p_session_id
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'session_not_found');
  end if;

  if v_session.status <> 'recovering'
     or v_session.host_user_id <> p_user_id
     or v_session.epoch <> p_expected_epoch then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'recovery_not_owned');
  end if;

  select * into v_member
    from private.world_members
   where session_id = p_session_id
     and user_id = p_user_id
     and left_at is null
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'host_membership_missing');
  end if;

  update private.world_members
     set member_status = 'online',
         last_seen_at = pg_catalog.clock_timestamp()
   where session_id = p_session_id
     and user_id = p_user_id
     and left_at is null;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'session_id', p_session_id,
    'host_user_id', p_user_id,
    'epoch', v_session.epoch,
    'revision', v_session.revision,
    'status', v_session.status
  );
end;
$$;

revoke all on function public.resume_world_host_recovery(uuid, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.resume_world_host_recovery(uuid, uuid, bigint)
  to service_role;
