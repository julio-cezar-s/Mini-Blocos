create or replace function public.join_world_session(
  p_room_code text,
  p_user_id uuid,
  p_player_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session private.world_sessions%rowtype;
  v_member_exists boolean;
  v_online_count integer;
begin
  if p_user_id is null then
    raise exception 'user_id_required' using errcode = '22023';
  end if;

  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{4,8}$' then
    raise exception 'invalid_room_code' using errcode = '22023';
  end if;

  select *
    into v_session
    from private.world_sessions
   where room_code = p_room_code
   for update;

  if not found or v_session.status <> 'active' then
    raise exception 'room_not_available' using errcode = 'P0002';
  end if;

  select exists (
    select 1
      from private.world_members
     where session_id = v_session.session_id
       and user_id = p_user_id
       and member_status = 'online'
  ) into v_member_exists;

  select count(*)::integer
    into v_online_count
    from private.world_members
   where session_id = v_session.session_id
     and member_status = 'online';

  if not v_member_exists and v_online_count >= 15 then
    raise exception 'room_full' using errcode = 'P0001';
  end if;

  insert into private.world_members (
    session_id, user_id, player_name, member_status, joined_at, last_seen_at, left_at
  )
  values (
    v_session.session_id,
    p_user_id,
    left(coalesce(nullif(trim(p_player_name), ''), 'Jogador'), 24),
    'online',
    now(),
    now(),
    null
  )
  on conflict (session_id, user_id)
  do update set
    player_name = excluded.player_name,
    member_status = 'online',
    last_seen_at = now(),
    left_at = null;

  return pg_catalog.jsonb_build_object(
    'session_id', v_session.session_id,
    'epoch', v_session.epoch,
    'revision', v_session.revision,
    'status', v_session.status
  );
end;
$$;

revoke all on function public.join_world_session(text, uuid, text) from public, anon, authenticated;
grant execute on function public.join_world_session(text, uuid, text) to service_role;
