-- Synchronization is tracked per peer connection, not only per account.
alter table private.world_peer_bindings
  add column if not exists synced_epoch bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='private.world_peer_bindings'::regclass
      and conname='world_peer_bindings_synced_epoch_check'
  ) then
    alter table private.world_peer_bindings
      add constraint world_peer_bindings_synced_epoch_check
      check (synced_epoch is null or synced_epoch >= 1);
  end if;
end $$;

-- Existing active bindings remain valid; recovering peers must receive a new snapshot.
update private.world_peer_bindings b
set synced_epoch=case when s.status='active' then s.epoch else null end
from private.world_sessions s
where s.session_id=b.session_id;

create or replace function public.register_world_peer(
  p_session_id uuid,p_user_id uuid,p_peer_id text,p_epoch bigint,p_public_key jsonb
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_session private.world_sessions%rowtype;
  v_member private.world_members%rowtype;
  v_existing private.world_peer_bindings%rowtype;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null or p_epoch<1
     or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$'
     or jsonb_typeof(p_public_key)<>'object' or p_public_key->>'kty'<>'EC'
     or p_public_key->>'crv'<>'P-256'
     or coalesce(p_public_key->>'x','') !~ '^[A-Za-z0-9_-]{43}$'
     or coalesce(p_public_key->>'y','') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_peer_registration' using errcode='22023';
  end if;
  select * into v_session from private.world_sessions where session_id=p_session_id;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch then return null; end if;
  select * into v_member from private.world_members
  where session_id=p_session_id and user_id=p_user_id and member_status='online' and left_at is null
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  delete from private.world_peer_bindings where session_id=p_session_id
    and last_seen_at<pg_catalog.clock_timestamp()-interval '2 minutes';
  select * into v_existing from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_peer_id;
  if found and v_existing.user_id<>p_user_id then
    raise exception 'peer_id_conflict' using errcode='23505';
  end if;
  insert into private.world_peer_bindings(
    session_id,peer_id,user_id,epoch,public_key,last_seen_at,synced_epoch
  ) values(
    p_session_id,p_peer_id,p_user_id,p_epoch,p_public_key,pg_catalog.clock_timestamp(),null
  )
  on conflict(session_id,peer_id) do update set
    synced_epoch=case
      when private.world_peer_bindings.epoch=excluded.epoch
       and private.world_peer_bindings.public_key=excluded.public_key
      then private.world_peer_bindings.synced_epoch else null end,
    epoch=excluded.epoch,public_key=excluded.public_key,last_seen_at=excluded.last_seen_at
  where private.world_peer_bindings.user_id=excluded.user_id;

  -- The original host's first connection is trusted only while the initial
  -- world is still at revision zero. Reopened tabs do not inherit peer trust.
  if v_session.host_user_id=p_user_id and v_session.status='active'
     and v_session.revision=0 and v_member.synced_epoch=p_epoch
     and not exists(
       select 1 from private.world_peer_bindings b
       where b.session_id=p_session_id and b.user_id=p_user_id
         and b.peer_id<>p_peer_id and b.epoch=p_epoch and b.synced_epoch=p_epoch
         and b.last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'
     ) then
    update private.world_peer_bindings set synced_epoch=p_epoch
    where session_id=p_session_id and peer_id=p_peer_id and user_id=p_user_id and epoch=p_epoch;
  end if;
  return pg_catalog.jsonb_build_object('registered',true,'session_id',p_session_id,'peer_id',p_peer_id,'epoch',p_epoch);
end;
$$;

create or replace function public.authorize_world_peer(
  p_session_id uuid,p_requester_user_id uuid,p_peer_id text,p_epoch bigint
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_session private.world_sessions%rowtype;
  v_binding private.world_peer_bindings%rowtype;
  v_member private.world_members%rowtype;
begin
  if p_session_id is null or p_requester_user_id is null or p_peer_id is null
     or p_peer_id !~ '^[a-z0-9]{6}$' or p_epoch is null or p_epoch<1 then
    raise exception 'invalid_peer_authorization' using errcode='22023';
  end if;
  select * into v_session from private.world_sessions
  where session_id=p_session_id and status in ('active','recovering') and epoch=p_epoch;
  if not found then return null; end if;
  select * into v_member from private.world_members
  where session_id=p_session_id and user_id=p_requester_user_id
    and member_status='online' and left_at is null
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_peer_id
    and user_id=v_session.host_user_id and epoch=v_session.epoch
    and synced_epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object(
    'session_id',p_session_id,'peer_id',v_binding.peer_id,
    'host_user_id',v_binding.user_id,'epoch',v_binding.epoch,
    'public_key',v_binding.public_key,'synced_epoch',v_binding.synced_epoch
  );
end;
$$;

drop function if exists public.authorize_world_message_peer(uuid,uuid,text,bigint,text);
create or replace function public.authorize_world_message_peer(
  p_session_id uuid,p_requester_user_id uuid,p_requester_peer_id text,
  p_peer_id text,p_epoch bigint,p_message_type text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_session private.world_sessions%rowtype;
  v_requester_binding private.world_peer_bindings%rowtype;
  v_sender_binding private.world_peer_bindings%rowtype;
  v_requester private.world_members%rowtype;
  v_sender private.world_members%rowtype;
begin
  if p_session_id is null or p_requester_user_id is null
     or p_requester_peer_id is null or p_requester_peer_id !~ '^[a-z0-9]{6}$'
     or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$'
     or p_epoch is null or p_epoch<1 or p_message_type is null
     or p_message_type not in ('blk','ps','tm','hello','ack','full','transfer_fail','snap_ready','bye','resync_hello','sync_complete') then
    raise exception 'invalid_peer_message_authorization' using errcode='22023';
  end if;
  select * into v_session from private.world_sessions
  where session_id=p_session_id and status in ('active','recovering') and epoch=p_epoch;
  if not found then return null; end if;
  select * into v_requester from private.world_members
  where session_id=p_session_id and user_id=p_requester_user_id
    and member_status='online' and left_at is null
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_requester_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_requester_peer_id
    and user_id=p_requester_user_id and epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_sender_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_peer_id and epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_sender from private.world_members
  where session_id=p_session_id and user_id=v_sender_binding.user_id
    and member_status='online' and left_at is null
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;

  if p_message_type in ('blk','ps','tm')
     and (v_requester_binding.synced_epoch is distinct from p_epoch
       or v_sender_binding.synced_epoch is distinct from p_epoch) then
    return null;
  end if;
  if p_message_type in ('hello','resync_hello','ack','snap_ready','sync_complete')
     and v_requester.user_id<>v_session.host_user_id then
    return null;
  end if;
  if p_message_type in ('tm','full','transfer_fail')
     and v_sender.user_id<>v_session.host_user_id then
    return null;
  end if;
  return pg_catalog.jsonb_build_object(
    'session_id',p_session_id,'peer_id',v_sender_binding.peer_id,
    'user_id',v_sender_binding.user_id,'epoch',v_sender_binding.epoch,
    'public_key',v_sender_binding.public_key,'synced_epoch',v_sender_binding.synced_epoch,
    'requester_peer_id',v_requester_binding.peer_id
  );
end;
$$;

drop function if exists public.complete_world_host_recovery(uuid,uuid,bigint);
create or replace function public.complete_world_host_recovery(
  p_session_id uuid,p_user_id uuid,p_epoch bigint,p_peer_id text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_status text; v_host uuid; v_seen timestamptz; v_revision bigint;
  v_snapshot_id uuid; v_binding private.world_peer_bindings%rowtype;
begin
  if p_session_id is null or p_user_id is null or p_epoch is null or p_epoch<2
     or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$' then
    raise exception 'invalid_recovery_confirmation' using errcode='22023';
  end if;
  select status,host_user_id,revision into v_status,v_host,v_revision
  from private.world_sessions where session_id=p_session_id for update;
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','session_not_found'); end if;
  if v_host<>p_user_id or v_status<>'recovering' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','host_recovery_not_owned');
  end if;
  if (select epoch from private.world_sessions where session_id=p_session_id)<>p_epoch then
    return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_epoch_conflict');
  end if;
  select last_seen_at into v_seen from private.world_members
  where session_id=p_session_id and user_id=p_user_id and member_status='online' and left_at is null
  for update;
  if not found or v_seen<=pg_catalog.clock_timestamp()-interval '45 seconds' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','new_host_not_active');
  end if;
  select * into v_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_peer_id and user_id=p_user_id
    and epoch=p_epoch and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'
  for update;
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','new_host_peer_not_registered'); end if;
  select snapshot_id into v_snapshot_id from private.world_snapshots
  where session_id=p_session_id and epoch=p_epoch and revision<v_revision
    and status='complete' and is_test=false and cleanup_pending=false
    and storage_path is not null and checksum ~ '^[0-9a-f]{64}$'
    and size_bytes between 1 and 20971520
  order by revision desc,created_at desc limit 1;
  if v_snapshot_id is null then
    return pg_catalog.jsonb_build_object('ok',false,'reason','recovery_snapshot_required');
  end if;
  update private.world_members set synced_epoch=p_epoch,last_seen_at=pg_catalog.clock_timestamp()
  where session_id=p_session_id and user_id=p_user_id and member_status='online' and left_at is null;
  if not found then raise exception 'new_host_not_active' using errcode='40001'; end if;
  update private.world_peer_bindings set synced_epoch=p_epoch,last_seen_at=pg_catalog.clock_timestamp()
  where session_id=p_session_id and peer_id=p_peer_id and user_id=p_user_id and epoch=p_epoch;
  if not found then raise exception 'new_host_peer_not_registered' using errcode='40001'; end if;
  update private.world_sessions set status='active',updated_at=pg_catalog.clock_timestamp()
  where session_id=p_session_id and host_user_id=p_user_id and epoch=p_epoch and status='recovering';
  if not found then raise exception 'recovery_epoch_conflict' using errcode='40001'; end if;
  return pg_catalog.jsonb_build_object('ok',true,'status','active','host_user_id',p_user_id,
    'epoch',p_epoch,'peer_id',p_peer_id,'snapshot_id',v_snapshot_id,'revision',v_revision);
end;
$$;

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
  if p_session_id is null or p_requester_user_id is null or p_epoch is null or p_epoch<1
     or p_target_peer_id is null or p_target_peer_id !~ '^[a-z0-9]{6}$'
     or p_manifest_hash is null or p_manifest_hash !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_world_resync_ticket_request' using errcode='22023';
  end if;
  select * into v_session from private.world_sessions where session_id=p_session_id for update;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch
     or v_session.host_user_id<>p_requester_user_id then return null; end if;
  select * into v_host_binding from private.world_peer_bindings
  where session_id=p_session_id and user_id=p_requester_user_id and epoch=p_epoch
    and synced_epoch=p_epoch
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

create or replace function public.consume_world_resync_ticket(
  p_transfer_id uuid,p_session_id uuid,p_requester_user_id uuid,p_epoch bigint,p_peer_id text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_ticket private.world_resync_tickets%rowtype;
  v_session private.world_sessions%rowtype;
  v_host_binding private.world_peer_bindings%rowtype;
  v_target_binding private.world_peer_bindings%rowtype;
  v_target_member private.world_members%rowtype;
begin
  if p_transfer_id is null or p_session_id is null or p_requester_user_id is null
     or p_epoch is null or p_epoch<1 or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$' then
    raise exception 'invalid_world_resync_ticket_consumption' using errcode='22023';
  end if;
  select * into v_ticket from private.world_resync_tickets
  where transfer_id=p_transfer_id and session_id=p_session_id and epoch=p_epoch
    and target_user_id=p_requester_user_id and target_peer_id=p_peer_id
    and consumed_at is null and expires_at>pg_catalog.clock_timestamp()
  for update;
  if not found then return null; end if;
  select * into v_session from private.world_sessions where session_id=p_session_id for update;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch
     or v_session.host_user_id<>v_ticket.host_user_id then return null; end if;
  select * into v_target_member from private.world_members
  where session_id=p_session_id and user_id=p_requester_user_id and member_status='online'
    and left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_host_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=v_ticket.host_peer_id
    and user_id=v_ticket.host_user_id and epoch=p_epoch and synced_epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_target_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_peer_id and user_id=p_requester_user_id
    and epoch=p_epoch and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  update private.world_resync_tickets set consumed_at=pg_catalog.clock_timestamp()
  where transfer_id=p_transfer_id and consumed_at is null;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object(
    'transfer_id',v_ticket.transfer_id,'session_id',v_ticket.session_id,
    'epoch',v_ticket.epoch,'host_user_id',v_ticket.host_user_id,
    'host_peer_id',v_ticket.host_peer_id,'target_user_id',v_ticket.target_user_id,
    'target_peer_id',v_ticket.target_peer_id,'manifest_hash',v_ticket.manifest_hash,
    'public_key',v_host_binding.public_key,'consumed_at',pg_catalog.clock_timestamp()
  );
end;
$$;

create or replace function public.complete_world_resync_ticket(
  p_transfer_id uuid,p_session_id uuid,p_requester_user_id uuid,p_epoch bigint,p_peer_id text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, private, public as $$
declare
  v_ticket private.world_resync_tickets%rowtype;
  v_session private.world_sessions%rowtype;
  v_host_binding private.world_peer_bindings%rowtype;
  v_target_binding private.world_peer_bindings%rowtype;
  v_target_member private.world_members%rowtype;
begin
  if p_transfer_id is null or p_session_id is null or p_requester_user_id is null
     or p_epoch is null or p_epoch<1 or p_peer_id is null or p_peer_id !~ '^[a-z0-9]{6}$' then
    raise exception 'invalid_world_resync_completion' using errcode='22023';
  end if;
  select * into v_ticket from private.world_resync_tickets
  where transfer_id=p_transfer_id and session_id=p_session_id and epoch=p_epoch
    and target_user_id=p_requester_user_id and target_peer_id=p_peer_id
    and consumed_at is not null
  for update;
  if not found then return null; end if;
  select * into v_session from private.world_sessions where session_id=p_session_id for update;
  if not found or v_session.status not in ('active','recovering') or v_session.epoch<>p_epoch
     or v_session.host_user_id<>v_ticket.host_user_id then return null; end if;
  select * into v_target_member from private.world_members
  where session_id=p_session_id and user_id=p_requester_user_id and member_status='online'
    and left_at is null and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'
  for update;
  if not found then return null; end if;
  select * into v_host_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=v_ticket.host_peer_id
    and user_id=v_ticket.host_user_id and epoch=p_epoch and synced_epoch=p_epoch
    and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds';
  if not found then return null; end if;
  select * into v_target_binding from private.world_peer_bindings
  where session_id=p_session_id and peer_id=p_peer_id and user_id=p_requester_user_id
    and epoch=p_epoch and last_seen_at>=pg_catalog.clock_timestamp()-interval '45 seconds'
  for update;
  if not found then return null; end if;
  if v_ticket.applied_at is not null then
    return pg_catalog.jsonb_build_object('ok',v_target_binding.synced_epoch=p_epoch,
      'session_id',p_session_id,'epoch',p_epoch,'peer_id',p_peer_id,'idempotent',true);
  end if;
  update private.world_members set synced_epoch=p_epoch,last_seen_at=pg_catalog.clock_timestamp()
  where session_id=p_session_id and user_id=p_requester_user_id and member_status='online' and left_at is null;
  if not found then raise exception 'target_member_not_active' using errcode='40001'; end if;
  update private.world_peer_bindings set synced_epoch=p_epoch,last_seen_at=pg_catalog.clock_timestamp()
  where session_id=p_session_id and peer_id=p_peer_id and user_id=p_requester_user_id and epoch=p_epoch;
  if not found then raise exception 'target_peer_not_registered' using errcode='40001'; end if;
  update private.world_resync_tickets set applied_at=pg_catalog.clock_timestamp()
  where transfer_id=p_transfer_id and applied_at is null;
  if not found then raise exception 'resync_ticket_already_applied' using errcode='40001'; end if;
  return pg_catalog.jsonb_build_object('ok',true,'session_id',p_session_id,
    'epoch',p_epoch,'peer_id',p_peer_id,'idempotent',false);
end;
$$;

revoke all on function public.authorize_world_message_peer(uuid,uuid,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.authorize_world_message_peer(uuid,uuid,text,text,bigint,text) to service_role;
revoke all on function public.complete_world_host_recovery(uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.complete_world_host_recovery(uuid,uuid,bigint,text) to service_role;
