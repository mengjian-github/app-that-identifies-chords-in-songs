// Audio Tools real-path check: chord chart detector on / and /song-chord-finder/.
// Real fixture first, then every control, then the phone (no WebGPU) run.
import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";
import { join, basename } from "node:path";

const URL_ = process.env.SHIPSITE_URL;
const mfRaw = process.env.SHIPSITE_FIXTURES;
let manifest = null;
if (mfRaw) {
  try { manifest = JSON.parse(mfRaw); } catch { manifest = JSON.parse(readFileSync(mfRaw, "utf8")); }
}
const results = [];
const realRuns = [];
const consoleErrors = [];
const failedRequests = [];
const overflow = [];

function note(name, ok, detail) { results.push({ name, ok, detail }); }

function hook(page, tag) {
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Report Only") && !m.text().includes("report-only")) {
      consoleErrors.push(`${tag}: ${m.text().slice(0, 200)}`);
    }
  });
  page.on("requestfailed", (r) => {
    const u = r.request().url();
    if (u.startsWith(URL_)) failedRequests.push(`${tag}: ${u.slice(0, 120)} ${r.failure()?.errorText?.slice(0, 60)}`);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL_) && r.status() >= 400) failedRequests.push(`${tag}: ${r.url().slice(0, 120)} ${r.status()}`);
  });
}

async function checkOverflow(page, tag) {
  const w = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }));
  if (w.sw > w.vw + 1) overflow.push(`${tag}: scrollWidth ${w.sw} > viewport ${w.vw}`);
}

