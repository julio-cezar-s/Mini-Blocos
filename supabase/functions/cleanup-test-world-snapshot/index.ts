import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  try {
    const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return reply({ error: "missing_bearer_token" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const pub = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default;
    const secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (!url || !pub || !secret) return reply({ error: "server_configuration_error" }, 500);

    const auth = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(token);
    if (authError || !userData.user) return reply({ error: "invalid_user_token" }, 401);

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (typeof body.reservation_id !== "string" || !uuid.test(body.reservation_id)) {
      return reply({ error: "invalid_reservation_id" }, 400);
    }

    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: info, error: infoError } = await admin.rpc("get_test_snapshot_cleanup_info", {
      p_reservation_id: body.reservation_id,
      p_user_id: userData.user.id
    });
    if (infoError || !info || info.size_bytes !== 1024 ||
        typeof info.storage_path !== "string" ||
        !info.storage_path.startsWith("62255c0e-9fcd-4d17-b335-d6070c67efe9/")) {
      return reply({ error: "test_snapshot_not_found" }, 404);
    }

    if (info.reservation_id !== body.reservation_id ||
        info.session_id !== "62255c0e-9fcd-4d17-b335-d6070c67efe9" ||
        !["reserved", "uploaded", "finalized", "released"].includes(info.status)) {
      return reply({ error: "test_snapshot_scope_mismatch" }, 409);
    }
    const pathParts = info.storage_path.split("/");
    if (pathParts.length !== 4 ||
        pathParts[0] !== info.session_id ||
        !/^\\d+$/.test(pathParts[1]) ||
        !/^\\d+$/.test(pathParts[2]) ||
        pathParts[3] !== body.reservation_id + ".bin") {
      return reply({ error: "test_snapshot_path_invalid" }, 409);
    }

    const bucket = admin.storage.from("world-snapshots");
    const folder = pathParts.slice(0, 3).join("/");
    const fileName = pathParts[3];
    const { data: beforeRemoval, error: listBeforeError } =
      await bucket.list(folder, { search: fileName, limit: 2 });
    if (listBeforeError) {
      console.error("test snapshot pre-cleanup verification failed", listBeforeError.message);
      return reply({ error: "storage_verification_failed" }, 409);
    }

    if ((beforeRemoval ?? []).some((item) => item.name === fileName)) {
      const { error: removeError } = await bucket.remove([info.storage_path]);
      if (removeError) {
        console.error("test snapshot object removal failed", removeError.message);
        return reply({ error: "storage_cleanup_failed" }, 409);
      }
    }

    const { data: afterRemoval, error: listAfterError } =
      await bucket.list(folder, { search: fileName, limit: 2 });
    if (listAfterError) {
      console.error("test snapshot post-cleanup verification failed", listAfterError.message);
      return reply({ error: "storage_verification_failed" }, 409);
    }
    if ((afterRemoval ?? []).some((item) => item.name === fileName)) {
      return reply({ error: "storage_object_still_exists" }, 409);
    }

    const { data: cleaned, error: cleanupError } = await admin.rpc("cleanup_test_world_snapshot", {
      p_reservation_id: body.reservation_id,
      p_user_id: userData.user.id
    });
    if (cleanupError || cleaned !== true) {
      console.error("test snapshot quota cleanup failed", cleanupError?.message);
      return reply({ error: "quota_cleanup_failed" }, 409);
    }
    return reply({ ok: true, removed: true, released_bytes: 1024 });
  } catch (error) {
    console.error("cleanup-test-world-snapshot failed", error);
    return reply({ error: "internal_server_error" }, 500);
  }
});