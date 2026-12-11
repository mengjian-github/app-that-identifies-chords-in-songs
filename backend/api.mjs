// Audio Tools — the site's own /api routes, per .shipsite/plan/backend-contract.md.
// worker.mjs calls handleApi(request, env) before the assets layer; a null
// return falls through to the pages.
import { contactRoute } from "./contact.mjs";
import { eventsRoute, statsRoute } from "./events.mjs";
import { payRoutes } from "./pay.mjs";
import { authRoutes } from "./auth.mjs";
import { appRoutes } from "./app.mjs";

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
}

const EXTERNAL_HOSTS = ["api.stripe.com", "accounts.google.com", "oauth2.googleapis.com", "www.googleapis.com", "api.replicate.com", "billing.stripe.com"];

export function apiJson(body, status = 200) { return json(body, status); }
export { EXTERNAL_HOSTS };

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/")) return null;
  const method = request.method.toUpperCase();
  try {
    if (path === "/api/auth/config" && method === "GET") return authRoutes.config(env);
    if (path === "/api/auth/google/start" && method === "GET") return authRoutes.start(request, env, url);
    if (path === "/api/auth/google/callback" && method === "GET") return authRoutes.callback(request, env, url);
    if (path === "/api/auth/me" && method === "GET") return await authRoutes.me(request, env);
    if (path === "/api/auth/logout" && method === "POST") return authRoutes.logout(request);
    if (path.startsWith("/api/pay/")) {
      const name = path.slice("/api/pay/".length) || "";
      const handler = payRoutes[name];
      if (typeof handler !== "function") return json({ error: "not_found" }, 404);
      if (name === "checkout") return await handler(request, env, url, path, method, json);
      if (name === "plan") return await handler(request, env, url, method, json);
      if (name === "status") return await handler(env, json);
      return await handler(request, env, url);
    }
    if (path === "/api/_site/contact" && method === "POST") return await contactRoute(request, env, json);
    if (path === "/api/_site/events") return await eventsRoute(request, env, json);
    if (path === "/api/_site/stats") return await statsRoute(env, json);
    if (path === "/api/analyze" && method === "POST") return await appRoutes.analyze(request, env, json);
    if (path.startsWith("/api/analyze/") && method === "GET") return await appRoutes.analyzeStatus(request, env, url, json);
    if (path === "/api/export" && method === "POST") return await appRoutes.export(request, env, json);
    if (path === "/api/charts" && method === "GET") return await appRoutes.chartsList(request, env, json);
    if (path === "/api/charts" && method === "POST") return await appRoutes.chartsSave(request, env, json);
    return json({ error: "not_found" }, 404);
  } catch (err) {
    console.error(`api_error:${path}`, err);
    return json({ error: "internal_error", detail: String(err && err.message || err) }, 500);
  }
}
