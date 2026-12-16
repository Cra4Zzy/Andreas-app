// No session exists at first login. The expiring, single-use starter is the credential.
// No request body, password, digest, admin response or bearer token is logged.
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const reply = (code: string, status = 200) =>
  new Response(JSON.stringify({ code }), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply("method", 405);
  if (!req.headers.get("content-type")?.includes("application/json") ||
      Number(req.headers.get("content-length")) > 2048) return reply("invalid", 400);
  const input = await req.json().catch(() => null);
  const { username, starter, password } = input || {};
  if (typeof username !== "string" || !/^AB-([A-F0-9]{4}-){2}[A-F0-9]{4}$/.test(username) ||
      typeof starter !== "string" || !/^Start-([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/.test(starter))
    return reply("invalid", 400);
  const bytes = new TextEncoder();
  if (typeof password !== "string" || password.trim().length < 12 ||
      bytes.encode(password).length > 72 || /^start-/i.test(password) ||
      password.includes("\u0000")) return reply("password", 400);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply("unavailable", 503);
  const serverHeaders = { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.encode(starter)));
  const digest = Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
  const claim = crypto.randomUUID();
  async function rpc(step: string) {
    const response = await fetch(url + "/rest/v1/rpc/abbate_redeem_learner_start", {
      method: "POST", headers: serverHeaders, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({p_name: username, p_digest: digest, p_claim: claim, p_step: step}),
    });
    if (!response.ok) throw new Error("unavailable");
    return await response.json();
  }
  try {
    const account = await rpc("claim");
    if (!account?.id) return reply("invalid", 400);
    // The target ID always comes from the claimed record, never the request.
    const email = username.toLowerCase() + "@lernzugang.gabelstaplerfahrschule-andreas.de";
    const update = account.linked === true;
    const response = await fetch(url + "/auth/v1/admin/users" + (update ? "/" + account.id : ""), {
      method: update ? "PUT" : "POST", headers: serverHeaders, signal: AbortSignal.timeout(20000),
      body: JSON.stringify(update ? { password } : { id: account.id, email, password, email_confirm: true }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.id !== account.id || data?.email !== email) {
      await rpc("release");
      if (data?.error_code === "weak_password" || data?.error_code === "same_password")
        return reply("password", 400);
      return reply("unavailable", 503);
    }
    const result = await rpc("finish");
    return result?.activated ? reply("activated") : reply("unavailable", 503);
  } catch {
    // When the outcome is uncertain, keep the short lease to prevent parallel writes.
    return reply("unavailable", 503);
  }
});
