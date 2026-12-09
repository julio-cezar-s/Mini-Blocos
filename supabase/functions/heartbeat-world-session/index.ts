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
    if (!url || !publishableKeysRaw || !secretKeysRaw) {
      console.error("Required Supabase environment variables are unavailable.");
      return response({ error: "server_configuration_error" }, 500);
    }

    const publishableKey = JSON.parse(publishableKeysRaw).default;
    const secretKey = JSON.parse(secretKeysRaw).default;
    if (!publishableKey || !secretKey) {
      console.error("Default publishable/secret API keys are unavailable.");
      return response({ error: "server_configuration_error" }, 500);
    }

    const authClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(match[1]);
    if (authError || !authData.user) return response({ error: "invalid_user_token" }, 401);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return response({ error: "invalid_json" }, 400);
    }

    const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)) {
      return response({ error: "invalid_session_id" }, 400);
    }

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.rpc("heartbeat_world_session", {
      p_session_id: sessionId,
      p_user_id: authData.user.id,
    });

    if (error) {
      if (error.code === "22023") return response({ error: "invalid_request" }, 400);
      console.error("World heartbeat failed:", error.message);
      return response({ error: "heartbeat_failed" }, 500);
    }
    if (!data || data.session_id !== sessionId) {
      return response({ error: "member_not_active" }, 409);
    }

    const peerId = typeof body.peer_id === "string" ? body.peer_id.trim() : "";
    const publicKey = body.public_key;
    let peerRegistered = false;
    if (peerId || publicKey) {
      if (!/^[a-z0-9]{6}$/.test(peerId) || !publicKey || typeof publicKey !== "object" || Array.isArray(publicKey)) {
        return response({ error: "invalid_peer_registration" }, 400);
      }
      const { data: peerData, error: peerError } = await admin.rpc("register_world_peer", {
        p_session_id: sessionId,
        p_user_id: authData.user.id,
        p_peer_id: peerId,
        p_epoch: data.epoch,
        p_public_key: publicKey,
      });
      if (peerError) {
        console.error("World peer registration failed:", peerError.message);
        return response({ error: "peer_registration_failed" }, 409);
      }
      peerRegistered = !!peerData && peerData.registered === true;
      if (!peerRegistered) return response({ error: "peer_registration_rejected" }, 409);
    }

    return response({ ok: true, heartbeat: data, peer_registered: peerRegistered });
  } catch (error) {
    console.error("Unexpected heartbeat error:", error);
    return response({ error: "internal_server_error" }, 500);
  }
});
