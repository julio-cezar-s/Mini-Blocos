create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table private.world_sessions (
  session_id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  seed text not null,
  host_user_id uuid not null references auth.users(id),
  epoch bigint not null default 1 check (epoch > 0),
  revision bigint not null default 0 check (revision >= 0),
  status text not null default 'active'
    check (status in ('active','recovering','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table private.world_members (
  session_id uuid not null references private.world_sessions(session_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_name text,
  member_status text not null default 'online'
    check (member_status in ('online','disconnected','left')),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (session_id, user_id)
);

create table private.world_snapshots (
  snapshot_id uuid primary key default gen_random_uuid(),
  session_id uuid not null references private.world_sessions(session_id) on delete cascade,
  epoch bigint not null check (epoch > 0),
  revision bigint not null check (revision >= 0),
  payload jsonb not null,
  checksum text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (session_id, epoch, revision)
);

create table private.world_events (
  event_id bigint generated always as identity primary key,
  session_id uuid not null references private.world_sessions(session_id) on delete cascade,
  epoch bigint not null check (epoch > 0),
  revision bigint not null check (revision > 0),
  event_type text not null,
  payload jsonb not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (session_id, epoch, revision)
);

create index world_members_user_idx on private.world_members(user_id, member_status);
create index world_members_seen_idx on private.world_members(session_id, last_seen_at);
create index world_snapshots_latest_idx on private.world_snapshots(session_id, created_at desc);
create index world_events_session_revision_idx on private.world_events(session_id, epoch, revision);

alter table private.world_sessions enable row level security;
alter table private.world_members enable row level security;
alter table private.world_snapshots enable row level security;
alter table private.world_events enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;
grant all on all tables in schema private to service_role;
grant usage, select on all sequences in schema private to service_role;

alter default privileges in schema private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema private
  revoke all on sequences from public, anon, authenticated;
