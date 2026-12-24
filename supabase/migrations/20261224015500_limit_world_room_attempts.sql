create table if not exists private.world_action_rate_limits (
  user_id uuid not null,
  action text not null check (action in ('create_room','join_room')),
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count >= 1),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (user_id, action)
);

alter table private.world_action_rate_limits enable row level security;
revoke all on table private.world_action_rate_limits from public, anon, authenticated;

create or replace function public.consume_world_action_rate_limit(
  p_user_id uuid,
  p_action text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare
  v_limit integer;
  v_window interval;
  v_count integer;
begin
  if p_user_id is null or p_action not in ('create_room', 'join_room') then
    raise exception 'invalid_world_action_rate_limit_request' using errcode = '22023';
  end if;

  if p_action = 'create_room' then
    v_limit := 4;
    v_window := interval '10 minutes';
  else
    v_limit := 10;
    v_window := interval '1 minute';
  end if;

  insert into private.world_action_rate_limits(
    user_id, action, window_started_at, attempt_count, updated_at
  ) values (
    p_user_id, p_action, pg_catalog.clock_timestamp(), 1, pg_catalog.clock_timestamp()
  )
  on conflict (user_id, action) do update
  set window_started_at = case
        when private.world_action_rate_limits.window_started_at + v_window <= pg_catalog.clock_timestamp()
          then pg_catalog.clock_timestamp()
        else private.world_action_rate_limits.window_started_at
      end,
      attempt_count = case
        when private.world_action_rate_limits.window_started_at + v_window <= pg_catalog.clock_timestamp()
          then 1
        else private.world_action_rate_limits.attempt_count + 1
      end,
      updated_at = pg_catalog.clock_timestamp()
  returning attempt_count into v_count;

  return v_count <= v_limit;
end;
$$;

revoke all on function public.consume_world_action_rate_limit(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_world_action_rate_limit(uuid, text) to service_role;
