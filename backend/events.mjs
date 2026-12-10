// POST /api/_site/events — stores one site event in the site's own record
// (shipsite_events), rate-limited per visitor; GET stays a quiet 204.
const WINDOW_MS = 60_000;
const recent = new Map(); // per-isolate rate limit
const REFUSED = new Set(["purchase", "refund", "checkout_started", "checkout_completed"]);

function eventId() {
  return "evt_" + Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function eventsRoute(request, env, json) {
  if (request.method.toUpperCase() === "GET") {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const name = String(body?.name ?? "").trim();
  if (!name || name.length > 80) return json({ error: "bad_name" }, 400);
  if (REFUSED.has(name)) return json({ error: "refused_name" }, 400);
  const path = String(body?.path ?? "/").slice(0, 300);
  const sid = String(body?.sid ?? "").slice(0, 64);
  const props = body?.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const now = Date.now();
  for (const [key, at] of recent) if (now - at > WINDOW_MS) recent.delete(key);
  // A visitor's own flow (visit, task_start, task_complete, export) lands
  // within a minute; only refuse clearly abusive volume, not it.
  const hits = (recent.get(ip) ?? 0) + 1;
  if (hits > 60) return json({ error: "rate_limited" }, 429);
  recent.set(ip, hits);
  await env.DB.prepare("INSERT INTO shipsite_events (id, sid, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
    .bind(eventId(), sid, name, path, JSON.stringify(props)).run();
  return json({ ok: true });
}
