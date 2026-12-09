import { createClient } from "npm:@supabase/supabase-js@2";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  try {
    const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\\s+(.+)$/i)?.[1];
    if (!token) return reply({ error: "missing_bearer_token" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const publishable = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default;
    const secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (!url || !publishable || !secret) return reply({ error: "server_configuration_error" }, 500);

    const auth = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(token);
    if (authError || !userData.user) return reply({ error: "invalid_user_token" }, 401);

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (typeof body.reservation_id !== "string" || !uuid.test(body.reservation_id)) {
      return reply({ error: "invalid_reservation_id" }, 400);
    }

    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: info, error: infoError } = await admin.rpc("get_expired_world_snapshot_cleanup_info", {
      p_reservation_id: body.reservation_id,
      p_user_id: userData.user.id,
    });
    if (infoError || !info) return reply({ error: "expired_snapshot_not_found_or_not_eligible" }, 404);
    if (info.reservation_id !== body.reservation_id ||
        info.status !== "released" || info.snapshot_status !== "failed" ||
        info.size_bytes < 1 || info.size_bytes > 20971520 ||
        typeof info.session_id !== "string" || !uuid.test(info.session_id) ||
        typeof info.storage_path !== "string") {
      return reply({ error: "snapshot_cleanup_scope_mismatch" }, 409);
    }

    const parts = info.storage_path.split("/");
    if (parts.length !== 4 || parts[0] !== info.session_id ||
        !/^\\d+$/.test(parts[1]) || !/^\\d+$/.test(parts[2]) ||
        parts[3] !== body.reservation_id + ".bin") {
      return reply({ error: "snapshot_storage_path_invalid" }, 409);
    }

    const bucket = admin.storage.from("world-snapshots");
    const folder = parts.slice(0, 3).join("/");
    const fileName = parts[3];
    const { data: before, error: beforeError } = await bucket.list(folder, { search: fileName, limit: 2 });
    if (beforeError) return reply({ error: "storage_verification_failed" }, 409);
    const exists = (before ?? []).some(item => item.name === fileName);
    if (exists) {
      const { error: removeError } = await bucket.remove([info.storage_path]);
      if (removeError) return reply({ error: "storage_cleanup_failed" }, 409);
    }
    const { data: after, error: afterError } = await bucket.list(folder, { search: fileName, limit: 2 });
    if (afterError) return reply({ error: "storage_verification_failed" }, 409);
    if ((after ?? []).some(item => item.name === fileName)) {
      return reply({ error: "storage_object_still_exists" }, 409);
    }
    return reply({ ok: true, removed: exists, reservation_id: body.reservation_id });
  } catch (error) {
    console.error("cleanup-expired-world-snapshot failed", error);
    return reply({ error: "internal_server_error" }, 500);
  }
});
