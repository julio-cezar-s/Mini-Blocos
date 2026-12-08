alter table private.world_snapshots
  drop constraint if exists world_snapshots_session_id_epoch_revision_key;

create unique index if not exists world_snapshots_active_revision_uidx
  on private.world_snapshots(session_id, epoch, revision)
  where status in ('pending', 'complete');

create or replace function public.release_world_snapshot_reservation(
  p_reservation_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_reserved_bytes bigint;
  v_status text;
  v_snapshot_id uuid;
begin
  if p_reservation_id is null or p_user_id is null then
    raise exception 'invalid_release_request' using errcode = '22023';
  end if;

  perform 1
    from private.world_storage_quota
   where singleton = true
   for update;

  select r.reserved_bytes, r.status, r.snapshot_id
    into v_reserved_bytes, v_status, v_snapshot_id
    from private.world_storage_reservations r
   where r.reservation_id = p_reservation_id
     and r.user_id = p_user_id
   for update;

  if not found or v_status <> 'reserved' then
    return false;
  end if;

  update private.world_storage_reservations
     set status = 'released'
   where reservation_id = p_reservation_id;

  update private.world_snapshots
     set status = 'failed'
   where snapshot_id = v_snapshot_id
     and status = 'pending';

  update private.world_storage_quota
     set reserved_bytes = reserved_bytes - v_reserved_bytes,
         updated_at = pg_catalog.clock_timestamp()
   where singleton = true
     and reserved_bytes >= v_reserved_bytes;

  if not found then
    raise exception 'storage_quota_inconsistent' using errcode = '55000';
  end if;

  return true;
end;
$function$;

create or replace function public.release_expired_world_snapshot_reservations()
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_released_bytes bigint;
  v_released_count bigint;
  v_snapshot_ids uuid[];
begin
  perform 1
    from private.world_storage_quota
   where singleton = true
   for update;

  select coalesce(pg_catalog.sum(r.reserved_bytes), 0),
         pg_catalog.count(*),
         coalesce(pg_catalog.array_agg(r.snapshot_id) filter (where r.snapshot_id is not null), array[]::uuid[])
    into v_released_bytes, v_released_count, v_snapshot_ids
    from private.world_storage_reservations r
   where r.status = 'reserved'
     and r.expires_at <= pg_catalog.clock_timestamp();

  update private.world_storage_reservations
     set status = 'released'
   where status = 'reserved'
     and expires_at <= pg_catalog.clock_timestamp();

  update private.world_snapshots
     set status = 'failed'
   where snapshot_id = any(v_snapshot_ids)
     and status = 'pending';

  if v_released_bytes > 0 then
    update private.world_storage_quota
       set reserved_bytes = reserved_bytes - v_released_bytes,
           updated_at = pg_catalog.clock_timestamp()
     where singleton = true
       and reserved_bytes >= v_released_bytes;

    if not found then
      raise exception 'storage_quota_inconsistent' using errcode = '55000';
    end if;
  end if;

  return v_released_count;
end;
$function$;

revoke all on function public.release_world_snapshot_reservation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_world_snapshot_reservation(uuid, uuid) to service_role;

revoke all on function public.release_expired_world_snapshot_reservations() from public, anon, authenticated;
grant execute on function public.release_expired_world_snapshot_reservations() to service_role;
