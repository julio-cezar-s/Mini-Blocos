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
    const publishableKeysRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !publishableKeysRaw || !secretKeysRaw) return response({ error: "server_configuration_error" }, 500);
    const publishableKey = JSON.parse(publishableKeysRaw).default;
    const secretKey = JSON.parse(secretKeysRaw).default;
    if (!publishableKey || !secretKey) return response({ error: "server_configuration_error" }, 500);

    const authClient = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await authClient.auth.getUser(match[1]);
    if (authError || !authData.user) return response({ error: "invalid_user_token" }, 401);

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return response({ error: "invalid_json" }, 400); }
    const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
    const peerId = typeof body.peer_id === "string" ? body.peer_id.trim() : "";
    const requesterPeerId = typeof body.requester_peer_id === "string" ? body.requester_peer_id.trim() : "";
    const epoch = body.epoch;
    const messageType = typeof body.message_type === "string" ? body.message_type.trim() : "blk";
    const allowedTypes = new Set(["blk", "ps", "tm", "hello", "ack", "full", "transfer_fail", "snap_ready", "bye", "resync_hello", "sync_complete"]);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
        || !/^[a-z0-9]{6}$/.test(peerId) || !/^[a-z0-9]{6}$/.test(requesterPeerId) || !Number.isSafeInteger(epoch) || epoch < 1
        || !allowedTypes.has(messageType)) {
      return response({ error: "invalid_peer_authorization_request" }, 400);
    }

    const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.rpc("authorize_world_message_peer", {
      p_session_id: sessionId,
      p_requester_user_id: authData.user.id,
      p_requester_peer_id: requesterPeerId,
      p_peer_id: peerId,
      p_epoch: epoch,
      p_message_type: messageType,
    });
    if (error) {
      console.error("World message peer authorization failed:", error.message);
      return response({ error: "peer_authorization_failed" }, 500);
    }
    if (!data || data.session_id !== sessionId || data.peer_id !== peerId || data.epoch !== epoch
        || typeof data.user_id !== "string" || !data.public_key) {
      return response({ ok: false, error: "peer_not_authorized" }, 403);
    }
    return response({ ok: true, authorization: data });
  } catch (error) {
    console.error("Unexpected world message peer authorization error:", error);
    return response({ error: "internal_server_error" }, 500);
  }
});
