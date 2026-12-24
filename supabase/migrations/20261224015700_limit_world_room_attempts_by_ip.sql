create table if not exists private.world_ip_action_rate_limits (
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  action text not null check (action in ('create_room','join_room')),
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count >= 1),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (ip_hash, action)
);

alter table private.world_ip_action_rate_limits enable row level security;
revoke all on table private.world_ip_action_rate_limits from public, anon, authenticated;

create or replace function public.consume_world_ip_rate_limit(
  p_ip_hash text,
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
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$'
     or p_action not in ('create_room', 'join_room') then
    raise exception 'invalid_world_ip_rate_limit_request' using errcode = '22023';
  end if;

  if p_action = 'create_room' then
    v_limit := 20;
    v_window := interval '10 minutes';
  else
    v_limit := 60;
    v_window := interval '1 minute';
  end if;

  insert into private.world_ip_action_rate_limits(
    ip_hash, action, window_started_at, attempt_count, updated_at
  ) values (
    p_ip_hash, p_action, v_now, 1, v_now
  )
  on conflict (ip_hash, action) do update
  set window_started_at = case
        when private.world_ip_action_rate_limits.window_started_at + v_window <= v_now
          then v_now
        else private.world_ip_action_rate_limits.window_started_at
      end,
      attempt_count = case
        when private.world_ip_action_rate_limits.window_started_at + v_window <= v_now
          then 1
        else private.world_ip_action_rate_limits.attempt_count + 1
      end,
      updated_at = v_now
  returning attempt_count into v_count;

  return v_count <= v_limit;
end;
$$;

revoke all on function public.consume_world_ip_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.consume_world_ip_rate_limit(text, text) to service_role;
