create table if not exists private.world_resync_tickets (
  transfer_id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references private.world_sessions(session_id) on delete cascade,
  epoch bigint not null check (epoch > 0),
  host_user_id uuid not null,
  host_peer_id text not null check (host_peer_id ~ '^[a-z0-9]{6}$'),
  target_user_id uuid not null,
  target_peer_id text not null check (target_peer_id ~ '^[a-z0-9]{6}$'),
  manifest_hash text not null check (manifest_hash ~ '^[A-Za-z0-9_-]{43}$'),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check (host_user_id <> target_user_id),
  check (host_peer_id <> target_peer_id),
  check (expires_at > created_at)
);
alter table private.world_resync_tickets enable row level security;
revoke all on table private.world_resync_tickets from public, anon, authenticated;
grant select, insert, update, delete on table private.world_resync_tickets to service_role;
create index if not exists world_resync_tickets_expiry_idx on private.world_resync_tickets(expires_at);

create or replace function public.issue_world_resync_ticket(
  p_session_id uuid,p_requester_user_id uuid,p_epoch bigint,p_target_peer_id text,p_manifest_hash text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_session private.world_sessions%rowtype;
  v_host_binding private.world_peer_bindings%rowtype;
  v_target_binding private.world_peer_bindings%rowtype;
  v_target_member private.world_members%rowtype;
  v_ticket private.world_resync_tickets%rowtype;
begin
  if p_session_id is null or p_requester_user_id is null or p_epoch is null or p_epoch < 1
     or p_target_peer_id is null or p_target_peer_id !~ '^[a-z0-9]{6}$'
     or p_manifest_hash is null or p_manifest_hash !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_world_resync_ticket_request' using errcode = '22023';
  end if;
  select * into v_session from private.world_sessions where session_id=p_session_id for update;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch
     or v_session.host_user_id<>p_requester_user_id then return null; end if;
  select * into v_host_binding from private.world_peer_bindings
   where session_id=p_session_id and user_id=p_requester_user_id and epoch=p_epoch
     and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'
   order by last_seen_at desc limit 1;
  if not found then return null; end if;
  select * into v_target_binding from private.world_peer_bindings
   where session_id=p_session_id and peer_id=p_target_peer_id and epoch=p_epoch
     and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found or v_target_binding.user_id=p_requester_user_id then return null; end if;
  select * into v_target_member from private.world_members
   where session_id=p_session_id and user_id=v_target_binding.user_id and member_status='online'
     and left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  insert into private.world_resync_tickets(session_id,epoch,host_user_id,host_peer_id,target_user_id,target_peer_id,manifest_hash,expires_at)
  values(p_session_id,p_epoch,p_requester_user_id,v_host_binding.peer_id,v_target_binding.user_id,
    v_target_binding.peer_id,p_manifest_hash,pg_catalog.clock_timestamp()+interval '60 seconds')
  returning * into v_ticket;
  return pg_catalog.jsonb_build_object('transfer_id',v_ticket.transfer_id,'session_id',v_ticket.session_id,
    'epoch',v_ticket.epoch,'host_user_id',v_ticket.host_user_id,'host_peer_id',v_ticket.host_peer_id,
    'target_user_id',v_ticket.target_user_id,'target_peer_id',v_ticket.target_peer_id,
    'manifest_hash',v_ticket.manifest_hash,'expires_at',v_ticket.expires_at);
end; $$;

create or replace function public.consume_world_resync_ticket(
  p_transfer_id uuid,p_session_id uuid,p_requester_user_id uuid,p_epoch bigint,p_peer_id text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_ticket private.world_resync_tickets%rowtype;
  v_session private.world_sessions%rowtype;
  v_host_member private.world_members%rowtype;
  v_target_member private.world_members%rowtype;
  v_host_binding private.world_peer_bindings%rowtype;
  v_target_binding private.world_peer_bindings%rowtype;
begin
  if p_transfer_id is null or p_session_id is null or p_requester_user_id is null
     or p_epoch is null or p_epoch<1 or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$' then
    raise exception 'invalid_world_resync_ticket_consumption' using errcode = '22023';
  end if;
  select * into v_ticket from private.world_resync_tickets
   where transfer_id=p_transfer_id and session_id=p_session_id and epoch=p_epoch
     and target_user_id=p_requester_user_id and target_peer_id=p_peer_id
     and consumed_at is null and expires_at>pg_catalog.clock_timestamp() for update;
  if not found then return null; end if;
  select * into v_session from private.world_sessions where session_id=p_session_id for update;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch
     or v_session.host_user_id<>v_ticket.host_user_id then return null; end if;
  select * into v_host_member from private.world_members
   where session_id=p_session_id and user_id=v_ticket.host_user_id and member_status='online'
     and left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_target_member from private.world_members
   where session_id=p_session_id and user_id=p_requester_user_id and member_status='online'
     and left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_host_binding from private.world_peer_bindings
   where session_id=p_session_id and peer_id=v_ticket.host_peer_id and user_id=v_ticket.host_user_id
     and epoch=p_epoch and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_target_binding from private.world_peer_bindings
   where session_id=p_session_id and peer_id=p_peer_id and user_id=p_requester_user_id
     and epoch=p_epoch and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  update private.world_resync_tickets set consumed_at=pg_catalog.clock_timestamp()
   where transfer_id=p_transfer_id and consumed_at is null;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('transfer_id',v_ticket.transfer_id,'session_id',v_ticket.session_id,
    'epoch',v_ticket.epoch,'host_user_id',v_ticket.host_user_id,'host_peer_id',v_ticket.host_peer_id,
    'target_user_id',v_ticket.target_user_id,'target_peer_id',v_ticket.target_peer_id,
    'manifest_hash',v_ticket.manifest_hash,'public_key',v_host_binding.public_key,
    'consumed_at',pg_catalog.clock_timestamp());
end; $$;

revoke all on function public.issue_world_resync_ticket(uuid,uuid,bigint,text,text) from public,anon,authenticated;
revoke all on function public.consume_world_resync_ticket(uuid,uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.issue_world_resync_ticket(uuid,uuid,bigint,text,text) to service_role;
grant execute on function public.consume_world_resync_ticket(uuid,uuid,uuid,bigint,text) to service_role;
