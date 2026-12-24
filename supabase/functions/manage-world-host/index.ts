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

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "method_not_allowed" }, 405);

  try {
    const match = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i);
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
    if (!publishableKey || !secretKey) return response({ error: "server_configuration_error" }, 500);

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

    const action = body.action;
    const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
    // Retomada por código localiza a sessão no banco; não recebe session_id do cliente.
    // Todas as ações que operam sobre uma sessão conhecida continuam exigindo UUID válido.
    if (action !== "resume_by_room_code" && !uuidPattern.test(sessionId)) {
      return response({ error: "invalid_session_id" }, 400);
    }

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === "resume") {
      const expectedEpoch = body.expected_epoch;
      if (!Number.isSafeInteger(expectedEpoch) || (expectedEpoch as number) < 2) {
        return response({ error: "invalid_recovery_resume" }, 400);
      }
      const { data, error } = await admin.rpc("resume_world_host_recovery", {
        p_session_id: sessionId,
        p_user_id: authData.user.id,
        p_expected_epoch: expectedEpoch,
      });
      if (error) {
        if (error.code === "22023") return response({ error: "invalid_recovery_resume" }, 400);
        console.error("Host recovery resume failed:", error.message);
        return response({ error: "recovery_resume_failed" }, 500);
      }
      if (!data || data.ok !== true) return response({ ok: false, result: data });
      return response({ ok: true, result: data });
    }

    if (action === "resume_by_room_code") {
      const roomCode = typeof body.room_code === "string" ? body.room_code.trim().toUpperCase() : "";
      if (!/^[A-Z0-9]{4,8}$/.test(roomCode)) {
        return response({ error: "invalid_recovery_resume" }, 400);
      }
      const { data, error } = await admin.rpc("resume_world_host_recovery_by_code", {
        p_room_code: roomCode,
        p_user_id: authData.user.id,
      });
      if (error) {
        if (error.code === "22023") return response({ error: "invalid_recovery_resume" }, 400);
        console.error("Host recovery lookup failed:", error.message);
        return response({ error: "recovery_resume_failed" }, 500);
      }
      if (!data || data.ok !== true) return response({ ok: false, result: data });
      return response({ ok: true, result: data });
    }

    if (action === "claim") {
      const expectedEpoch = body.expected_epoch;
      const snapshotId = typeof body.snapshot_id === "string" ? body.snapshot_id.trim() : "";
      const checksum = typeof body.checksum === "string" ? body.checksum.trim() : "";
      if (!Number.isSafeInteger(expectedEpoch) || (expectedEpoch as number) < 1 ||
          !uuidPattern.test(snapshotId) || !/^[0-9a-f]{64}$/.test(checksum)) {
        return response({ error: "invalid_claim_request" }, 400);
      }

      const { data, error } = await admin.rpc("claim_world_host", {
        p_session_id: sessionId,
        p_user_id: authData.user.id,
        p_expected_epoch: expectedEpoch,
        p_snapshot_id: snapshotId,
        p_snapshot_checksum: checksum,
      });
      if (error) {
        if (error.code === "22023") return response({ error: "invalid_claim_request" }, 400);
        console.error("Atomic host claim failed:", error.message);
        return response({ error: "host_claim_failed" }, 500);
      }
      return response({ ok: true, result: data });
    }

    if (action === "complete_recovery") {
      const epoch = body.epoch;
      const peerId = typeof body.peer_id === "string" ? body.peer_id.trim() : "";
      if (!Number.isSafeInteger(epoch) || (epoch as number) < 2 || !/^[a-z0-9]{6}$/.test(peerId)) {
        return response({ error: "invalid_recovery_request" }, 400);
      }
      const { data, error } = await admin.rpc("complete_world_host_recovery", {
        p_session_id: sessionId,
        p_user_id: authData.user.id,
        p_epoch: epoch,
        p_peer_id: peerId,
      });
      if (error) {
        if (error.code === "22023") return response({ error: "invalid_recovery_request" }, 400);
        console.error("Host recovery confirmation failed:", error.message);
        return response({ error: "recovery_confirmation_failed" }, 500);
      }
      return response({ ok: true, result: data });
    }

    return response({ error: "invalid_action" }, 400);
  } catch (error) {
    console.error("World host management failed:", error);
    return response({ error: "internal_server_error" }, 500);
  }
});
