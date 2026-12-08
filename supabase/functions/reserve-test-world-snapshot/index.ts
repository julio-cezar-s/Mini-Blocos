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
    if (body.session_id !== "62255c0e-9fcd-4d17-b335-d6070c67efe9" ||
        body.epoch !== 1 || body.revision !== 0) {
      return reply({ error: "test_session_version_mismatch" }, 400);
    }

    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.rpc("reserve_test_world_snapshot", {
      p_session_id: body.session_id,
      p_user_id: userData.user.id,
      p_epoch: body.epoch,
      p_revision: body.revision
    });
    if (error || !data) return reply({ error: "test_reservation_failed" }, 409);

    const { data: signed, error: signError } =
      await admin.storage.from("world-snapshots").createSignedUploadUrl(data.storage_path, { upsert: false });
    if (signError || !signed) {
      await admin.rpc("release_world_snapshot_reservation", {
        p_reservation_id: data.reservation_id, p_user_id: userData.user.id
      });
      return reply({ error: "signed_upload_url_failed" }, 500);
    }
    return reply({
      ok: true,
      reservation_id: data.reservation_id,
      snapshot_id: data.snapshot_id,
      storage_path: data.storage_path,
      reserved_bytes: 1024,
      expires_at: data.expires_at,
      upload_token: signed.token
    });
  } catch (error) {
    console.error("reserve-test-world-snapshot failed", error);
    return reply({ error: "internal_server_error" }, 500);
  }
});