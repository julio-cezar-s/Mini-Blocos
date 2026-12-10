create or replace function public.authorize_world_message_peer(
  p_session_id uuid,
  p_requester_user_id uuid,
  p_peer_id text,
  p_epoch bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, private, public
as $$
declare
  v_session private.world_sessions%rowtype;
  v_binding private.world_peer_bindings%rowtype;
  v_requester private.world_members%rowtype;
  v_sender private.world_members%rowtype;
begin
  if p_session_id is null or p_requester_user_id is null or p_peer_id is null
     or p_peer_id !~ '^[a-z0-9]{6}$' or p_epoch is null or p_epoch < 1 then
    raise exception 'invalid_peer_message_authorization' using errcode = '22023';
  end if;

  select * into v_session from private.world_sessions
   where session_id = p_session_id and status in ('active','recovering') and epoch = p_epoch;
  if not found then return null; end if;

  select * into v_requester from private.world_members
   where session_id = p_session_id and user_id = p_requester_user_id
     and member_status = 'online' and left_at is null
     and last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds';
  if not found then return null; end if;

  select * into v_binding from private.world_peer_bindings
   where session_id = p_session_id and peer_id = p_peer_id
     and epoch = v_session.epoch
     and last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds';
  if not found then return null; end if;

  select * into v_sender from private.world_members
   where session_id = p_session_id and user_id = v_binding.user_id
     and member_status = 'online' and left_at is null
     and last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds';
  if not found then return null; end if;

  return pg_catalog.jsonb_build_object(
    'session_id', p_session_id,
    'peer_id', v_binding.peer_id,
    'user_id', v_binding.user_id,
    'epoch', v_binding.epoch,
    'public_key', v_binding.public_key
  );
end;
$$;

revoke all on function public.authorize_world_message_peer(uuid,uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.authorize_world_message_peer(uuid,uuid,text,bigint) to service_role;
