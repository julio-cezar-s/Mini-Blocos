create table if not exists private.world_peer_bindings (
  session_id uuid not null references private.world_sessions(session_id) on delete cascade,
  peer_id text not null check (peer_id ~ '^[a-z0-9]{6}$'),
  user_id uuid not null,
  epoch bigint not null check (epoch > 0),
  public_key jsonb not null check (
    public_key->>'kty' = 'EC'
    and public_key->>'crv' = 'P-256'
    and coalesce(public_key->>'x','') ~ '^[A-Za-z0-9_-]{43}$'
    and coalesce(public_key->>'y','') ~ '^[A-Za-z0-9_-]{43}$'
  ),
  last_seen_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (session_id, peer_id)
);

create index if not exists world_peer_bindings_user_idx
  on private.world_peer_bindings(session_id, user_id, epoch, last_seen_at desc);

revoke all on table private.world_peer_bindings from public, anon, authenticated;
grant select, insert, update, delete on table private.world_peer_bindings to service_role;

create or replace function public.register_world_peer(
  p_session_id uuid,
  p_user_id uuid,
  p_peer_id text,
  p_epoch bigint,
  p_public_key jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, private, public
as $$
declare
  v_session private.world_sessions%rowtype;
  v_member private.world_members%rowtype;
  v_existing private.world_peer_bindings%rowtype;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null
     or p_epoch < 1 or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$'
     or jsonb_typeof(p_public_key) <> 'object'
     or p_public_key->>'kty' <> 'EC' or p_public_key->>'crv' <> 'P-256'
     or coalesce(p_public_key->>'x','') !~ '^[A-Za-z0-9_-]{43}$'
     or coalesce(p_public_key->>'y','') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_peer_registration' using errcode = '22023';
  end if;

  select * into v_session from private.world_sessions
   where session_id = p_session_id;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch <> p_epoch then
    return null;
  end if;

  select * into v_member from private.world_members
   where session_id = p_session_id and user_id = p_user_id
     and member_status = 'online' and left_at is null
     and last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds';
  if not found then return null; end if;

  delete from private.world_peer_bindings
   where session_id = p_session_id
     and last_seen_at < pg_catalog.clock_timestamp() - interval '2 minutes';

  select * into v_existing from private.world_peer_bindings
   where session_id = p_session_id and peer_id = p_peer_id;
  if found and v_existing.user_id <> p_user_id then
    raise exception 'peer_id_conflict' using errcode = '23505';
  end if;

  insert into private.world_peer_bindings(session_id,peer_id,user_id,epoch,public_key,last_seen_at)
  values(p_session_id,p_peer_id,p_user_id,p_epoch,p_public_key,pg_catalog.clock_timestamp())
  on conflict(session_id,peer_id) do update
    set epoch=excluded.epoch, public_key=excluded.public_key, last_seen_at=excluded.last_seen_at
    where private.world_peer_bindings.user_id=excluded.user_id;

  return pg_catalog.jsonb_build_object('registered',true,'session_id',p_session_id,'peer_id',p_peer_id,'epoch',p_epoch);
end;
$$;

revoke all on function public.register_world_peer(uuid,uuid,text,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.register_world_peer(uuid,uuid,text,bigint,jsonb) to service_role;

create or replace function public.authorize_world_peer(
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
  v_member private.world_members%rowtype;
begin
  if p_session_id is null or p_requester_user_id is null or p_peer_id is null
     or p_peer_id !~ '^[a-z0-9]{6}$' or p_epoch is null or p_epoch < 1 then
    raise exception 'invalid_peer_authorization' using errcode = '22023';
  end if;

  select * into v_session from private.world_sessions
   where session_id=p_session_id and status in ('active','recovering') and epoch=p_epoch;
  if not found then return null; end if;

  select * into v_member from private.world_members
   where session_id=p_session_id and user_id=p_requester_user_id
     and member_status='online' and left_at is null
     and last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds';
  if not found then return null; end if;

  select * into v_binding from private.world_peer_bindings
   where session_id=p_session_id and peer_id=p_peer_id
     and user_id=v_session.host_user_id and epoch=v_session.epoch
     and last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds';
  if not found then return null; end if;

  return pg_catalog.jsonb_build_object(
    'session_id',p_session_id,'peer_id',v_binding.peer_id,
    'host_user_id',v_binding.user_id,'epoch',v_binding.epoch,
    'public_key',v_binding.public_key
  );
end;
$$;

revoke all on function public.authorize_world_peer(uuid,uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.authorize_world_peer(uuid,uuid,text,bigint) to service_role;