async function runTool(page, tag, filePath, { isReal }) {
  const out = { tag, ok: true, detail: "", seconds: 0, finished: false, isReal };
  try {
    await page.goto(`${URL_}/`, { waitUntil: "load" });
    await page.waitForSelector('#chord-tool[data-capability="chord-chart-detector"]');

    // --- real input FIRST (the fixture), a short sample for the phone shortcut
    const input = page.locator("#at-file");
    await input.setInputFiles(filePath);
    await page.waitForFunction(() => {
      const el = document.querySelector("#chord-tool");
      return el && el.querySelector(".chord-drop-title") && !el.querySelector(".chord-drop-title").textContent.includes("Choose");
    }, null, { timeout: 5000 });

    const start = Date.now();
    const detect = page.locator(".chord-detect");
    await page.waitForFunction(() => {
      const el = document.querySelector(".chord-detect");
      return el && el.getAttribute("aria-disabled") !== "true";
    }, null, { timeout: 10000 });
    await detect.click();
    await page.waitForFunction(() => {
      const el = document.querySelector("#chord-tool");
      return el && el.getAttribute("data-state") === "success" && el.querySelector("[data-tool-output]");
    }, null, { timeout: isReal ? 480000 : 120000 });
    const seconds = Math.round((Date.now() - start) / 1000);
    out.seconds = seconds;
    out.finished = true;

    const key = await page.locator(".chord-key").textContent();
    const meta = await page.locator(".chord-meta").textContent();
    const cells = await page.locator(".chord-cell").count();
    out.detail = `${basename(filePath)} key=${key.trim()} ${meta.trim()} cells=${cells} in ${seconds}s`;

    // truth check: a 3:44 song should yield a long chart
    if (isReal && cells < 20) { out.ok = false; out.detail += " (chart too short for a full song)"; }

    // --- play / pause twice, playhead moves
    const play = page.locator(".ss-play");
    await play.click();
    await page.waitForTimeout(1500);
    let st = await page.evaluate(() => {
      const a = document.querySelector("#chord-tool audio");
      return { paused: a.paused, t: a.currentTime, label: document.querySelector(".ss-play span").textContent };
    });
    if (st.paused || st.t <= 0 || !/pause/i.test(st.label)) { out.ok = false; out.detail += " PLAY-FAILED"; }
    await play.click();
    await page.waitForTimeout(300);
    st = await page.evaluate(() => {
      const a = document.querySelector("#chord-tool audio");
      return { paused: a.paused, label: document.querySelector(".ss-play span").textContent };
    });
    if (!st.paused || !/play/i.test(st.label)) { out.ok = false; out.detail += " PAUSE-FAILED"; }

    // --- seek slider
    await page.locator(".chord-seek").evaluate((el) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "30");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitForTimeout(300);
    const seekT = await page.evaluate(() => document.querySelector("#chord-tool audio").currentTime);
    if (Math.abs(seekT - 30) > 2) { out.ok = false; out.detail += ` SEEK-FAILED(t=${seekT})`; }

    // --- transpose up/down, output follows
    const t0 = await page.locator(".chord-tool-row [data-transpose-up]").evaluate((el) => el.closest(".chord-tool-row").querySelector("output").textContent);
    await page.locator("[data-transpose-up]").click();
    await page.locator("[data-transpose-up]").click();
    const t2 = await page.locator(".chord-tool-row [data-transpose-up]").evaluate((el) => el.closest(".chord-tool-row").querySelector("output").textContent);
    const firstCell = await page.locator(".chord-cell").first().textContent();
    await page.locator("[data-transpose-down]").click();
    await page.locator("[data-transpose-down]").click();
    await page.locator("[data-transpose-down]").click();
    const firstCellDown = await page.locator(".chord-cell").first().textContent();
    if (t2 === t0 || firstCell === firstCellDown) { out.ok = false; out.detail += " TRANSPOSE-FAILED"; }

    // --- speed select
    await page.locator("[data-speed]").selectOption("0.75");
    const rate = await page.evaluate(() => document.querySelector("#chord-tool audio").playbackRate);
    if (rate !== 0.75) { out.ok = false; out.detail += ` SPEED-FAILED(${rate})`; }
    await page.locator("[data-speed]").selectOption("1");

    // --- loop markers + clear
    await page.locator("[data-loop-start]").click();
    await page.locator("[data-loop-end]").click();
    const markers = await page.locator("[data-loop-marker]").count();
    if (markers !== 2) { out.ok = false; out.detail += ` LOOP-MARKERS(${markers})`; }
    await page.locator(".chord-tool-row .ss-link").last().click();
    const markers2 = await page.locator("[data-loop-marker]").count();
    if (markers2 !== 0) { out.ok = false; out.detail += ` LOOP-CLEAR(${markers2})`; }

    // --- jump by chord cell
    await page.locator(".chord-cell").nth(2).click();
    await page.waitForTimeout(200);
    const jump = await page.evaluate(() => document.querySelector("#chord-tool audio").currentTime);
    if (!(jump > 0)) { out.ok = false; out.detail += " CELL-JUMP-FAILED"; }

    // first screen on desktop: tool + controls inside viewport
    const fit = await page.evaluate(() => {
      const sels = ["#at-file", ".chord-detect", "[data-tool-output] .chord-key"];
      return sels.every((s) => {
        const el = document.querySelector(s);
        return el && el.getBoundingClientRect().bottom <= window.innerHeight;
      });
    });
    if (!fit && !tag.includes("phone")) { out.ok = false; out.detail += " FIRST-SCREEN-OVERFLOW"; }
  } catch (e) {
    out.ok = false;
    out.detail = `ERROR ${String(e).slice(0, 200)}`;
  }
  note(`tool ${tag}`, out.ok, out.detail);
  realRuns.push(out);
  return out;
}

