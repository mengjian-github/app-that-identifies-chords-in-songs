// Google sign-in — the site's own OAuth flow. Not configured, it answers
// honestly per the backend contract: /api/auth/config says so, browsers
// starting sign-in go back to the home page with a query reason, script
// calls get 409.
function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

// Public origin of this deployment (worker var, else the request's own host).
function originFor(env, requestUrl) {
  const configured = env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const url = new URL(requestUrl);
  return `${url.protocol}//${url.host}`;
}

function isBrowserNav(request) {
  return (request.headers.get("Sec-Fetch-Dest") ?? "").includes("document") || (request.headers.get("Accept") ?? "").includes("text/html");
}

function sessionCookie(token, maxAge) {
  return `at_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

async function userForToken(env, token) {
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.google_sub FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > datetime('now')`
  ).bind(token).first();
  return row ?? null;
}

export function readSessionCookie(request) {
  const cookie = request.headers.get("Cookie") ?? "";
  const match = /(?:^|;\s*)at_session=([^;]+)/.exec(cookie);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function currentUser(request, env) {
  const token = readSessionCookie(request);
  if (!token) return null;
  return userForToken(env, token);
}

// The visitor's current tier: their latest active order, else free.
export async function tierForUser(env, userId) {
  const row = await env.DB.prepare(
    `SELECT tier FROM plans_orders WHERE user_id = ? AND status IN ('active','paid') ORDER BY updated_at DESC LIMIT 1`
  ).bind(userId).first();
  return row?.tier ?? "free";
}

export const authRoutes = {
  config(env) {
    return json({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
  },

  start(request, env, url) {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      if (isBrowserNav(request)) {
        return Response.redirect(`${originFor(env, request.url)}/?sign_in=google_auth_not_configured`, 302);
      }
      return json({ error: "google_auth_not_configured" }, 409);
    }
    const state = crypto.randomUUID();
    const redirectUri = `${originFor(env, request.url)}/api/auth/google/callback`;
    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    auth.searchParams.set("redirect_uri", redirectUri);
    auth.searchParams.set("response_type", "code");
    auth.searchParams.set("scope", "openid email profile");
    auth.searchParams.set("state", state);
    const headers = { "Set-Cookie": `at_oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600` };
    return new Response(null, { status: 302, headers: { Location: auth.toString(), ...headers } });
  },

  async callback(request, env, url) {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state") ?? "";
    const cookies = request.headers.get("Cookie") ?? "";
    const expected = /(?:^|;\s*)at_oauth_state=([^;]+)/.exec(cookies)?.[1] ?? "";
    if (!code || !state || state !== expected) return json({ error: "oauth_state_invalid" }, 400);
    const redirectUri = `${originFor(env, request.url)}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri, grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return json({ error: "oauth_token_failed" }, 400);
    const accessToken = (await tokenRes.json()).access_token;
    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!infoRes.ok) return json({ error: "oauth_profile_failed" }, 400);
    const info = await infoRes.json();
    await env.DB.prepare(
      `INSERT INTO users (id, google_sub, email, created_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email`
    ).bind(crypto.randomUUID(), info.sub, info.email ?? "").run();
    const user = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(info.sub).first();
    const token = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))`
    ).bind(token, user.id).run();
    const clearState = `at_oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
    return new Response(null, {
      status: 302,
      headers: { Location: `${originFor(env, request.url)}/account/`, "Set-Cookie": `${sessionCookie(token, 60 * 60 * 24 * 30)}, ${clearState}` },
    });
  },

  async me(request, env) {
    const user = await currentUser(request, env);
    if (!user) return json({ error: "signed_out" }, 401);
    const tier = await tierForUser(env, user.id);
    return json({ email: user.email, tier, signed_in: true });
  },

  async logout(request, env) {
    const token = readSessionCookie(request);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": sessionCookie("", 0) },
    });
  },
};
