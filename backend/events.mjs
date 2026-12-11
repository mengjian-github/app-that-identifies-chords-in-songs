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

// GET /api/_site/stats — the site's real last-7-day counts, read straight from
// shipsite_events: nothing invented, probe-marked rows (QA and repair probes)
// excluded, and the real numbers shown even when they are 0.
const PROBE = `(props IS NULL OR props NOT LIKE '%"probe":1%')`;

export async function statsRoute(env, json) {
  const row = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM shipsite_events WHERE name='page_view'
          AND occurred_at >= datetime('now', '-7 days') AND ${PROBE}) AS visits,
       (SELECT COUNT(*) FROM shipsite_events WHERE name='task_complete'
          AND occurred_at >= datetime('now', '-7 days') AND ${PROBE}) AS results,
       (SELECT COUNT(*) FROM shipsite_events WHERE name='export'
          AND occurred_at >= datetime('now', '-7 days') AND ${PROBE}) AS downloads`
  ).first();
  return json({
    days: 7,
    visits: Number(row?.visits ?? 0),
    results: Number(row?.results ?? 0),
    downloads: Number(row?.downloads ?? 0),
    generatedAt: new Date().toISOString(),
  });
}
