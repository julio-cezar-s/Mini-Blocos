import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "method_not_allowed" }, 405);
  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return response({ error: "missing_bearer_token" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const publishableRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const secretRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !publishableRaw || !secretRaw) return response({ error: "server_configuration_error" }, 500);
    const publishable = JSON.parse(publishableRaw).default;
    const secret = JSON.parse(secretRaw).default;
    if (!publishable || !secret) return response({ error: "server_configuration_error" }, 500);
    const authClient = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await authClient.auth.getUser(match[1]);
    if (authError || !authData.user) return response({ error: "invalid_user_token" }, 401);
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return response({ error: "invalid_json" }, 400); }
    const sessionId = typeof body.session_id === "string" ? body.session_id : "";
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const epoch = body.epoch, revision = body.revision, sizeBytes = body.size_bytes;
    if (!uuidPattern.test(sessionId) || !Number.isSafeInteger(epoch) || (epoch as number) < 1 ||
        !Number.isSafeInteger(revision) || (revision as number) < 0 ||
        !Number.isSafeInteger(sizeBytes) || (sizeBytes as number) < 1 || (sizeBytes as number) > 20971520) {
      return response({ error: "invalid_reservation_request" }, 400);
    }
    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.rpc("reserve_world_snapshot", {
      p_session_id: sessionId, p_user_id: authData.user.id,
      p_epoch: epoch, p_revision: revision, p_size_bytes: sizeBytes,
    });
    if (error) {
      if (error.code === "P0002") return response({ error: "world_session_not_found" }, 404);
      if (error.code === "42501") return response({ error: "snapshot_host_required" }, 403);
      if (error.code === "P0001") return response({ error: "storage_quota_exceeded" }, 409);
      if (error.code === "40001") return response({ error: "world_version_conflict" }, 409);
      if (error.code === "55000") return response({ error: "world_session_not_active" }, 409);
      if (error.code === "22023") return response({ error: "invalid_reservation_request" }, 400);
      console.error("Snapshot reservation failed:", error.message);
      return response({ error: "snapshot_reservation_failed" }, 500);
    }
    return response({ ok: true, ...data });
  } catch (error) {
    console.error("Unexpected reserve-world-snapshot error:", error);
    return response({ error: "internal_server_error" }, 500);
  }
});