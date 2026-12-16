-- Private storage foundation for recoverable world snapshots.
-- The bucket is private and accepts only opaque binary snapshot objects.
-- Uploads are capped at 20 MiB per object; application-level quota is 200 MiB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'world-snapshots',
  'world-snapshots',
  false,
  20971520,
  array['application/octet-stream']::text[]
);

alter table private.world_snapshots
  add column status text not null default 'pending'
    check (status in ('pending', 'complete', 'failed')),
  add column storage_path text,
  add column size_bytes bigint
    check (size_bytes is null or size_bytes between 1 and 20971520),
  add column format_version integer not null default 1
    check (format_version > 0);

create unique index world_snapshots_storage_path_uidx
  on private.world_snapshots(storage_path)
  where storage_path is not null;

create index world_snapshots_latest_complete_idx
  on private.world_snapshots(session_id, created_at desc)
  where status = 'complete';

create table private.world_storage_quota (
  singleton boolean primary key default true check (singleton),
  max_bytes bigint not null default 209715200
    check (max_bytes = 209715200),
  used_bytes bigint not null default 0 check (used_bytes >= 0),
  reserved_bytes bigint not null default 0 check (reserved_bytes >= 0),
  updated_at timestamptz not null default now(),
  check (used_bytes + reserved_bytes <= max_bytes)
);

insert into private.world_storage_quota(singleton)
values (true);

create table private.world_storage_reservations (
  reservation_id uuid primary key default gen_random_uuid(),
  session_id uuid not null references private.world_sessions(session_id) on delete cascade,
  user_id uuid not null references auth.users(id),
  storage_path text not null unique,
  reserved_bytes bigint not null
    check (reserved_bytes between 1 and 20971520),
  status text not null default 'reserved'
    check (status in ('reserved', 'uploaded', 'finalized', 'released')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  finalized_at timestamptz
);

create index world_storage_reservations_expiry_idx
  on private.world_storage_reservations(expires_at)
  where status in ('reserved', 'uploaded');

alter table private.world_storage_quota enable row level security;
alter table private.world_storage_reservations enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;
grant all on all tables in schema private to service_role;
grant usage, select on all sequences in schema private to service_role;
