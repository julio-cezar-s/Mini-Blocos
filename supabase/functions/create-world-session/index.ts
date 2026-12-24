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

async function getClientIpHash(req: Request): Promise<string | null> {
  const rawIp = req.headers.get("cf-connecting-ip")?.trim().toLowerCase() ?? "";
  const validIpv4 = rawIp.split(".").length === 4 &&
    rawIp.split(".").every(part => /^\\d{1,3}$/.test(part) && Number(part) <= 255);
  const validIpv6 = rawIp.includes(":") && rawIp.length <= 45 && /^[0-9a-f:]+$/.test(rawIp);
  if ((!validIpv4 && !validIpv6) || rawIp.length > 45) return null;

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawIp));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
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

    const publishableKeys = JSON.parse(publishableKeysRaw);
    const secretKeys = JSON.parse(secretKeysRaw);
    const publishableKey = publishableKeys.default;
    const secretKey = secretKeys.default;
    if (!publishableKey || !secretKey) {
      console.error("Default publishable/secret API keys are unavailable.");
      return response({ error: "server_configuration_error" }, 500);
    }

    const token = match[1];
    const authClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "invalid_user_token" }, 401);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return response({ error: "invalid_json" }, 400);
    }

    const roomCode = typeof body.room_code === "string" ? body.room_code.trim().toUpperCase() : "";
    const seed = typeof body.seed === "string" ? body.seed : "";
    const playerName = typeof body.player_name === "string" ? body.player_name.trim().slice(0, 24) : "";

    if (!/^[A-Z0-9]{4,8}$/.test(roomCode)) return response({ error: "invalid_room_code" }, 400);
    if (!seed || seed.length > 128) return response({ error: "invalid_seed" }, 400);

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const ipHash = await getClientIpHash(req);
    if (!ipHash) return response({ error: "client_ip_unavailable" }, 503);
    const { data: ipRateAllowed, error: ipRateError } = await admin.rpc("consume_world_ip_rate_limit", {
      p_ip_hash: ipHash,
      p_action: "create_room",
    });
    if (ipRateError) {
      console.error("Room creation IP rate limit check failed:", ipRateError.message);
      return response({ error: "ip_request_limit_check_failed" }, 500);
    }
    if (ipRateAllowed !== true) return response({ error: "too_many_room_creation_attempts_from_ip" }, 429);
    const { data: rateAllowed, error: rateError } = await admin.rpc("consume_world_action_rate_limit", {
      p_user_id: authData.user.id,
      p_action: "create_room",
    });
    if (rateError) {
      console.error("Room creation rate limit check failed:", rateError.message);
      return response({ error: "request_limit_check_failed" }, 500);
    }
    if (rateAllowed !== true) return response({ error: "too_many_room_creation_attempts" }, 429);

    const { data, error } = await admin.rpc("create_world_session", {
      p_room_code: roomCode,
      p_seed: seed,
      p_host_user_id: authData.user.id,
      p_player_name: playerName || "Anfitrião",
    });

    if (error) {
      if (error.code === "23505") return response({ error: "room_already_registered" }, 409);
      console.error("Session registration failed:", error.message);
      return response({ error: "session_registration_failed" }, 500);
    }

    return response({ ok: true, ...data });
  } catch (error) {
    console.error("Unexpected create-world-session error:", error);
    return response({ error: "internal_server_error" }, 500);
  }
});
