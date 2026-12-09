import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  try {
    const bearer = (req.headers.get("Authorization") ?? "").match(/^Bearer\\s+(.+)$/i);
    if (!bearer) return reply({ error: "missing_bearer_token" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const pubRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const secretRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !pubRaw || !secretRaw) return reply({ error: "server_configuration_error" }, 500);
    const publishable = JSON.parse(pubRaw).default;
    const secret = JSON.parse(secretRaw).default;
    if (!publishable || !secret) return reply({ error: "server_configuration_error" }, 500);

    const auth = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(bearer[1]);
    if (authError || !userData.user) return reply({ error: "invalid_user_token" }, 401);
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
    if (typeof body.session_id !== "string" || !uuid.test(body.session_id)) {
      return reply({ error: "invalid_session_id" }, 400);
    }

    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: candidates, error: claimError } = await admin.rpc("claim_world_snapshot_retention", {
      p_session_id: body.session_id, p_user_id: userData.user.id,
    });
    if (claimError) return reply({ error: "retention_claim_failed" }, 409);
    if (!Array.isArray(candidates)) return reply({ error: "invalid_retention_response" }, 500);

    const bucket = admin.storage.from("world-snapshots");
    let removed = 0;
    let freedBytes = 0;
    const failures: string[] = [];
    for (const item of candidates) {
      if (!item || item.session_id !== body.session_id ||
          typeof item.snapshot_id !== "string" || !uuid.test(item.snapshot_id) ||
          typeof item.reservation_id !== "string" || !uuid.test(item.reservation_id) ||
          typeof item.storage_path !== "string" ||
          !Number.isSafeInteger(item.size_bytes) || item.size_bytes < 1 || item.size_bytes > 20971520) {
        failures.push("invalid_candidate"); continue;
      }
      const parts = item.storage_path.split("/");
      if (parts.length !== 4 || parts[0] !== body.session_id ||
          !/^\\d+$/.test(parts[1]) || !/^\\d+$/.test(parts[2]) ||
          parts[3] !== item.reservation_id + ".bin") {
        failures.push(item.snapshot_id); continue;
      }
      const folder = parts.slice(0, 3).join("/");
      const fileName = parts[3];
      const { data: before, error: beforeError } = await bucket.list(folder, { search: fileName, limit: 2 });
      if (beforeError) { failures.push(item.snapshot_id); continue; }
      const exists = (before ?? []).some(entry => entry.name === fileName);
      if (exists) {
        const { error: removeError } = await bucket.remove([item.storage_path]);
        if (removeError) { failures.push(item.snapshot_id); continue; }
      }
      const { data: after, error: afterError } = await bucket.list(folder, { search: fileName, limit: 2 });
      if (afterError || (after ?? []).some(entry => entry.name === fileName)) {
        failures.push(item.snapshot_id); continue;
      }
      const { data: done, error: finalizeError } = await admin.rpc("finalize_world_snapshot_retention", {
        p_snapshot_id: item.snapshot_id, p_session_id: body.session_id,
        p_user_id: userData.user.id, p_storage_removed: true,
      });
      if (finalizeError || !done?.ok) { failures.push(item.snapshot_id); continue; }
      removed++;
      freedBytes += Number(done.freed_bytes ?? 0);
    }
    return reply({ ok: failures.length === 0, candidates: candidates.length,
      removed, freed_bytes: freedBytes, failures }, failures.length ? 409 : 200);
  } catch (error) {
    console.error("cleanup-old-world-snapshots failed", error);
    return reply({ error: "internal_server_error" }, 500);
  }
});
