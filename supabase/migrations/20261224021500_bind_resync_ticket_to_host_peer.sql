drop function if exists public.issue_world_resync_ticket(uuid,uuid,bigint,text,text);

create or replace function public.issue_world_resync_ticket(
  p_session_id uuid,p_requester_user_id uuid,p_host_peer_id text,
  p_epoch bigint,p_target_peer_id text,p_manifest_hash text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_session private.world_sessions%rowtype;
  v_host_binding private.world_peer_bindings%rowtype;
  v_target_binding private.world_peer_bindings%rowtype;
  v_target_member private.world_members%rowtype;
  v_ticket private.world_resync_tickets%rowtype;
begin
  if p_session_id is null or p_requester_user_id is null or p_epoch is null or p_epoch<1
     or p_host_peer_id is null or p_host_peer_id !~ '^[a-z0-9]{6}$'
     or p_target_peer_id is null or p_target_peer_id !~ '^[a-z0-9]{6}$'
     or p_manifest_hash is null or p_manifest_hash !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_world_resync_ticket_request' using errcode='22023';
  end if;
  select * into v_session from private.world_sessions where session_id=p_session_id for update;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch
     or v_session.host_user_id<>p_requester_user_id then return null; end if;
  select * into v_host_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_host_peer_id
    and user_id=p_requester_user_id and epoch=p_epoch and synced_epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_target_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_target_peer_id and epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found or v_target_binding.user_id=p_requester_user_id then return null; end if;
  select * into v_target_member from private.world_members
  where session_id=p_session_id and user_id=v_target_binding.user_id and member_status='online'
    and left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  insert into private.world_resync_tickets(
    session_id,epoch,host_user_id,host_peer_id,target_user_id,target_peer_id,manifest_hash,expires_at
  ) values(
    p_session_id,p_epoch,p_requester_user_id,v_host_binding.peer_id,
    v_target_binding.user_id,v_target_binding.peer_id,p_manifest_hash,
    pg_catalog.clock_timestamp()+interval '60 seconds'
  ) returning * into v_ticket;
  return pg_catalog.jsonb_build_object(
    'transfer_id',v_ticket.transfer_id,'session_id',v_ticket.session_id,
    'epoch',v_ticket.epoch,'host_user_id',v_ticket.host_user_id,
    'host_peer_id',v_ticket.host_peer_id,'target_user_id',v_ticket.target_user_id,
    'target_peer_id',v_ticket.target_peer_id,'manifest_hash',v_ticket.manifest_hash,
    'expires_at',v_ticket.expires_at
  );
end;
$$;

revoke all on function public.issue_world_resync_ticket(uuid,uuid,bigint,text,bigint,text) from public,anon,authenticated;
grant execute on function public.issue_world_resync_ticket(uuid,uuid,text,bigint,text,text) to service_role;
