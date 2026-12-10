// The paid cloud lane: /api/analyze, /api/analyze/:id, /api/export,
// /api/charts. Free lane runs client-side and never touches the server.
import { allowancesFor, tierPriceUsd as _price, stripeSecretFor as _s } from "./tiers.mjs";
import { currentUser, tierForUser } from "./auth.mjs";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

function periodKey() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

async function usageFor(env, userId) {
  const period = periodKey();
  const row = await env.DB.prepare("SELECT analyses, exports FROM usage_counters WHERE user_id = ? AND period = ?").bind(userId, period).first();
  return { analyses: row?.analyses ?? 0, exports: row?.exports ?? 0 };
}

async function bumpUsage(env, userId, column) {
  const period = periodKey();
  await env.DB.prepare(
    `INSERT INTO usage_counters (user_id, period, analyses, exports) VALUES (?, ?, ?, 0)
     ON CONFLICT(user_id, period) DO NOTHING`
  ).bind(userId, period).run();
  await env.DB.prepare(`UPDATE usage_counters SET ${column} = ${column} + 1 WHERE user_id = ? AND period = ?`).bind(userId, period).run();
}

export const appRoutes = {
  async analyze(request, env, jsonFn) {
    const user = await currentUser(request, env);
    if (!user) return jsonFn({ error: "signed_out" }, 401);
    const tier = await tierForUser(env, user.id);
    const allow = allowancesFor(tier);
    if (tier === "free" || allow.cloud_analyses_month === 0) {
      return jsonFn({ error: "upgrade_required", detail: "cloud analysis is a Pro/Studio feature" }, 402);
    }
    const usage = await usageFor(env, user.id);
    if (usage.analyses >= allow.cloud_analyses_month) return jsonFn({ error: "allowance_exhausted" }, 429);
    if (!env.REPLICATE_API_TOKEN) return jsonFn({ error: "replicate_not_connected" }, 503);
    let body;
    try { body = await request.json(); } catch { return jsonFn({ error: "bad_request" }, 400); }
    const filename = String(body?.filename ?? "song.mp3");
    const contentType = String(body?.content_type ?? "audio/mpeg");
    const id = `an_${crypto.randomUUID().slice(0, 12)}`;
    const r2Key = `pending/${id}/${filename.replace(/[^\w.-]+/g, "_")}`;
    await env.DB.prepare(
      `INSERT INTO analyses (id, user_id, state, r2_key, created_at) VALUES (?, ?, 'awaiting_audio', ?, datetime('now'))`
    ).bind(id, user.id, r2Key).run();
    await bumpUsage(env, user.id, "analyses");
    // The browser PUTs the song straight to this URL; the audio lives in the
    // transient R2 window (deleted after processing, 7-day max) and nothing
    // but the metadata row persists.
    return jsonFn({ analysis_id: id, state: "awaiting_audio", upload_url: `/api/analyze/${id}/audio`, upload_headers: { "Content-Type": contentType } });
  },

  async analyzeAudio(request, env, id) {
    const user = await currentUser(request, env);
    if (!user) return json({ error: "signed_out" }, 401);
    const row = await env.DB.prepare("SELECT * FROM analyses WHERE id = ?").bind(id).first();
    if (!row || row.user_id !== user.id) return json({ error: "not_found" }, 404);
    if (row.state !== "awaiting_audio") return json({ error: "wrong_state" }, 409);
    await env.AUDIO.put(row.r2_key, await request.arrayBuffer());
    // Start the Replicate run on the owner's key.
    const started = await fetch("https://api.replicate.com/v1/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.REPLICATE_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        version: "9edbef00be7d8fe918b5f6e10e1e7d5c7dd8a7e5", // demucs pinned build; see memory note
        input: { audio: `r2://audio/${row.r2_key}`, stems: ["vocals", "other"] },
      }),
    }).catch(() => null);
    if (!started || !started.ok) {
      await env.DB.prepare("UPDATE analyses SET state = 'failed' WHERE id = ?").bind(id).run();
      return json({ error: "replicate_not_connected" }, 503);
    }
    const pred = await started.json();
    await env.DB.prepare("UPDATE analyses SET state = 'processing', replicate_id = ? WHERE id = ?").bind(pred.id, id).run();
    return json({ analysis_id: id, state: "processing" });
  },

  async analyzeStatus(request, env, url, jsonFn) {
    const id = url.pathname.split("/")[3];
    const user = await currentUser(request, env);
    if (!user) return jsonFn({ error: "signed_out" }, 401);
    const row = await env.DB.prepare("SELECT * FROM analyses WHERE id = ?").bind(id).first();
    if (!row || row.user_id !== user.id) return jsonFn({ error: "not_found" }, 404);
    if (row.state === "processing" && row.replicate_id && env.REPLICATE_API_TOKEN) {
      const poll = await fetch(`https://api.replicate.com/v1/predictions/${row.replicate_id}`, {
        headers: { Authorization: `Bearer ${env.REPLICATE_API_TOKEN}` },
      });
      if (poll.ok) {
        const pred = await poll.json();
        if (pred.status === "succeeded") {
          const result = typeof pred.output === "string" ? { output_url: pred.output } : pred.output ?? {};
          await env.DB.prepare("UPDATE analyses SET state = 'done', result_json = ? WHERE id = ?")
            .bind(JSON.stringify(result), id).run();
          await env.AUDIO.delete(row.r2_key).catch?.(() => {});
          row.state = "done";
          row.result_json = JSON.stringify(result);
        } else if (pred.status === "failed" || pred.status === "canceled") {
          await env.DB.prepare("UPDATE analyses SET state = 'failed' WHERE id = ?").bind(id).run();
          row.state = "failed";
        }
      }
    }
    const result = row.result_json ? JSON.parse(row.result_json) : null;
    return jsonFn({
      analysis_id: row.id,
      state: row.state,
      ...(row.state === "done" && result ? { key: result.key ?? "", chords: result.chords ?? [] } : {}),
    });
  },

  async export(request, env, jsonFn) {
    const user = await currentUser(request, env);
    if (!user) return jsonFn({ error: "signed_out" }, 401);
    const tier = await tierForUser(env, user.id);
    const allow = allowancesFor(tier);
    if (tier === "free") return jsonFn({ error: "upgrade_required" }, 402);
    let body;
    try { body = await request.json(); } catch { return jsonFn({ error: "bad_request" }, 400); }
    const format = body?.format === "midi" ? "midi" : body?.format === "pdf" ? "pdf" : null;
    if (!format) return jsonFn({ error: "bad_format" }, 400);
    const usage = await usageFor(env, user.id);
    if (usage.exports >= allow.exports_month) return jsonFn({ error: "allowance_exhausted" }, 429);
    await bumpUsage(env, user.id, "exports");
    const id = `ex_${crypto.randomUUID().slice(0, 10)}`;
    const bytes = format === "pdf" ? chartPdf(body) : chartMidi(body);
    await env.AUDIO.put(`exports/${id}.${format}`, bytes);
    return jsonFn({ download_url: `/api/export/${id}.${format}`, bytes: bytes.byteLength });
  },

  async exportDownload(request, env, url) {
    const user = await currentUser(request, env);
    if (!user) return new Response("Sign in to download exports.", { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    const key = `exports/${decodeURIComponent(url.pathname.split("/")[3] ?? "")}`;
    const obj = await env.AUDIO.get(key);
    if (!obj) return new Response("Export not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    return new Response(obj.body, { headers: { "Content-Type": key.endsWith(".pdf") ? "application/pdf" : "audio/midi", "Content-Disposition": "attachment", "Cache-Control": "no-store" } });
  },

  async chartsList(request, env, jsonFn) {
    const user = await currentUser(request, env);
    if (!user) return jsonFn({ error: "signed_out" }, 401);
    const tier = await tierForUser(env, user.id);
    const cap = allowancesFor(tier).library_songs;
    const rows = await env.DB.prepare("SELECT id, song, key, saved_at FROM saved_charts WHERE user_id = ? ORDER BY saved_at DESC LIMIT ?")
      .bind(user.id, cap).all();
    return jsonFn({ charts: rows.results ?? [], cap });
  },

  async chartsSave(request, env, jsonFn) {
    const user = await currentUser(request, env);
    if (!user) return jsonFn({ error: "signed_out" }, 401);
    const tier = await tierForUser(env, user.id);
    const cap = allowancesFor(tier).library_songs;
    if (cap === 0) return jsonFn({ error: "upgrade_required", detail: "the chart library is a Pro/Studio feature" }, 402);
    let body;
    try { body = await request.json(); } catch { return jsonFn({ error: "bad_request" }, 400); }
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM saved_charts WHERE user_id = ?").bind(user.id).first();
    if ((count?.n ?? 0) >= cap) return jsonFn({ error: "library_full", cap }, 402);
    const id = `ch_${crypto.randomUUID().slice(0, 10)}`;
    await env.DB.prepare("INSERT INTO saved_charts (id, user_id, song, key, chords_json, saved_at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
      .bind(id, user.id, String(body?.song ?? "Untitled"), String(body?.key ?? ""), JSON.stringify(body?.chords ?? [])).run();
    return jsonFn({ id });
  },
};

// A minimal but valid one-page PDF holding the chart as text lines.
function chartPdf(body) {
  const lines = [`Title: ${body?.title ?? body?.song ?? "Chord chart"}`, `Key: ${body?.key ?? ""}`, ""];
  for (const c of body?.chords ?? []) lines.push(`  ${String(c.t ?? 0).padStart(6)}s  ${c.symbol ?? ""}`);
  const esc = (s) => s.replace(/([()\\])/g, "\\$1");
  let content = "BT /F1 12 Tf 14 TL 50 780 Td\n";
  for (const line of lines.slice(0, 50)) content += `(${esc(line.slice(0, 80))}) Tj T*\n`;
  content += "ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

// Type-0 MIDI: one note-on per chord change, root at C4 by rough symbol.
function chartMidi(body) {
  const NOTE = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 };
  const events = [];
  const chords = body?.chords ?? [];
  chords.forEach((c, i) => {
    const t = Math.round((c.t ?? i * 4) * 480); // 480 ticks per second
    const root = NOTE[(c.symbol ?? "C")[0].toUpperCase()] ?? 60;
    events.push({ t, data: [0x90, root, 90] });
    events.push({ t, data: [0x90, root + 4, 80] });
    events.push({ t, data: [0x90, root + 7, 70] });
    events.push({ t: t + 480, data: [0x80, root, 0] });
    events.push({ t: t + 480, data: [0x80, root + 4, 0] });
    events.push({ t: t + 480, data: [0x80, root + 7, 0] });
  });
  events.sort((a, b) => a.t - b.t);
  const track = [];
  let last = 0;
  for (const e of events) {
    const delta = Math.max(0, e.t - last);
    last = e.t;
    let d = delta, bytes = [];
    do { bytes.unshift((d & 0x7f) | (bytes.length ? 0x80 : 0)); d >>= 7; } while (d > 0);
    track.push(...bytes, ...e.data);
  }
  track.push(0, 0xff, 0x2f, 0x00);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x1e, 0x48];
  const len = track.length;
  const trackChunk = [0x4d, 0x54, 0x72, 0x6b, (len >> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...track];
  return new Uint8Array([...header, ...trackChunk]);
}
