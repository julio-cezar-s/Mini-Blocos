create or replace function public.create_world_session(
  p_room_code text,
  p_seed text,
  p_host_user_id uuid,
  p_player_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  if p_host_user_id is null then
    raise exception 'host_user_id_required' using errcode = '22023';
  end if;

  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{4,8}$' then
    raise exception 'invalid_room_code' using errcode = '22023';
  end if;

  if p_seed is null or length(p_seed) = 0 or length(p_seed) > 128 then
    raise exception 'invalid_seed' using errcode = '22023';
  end if;

  insert into private.world_sessions (room_code, seed, host_user_id)
  values (p_room_code, p_seed, p_host_user_id)
  returning session_id into v_session_id;

  insert into private.world_members (session_id, user_id, player_name, member_status)
  values (
    v_session_id,
    p_host_user_id,
    left(coalesce(nullif(trim(p_player_name), ''), 'Anfitrião'), 24),
    'online'
  );

  return pg_catalog.jsonb_build_object(
    'session_id', v_session_id,
    'epoch', 1,
    'revision', 0
  );
end;
$$;

revoke all on function public.create_world_session(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.create_world_session(text, text, uuid, text) to service_role;
