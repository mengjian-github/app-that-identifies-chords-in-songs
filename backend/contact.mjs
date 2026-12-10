// POST /api/_site/contact — stores a contact message, rate-limited.
const WINDOW_MS = 60_000;
const recent = new Map(); // per-isolate rate limit

export async function contactRoute(request, env, json) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = String(body?.email ?? "").trim();
  const message = String(body?.message ?? "").trim();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "bad_email" }, 400);
  if (!message || message.length > 5000) return json({ error: "bad_message" }, 400);
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const now = Date.now();
  for (const [key, at] of recent) if (now - at > WINDOW_MS) recent.delete(key);
  if (recent.has(ip)) return json({ error: "rate_limited" }, 429);
  recent.set(ip, now);
  const name = String(body?.name ?? "").trim().slice(0, 200);
  await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, datetime('now'))")
    .bind("msg_" + Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, "0")).join(""),
      new URL(request.url).searchParams.get("path") ?? new URL(request.url).pathname,
      JSON.stringify({ name, email, message })).run();
  return json({ ok: true });
}