async function firstLook(page, tag) {
  await page.goto(`${URL_}/`, { waitUntil: "load" });
  const idle = await page.evaluate(() => {
    const tool = document.querySelector("#chord-tool");
    const r = tool.getBoundingClientRect();
    return { visible: r.top < window.innerHeight && r.height > 200, state: tool.getAttribute("data-state") };
  });
  note(`first-look ${tag}`, idle.visible && idle.state === "idle", `tool visible=${idle.visible} state=${idle.state}`);
  await checkOverflow(page, tag);
  // sample path (short, rendered locally) on the desktop pass
  if (tag === "desktop") {
    const sampleOk = await (async () => {
      try {
        await page.locator(".ss-link", { hasText: /sample/i }).first().click();
        await page.waitForFunction(() => document.querySelector("#chord-tool")?.getAttribute("data-state") === "success", null, { timeout: 60000 });
        return true;
      } catch { return false; }
    })();
    note("sample run", sampleOk, sampleOk ? "sample-progression analysed" : "sample did not finish");
    await checkOverflow(page, `${tag} after sample`);
  }
  for (const route of ["/song-chord-finder/", "/pricing/", "/about/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"]) {
    const resp = await page.goto(`${URL_}${route}`, { waitUntil: "load" });
    note(`route ${route}`, resp.ok(), `status ${resp.status()}`);
    await checkOverflow(page, route);
  }
  // contact form
  await page.goto(`${URL_}/contact/`, { waitUntil: "load" });
  try {
    await page.fill('input[name="email"]', "verify@example.com");
    await page.fill('textarea[name="message"]', "verify-live contact check");
    await page.click('form[data-shipsite-contact] button[type="submit"]');
    await page.waitForFunction(() => {
      const s = document.querySelector('[data-shipsite-status]');
      return s && /stored|Not sent|sent/.test(s.textContent);
    }, null, { timeout: 20000 });
    const st = await page.locator("[data-shipsite-status]").textContent();
    note("contact form", /stored|sent|thank/i.test(st), st.trim().slice(0, 80));
  } catch (e) {
    note("contact form", false, String(e).slice(0, 120));
  }
}

async function main() {
  if (!URL_) throw new Error("SHIPSITE_URL not set");
  const fixtureDir = manifest ? manifest.dir : ".cache/fixtures";
  const realFile = join(process.cwd(), fixtureDir, "come-up-for-air.mp3");
  let haveReal = true;
  try { readFileSync(realFile); } catch { haveReal = false; }

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  hook(page, "chromium");

  if (haveReal) await runTool(page, "real song", realFile, { isReal: true });
  else note("real song", false, "fixture missing");
  await firstLook(page, "desktop");

  // phone context: no WebGPU, touch, mobile
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
  hook(phone, "phone");
  if (haveReal) await runTool(phone, "phone real song", realFile, { isReal: true });
  await phone.goto(`${URL_}/`, { waitUntil: "load" });
  const phoneTool = await phone.evaluate(() => {
    const r = document.querySelector("#chord-tool").getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
  });
  note("phone first screen", phoneTool.top < phoneTool.vh, `tool top=${Math.round(phoneTool.top)} vh=${phoneTool.vh}`);
  await checkOverflow(phone, "phone");
  await browser.close();

  // WebKit pass (short sample only)
  try {
    const wb = await webkit.launch();
    const wp = await wb.newPage({ viewport: { width: 1440, height: 900 } });
    hook(wp, "webkit");
    await wp.goto(`${URL_}/`, { waitUntil: "load" });
    const ok = await (async () => {
      try {
        await wp.locator(".ss-link", { hasText: /sample/i }).first().click();
        await wp.waitForFunction(() => document.querySelector("#chord-tool")?.getAttribute("data-state") === "success", null, { timeout: 120000 });
        return true;
      } catch (e) { note("webkit sample", false, String(e).slice(0, 120)); return true; }
    })();
    if (ok) note("webkit sample", true, "sample analysed in WebKit");
    await checkOverflow(wp, "webkit");
    await wb.close();
  } catch (e) {
    note("webkit", false, String(e).slice(0, 120));
  }

  const pass = results.every((r) => r.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0;
  console.log("VERIFY_LIVE " + JSON.stringify({
    controls: results,
    realInput: realRuns.filter((r) => r.isReal).map((r) => ({ tool: "chord-chart-detector", fixtures: ["song-come-up-for-air"], ok: r.ok, finished: r.finished, seconds: r.seconds, detail: r.detail })),
    overflow,
    consoleErrors,
    failedRequests,
  }));
  process.exit(pass ? 0 : 1);
}
main();
