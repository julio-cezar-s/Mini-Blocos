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
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PEER_RE = /^[a-z0-9]{6}$/;
const HASH_RE = /^[A-Za-z0-9_-]{43}$/;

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
    const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (body.action === "issue") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const epoch = body.epoch;
      const targetPeerId = typeof body.target_peer_id === "string" ? body.target_peer_id.trim() : "";
      const hostPeerId = typeof body.host_peer_id === "string" ? body.host_peer_id.trim() : "";
      const manifestHash = typeof body.manifest_hash === "string" ? body.manifest_hash.trim() : "";
      if (!UUID_RE.test(sessionId) || !Number.isSafeInteger(epoch) || epoch < 1
          || !PEER_RE.test(targetPeerId) || !PEER_RE.test(hostPeerId) || !HASH_RE.test(manifestHash)) {
        return response({ error: "invalid_ticket_issue_request" }, 400);
      }
      const { data, error } = await admin.rpc("issue_world_resync_ticket", {
        p_session_id: sessionId, p_requester_user_id: authData.user.id, p_host_peer_id: hostPeerId, p_epoch: epoch,
        p_target_peer_id: targetPeerId, p_manifest_hash: manifestHash,
      });
      if (error) { console.error("Resync ticket issue failed:", error.message); return response({ error: "ticket_issue_failed" }, 500); }
      if (!data || data.session_id !== sessionId || data.epoch !== epoch
          || data.host_user_id !== authData.user.id || data.host_peer_id !== hostPeerId || data.target_peer_id !== targetPeerId
          || data.manifest_hash !== manifestHash || !UUID_RE.test(data.transfer_id)) {
        return response({ ok: false, error: "ticket_not_authorized" }, 403);
      }
      return response({ ok: true, ticket: data });
    }
    if (body.action === "consume") {
      const transferId = typeof body.transfer_id === "string" ? body.transfer_id.trim() : "";
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const epoch = body.epoch;
      const peerId = typeof body.peer_id === "string" ? body.peer_id.trim() : "";
      if (!UUID_RE.test(transferId) || !UUID_RE.test(sessionId) || !Number.isSafeInteger(epoch)
          || epoch < 1 || !PEER_RE.test(peerId)) return response({ error: "invalid_ticket_consume_request" }, 400);
      const { data, error } = await admin.rpc("consume_world_resync_ticket", {
        p_transfer_id: transferId, p_session_id: sessionId, p_requester_user_id: authData.user.id,
        p_epoch: epoch, p_peer_id: peerId,
      });
      if (error) { console.error("Resync ticket consume failed:", error.message); return response({ error: "ticket_consume_failed" }, 500); }
      const authorization = data;
      if (!authorization || authorization.transfer_id !== transferId || authorization.session_id !== sessionId
          || authorization.epoch !== epoch || authorization.target_user_id !== authData.user.id
          || authorization.target_peer_id !== peerId || !authorization.public_key
          || !HASH_RE.test(authorization.manifest_hash)) {
        return response({ ok: false, error: "ticket_not_authorized" }, 403);
      }
      return response({ ok: true, authorization });
    }
    if (body.action === "complete") {
      const transferId = typeof body.transfer_id === "string" ? body.transfer_id.trim() : "";
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const epoch = body.epoch;
      const peerId = typeof body.peer_id === "string" ? body.peer_id.trim() : "";
      if (!UUID_RE.test(transferId) || !UUID_RE.test(sessionId) || !Number.isSafeInteger(epoch)
          || epoch < 1 || !PEER_RE.test(peerId)) {
        return response({ error: "invalid_ticket_completion_request" }, 400);
      }
      const { data, error } = await admin.rpc("complete_world_resync_ticket", {
        p_transfer_id: transferId, p_session_id: sessionId, p_requester_user_id: authData.user.id,
        p_epoch: epoch, p_peer_id: peerId,
      });
      if (error) {
        console.error("Resync ticket completion failed:", error.message);
        return response({ error: "ticket_completion_failed" }, 500);
      }
      if (!data || data.ok !== true || data.session_id !== sessionId
          || data.epoch !== epoch || data.peer_id !== peerId) {
        return response({ ok: false, error: "ticket_not_completed" }, 403);
      }
      return response({ ok: true, completion: data });
    }
    return response({ error: "invalid_action" }, 400);
  } catch (error) {
    console.error("Unexpected resync ticket authorization error:", error);
    return response({ error: "internal_server_error" }, 500);
  }
});
