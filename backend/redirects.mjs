// backend/redirects.mjs — kept in worker.mjs's module scope history; the
// worker imports referrerPolicyFor from here for the backend modules to share.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}
