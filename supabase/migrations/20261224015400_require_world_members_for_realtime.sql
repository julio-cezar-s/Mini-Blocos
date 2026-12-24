create or replace function public.can_access_world_realtime_topic()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, private, public, realtime, auth
as $$
  select exists (
    select 1
    from private.world_sessions s
    join private.world_members m on m.session_id = s.session_id
    where s.room_code = upper(pg_catalog.substring(realtime.topic() from 4))
      and s.status in ('active', 'recovering')
      and m.user_id = auth.uid()
      and m.member_status = 'online'
      and m.left_at is null
      and m.last_seen_at >= pg_catalog.clock_timestamp() - interval '45 seconds'
  );
$$;

revoke all on function public.can_access_world_realtime_topic() from public, anon;
grant execute on function public.can_access_world_realtime_topic() to authenticated;

drop policy if exists "Mini-Blocos room members can receive broadcasts" on realtime.messages;
create policy "Mini-Blocos room members can receive broadcasts"
on realtime.messages
for select
to authenticated
using (public.can_access_world_realtime_topic());

drop policy if exists "Mini-Blocos room members can send broadcasts" on realtime.messages;
create policy "Mini-Blocos room members can send broadcasts"
on realtime.messages
for insert
to authenticated
with check (public.can_access_world_realtime_topic());
