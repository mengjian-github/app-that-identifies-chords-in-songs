// Stripe checkout, return, webhook, plan and portal — the site's own pay
// routes, per the backend contract. Preview charges with the test key,
// production with the live one (tiers.mjs). Missing key: 503
// stripe_not_connected on checkout/portal, per the contract.
import { allowancesFor, stripeSecretFor, stripeMode, tierPriceUsd } from "./tiers.mjs";
import { currentUser, tierForUser } from "./auth.mjs";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

function originFor(env, requestUrl) {
  if (env.NEXT_PUBLIC_SITE_URL) return env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");
  const url = new URL(requestUrl);
  return `${url.protocol}//${url.host}`;
}

async function stripeApi(secret, path, params) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  const body = await res.json();
  return { ok: res.ok, body };
}

// First-time-only intro price: a coupon for one billing period ($2.99 off the
// first month, then $6.99/mo) delivered through a promotion code restricted to
// a customer's first transaction, per the contract's intro offer.
async function introPromotionIfNeeded(secret, projectId) {
  const couponName = "Audio Tools Pro — first month intro";
  const existingPromo = await fetch(`https://api.stripe.com/v1/promotion_codes?code=INTRO299&active=true&limit=1`, { headers: { Authorization: `Bearer ${secret}` } });
  if (existingPromo.ok) {
    const found = (await existingPromo.json()).data?.[0];
    if (found) return found.id;
  }
  let couponId = null;
  const createdCoupon = await stripeApi(secret, "coupons", {
    name: couponName,
    amount_off: "400",
    currency: "usd",
    duration: "once",
    "metadata[shipsite_project_id]": projectId ?? "",
  });
  if (createdCoupon.ok) couponId = createdCoupon.body.id;
  if (!couponId) {
    const list = await fetch(`https://api.stripe.com/v1/coupons?limit=20`, { headers: { Authorization: `Bearer ${secret}` } });
    if (list.ok) couponId = (await list.json()).data?.find((c) => c.name === couponName)?.id ?? null;
  }
  if (!couponId) return null;
  const created = await stripeApi(secret, "promotion_codes", {
    coupon: couponId,
    code: "INTRO299",
    "restrictions[first_time_transaction]": "true",
  });
  if (created.ok) return created.body.id;
  const again = await fetch(`https://api.stripe.com/v1/promotion_codes?code=INTRO299&limit=1`, { headers: { Authorization: `Bearer ${secret}` } });
  if (again.ok) return (await again.json()).data?.[0]?.id ?? null;
  return null;
}

// The catalog prices the site set up in Stripe (tagged with this project's id
// and tier), so checkout charges exactly what the pricing contract states.
const priceCache = new Map(); // tier:billing -> price id
async function catalogPriceId(secret, projectId, tier, billing) {
  const key = `${tier}:${billing}`;
  if (priceCache.has(key)) return priceCache.get(key);
  const query = `active:'true' AND metadata['shipsite_project_id']:'${projectId}' AND metadata['shipsite_tier_id']:'${tier}' AND metadata['shipsite_billing']:'${billing}'`;
  const res = await fetch(`https://api.stripe.com/v1/prices/search?query=${encodeURIComponent(query)}&limit=1`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const id = res.ok ? (await res.json()).data?.[0]?.id ?? null : null;
  if (id) priceCache.set(key, id);
  return id;
}

const customerCache = new Map(); // userId -> stripe customer id (per isolate)

async function stripeCustomerFor(env, secret, user) {
  const cached = customerCache.get(user.id);
  if (cached) return cached;
  const found = await fetch(`https://api.stripe.com/v1/customers?email=${encodeURIComponent(user.email)}&limit=1`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (found.ok) {
    const existing = (await found.json()).data?.[0];
    if (existing) { customerCache.set(user.id, existing.id); return existing.id; }
  }
  const created = await stripeApi(secret, "customers", { email: user.email });
  if (!created.ok) return null;
  customerCache.set(user.id, created.body.id);
  return created.body.id;
}

export const payRoutes = {
  async checkout(request, env, url, path, method, jsonFn) {
    if (method !== "GET") return jsonFn({ error: "method_not_allowed" }, 405);
    const tier = url.searchParams.get("tier") ?? "";
    const billing = url.searchParams.get("billing") === "annual" ? "annual" : "monthly";
    if (tier !== "pro" && tier !== "studio") return jsonFn({ error: "unknown_tier" }, 400);
    const secret = stripeSecretFor(env);
    if (!secret) return jsonFn({ error: "stripe_not_connected" }, 503);
    // Signed-out visitors go through sign-in first.
    const user = await currentUser(request, env);
    if (!user) {
      return Response.redirect(`${originFor(env, request.url)}/api/auth/google/start`, 302);
    }
    const origin = originFor(env, request.url);
    const customerId = await stripeCustomerFor(env, secret, user);
    const priceId = await catalogPriceId(secret, env.SHIPSITE_PROJECT_ID ?? "" ?? "", tier, billing);
    if (!priceId) return jsonFn({ error: "price_not_configured" }, 503);
    const params = {
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing/`,
      client_reference_id: `${user.id}:${tier}:${billing}`,
      "subscription_data[metadata][tier]": tier,
      "subscription_data[metadata][billing]": billing,
    };
    if (customerId) params.customer = customerId;
    if (tier === "pro" && billing === "monthly") {
      const promo = await introPromotionIfNeeded(secret, env.SHIPSITE_PROJECT_ID);
      if (promo) params.discounts = JSON.stringify([{ promotion_code: promo }]);
    }
    const created = await stripeApi(secret, "checkout/sessions", params);
    if (!created.ok) return jsonFn({ error: "checkout_failed", detail: created.body?.error?.message ?? "" }, 502);
    return Response.redirect(created.body.url, 302);
  },

  async ["return"](request, env, url) {
    const secret = stripeSecretFor(env);
    const sessionId = url.searchParams.get("session_id") ?? "";
    if (secret && sessionId) {
      const got = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${secret}` },
      });
      if (got.ok) {
        const s = await got.json();
        const [userId, tier, billing] = (s.client_reference_id ?? "::").split(":");
        if (userId && tier) {
          await env.DB.prepare(
            `INSERT INTO plans_orders (id, provider, user_id, customer_email, stripe_customer, tier, billing, status, amount_usd, updated_at)
             VALUES (?, 'stripe', ?, ?, ?, ?, ?, 'active', ?, datetime('now'))
             ON CONFLICT(id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
          ).bind(s.subscription ?? s.id, userId, s.customer_details?.email ?? "", s.customer ?? "", tier, billing, (s.amount_total ?? 0) / 100).run();
        }
      }
    }
    return Response.redirect(`${originFor(env, request.url)}/account/`, 302);
  },

  async webhook(request, env) {
    const secret = stripeSecretFor(env);
    const signingSecret = env.PAYMENT_WEBHOOK_SECRET ?? "";
    const raw = await request.text();
    if (signingSecret) {
      const sigHeader = request.headers.get("Stripe-Signature") ?? "";
      const parts = Object.fromEntries(sigHeader.split(",").map((p) => p.split("=")));
      const timestamp = parts.t ?? "";
      const given = parts.v1 ?? "";
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(signingSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${raw}`));
      const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
      if (!given || expected !== given) return json({ error: "bad_signature" }, 400);
    }
    let event;
    try { event = JSON.parse(raw); } catch { return json({ error: "bad_payload" }, 400); }
    const type = event?.type ?? "";
    if (type === "checkout.session.completed" || type === "customer.subscription.created" || type === "customer.subscription.updated" || type === "invoice.paid") {
      const obj = event.data?.object ?? {};
      const ref = obj.client_reference_id ?? obj.subscription_details?.metadata ? (obj.client_reference_id ?? "") : "";
      const [userId, tier, billing] = String(ref || `${obj.metadata?.user_id ?? ""}:${obj.metadata?.tier ?? ""}:${obj.metadata?.billing ?? ""}`).split(":");
      if (userId && tier) {
        await env.DB.prepare(
          `INSERT INTO plans_orders (id, provider, user_id, customer_email, stripe_customer, tier, billing, status, amount_usd, updated_at)
           VALUES (?, 'stripe', ?, ?, ?, ?, ?, 'active', ?, datetime('now'))
           ON CONFLICT(id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
        ).bind(obj.subscription ?? obj.id ?? crypto.randomUUID(), userId, obj.customer_details?.email ?? obj.customer_email ?? "", obj.customer ?? "", tier, billing ?? "monthly", ((obj.amount_total ?? obj.amount_paid ?? 0)) / 100).run();
      }
    }
    if (type === "customer.subscription.deleted" || type === "invoice.payment_failed") {
      const obj = event.data?.object ?? {};
      const id = obj.subscription ?? obj.id;
      if (id) await env.DB.prepare(`UPDATE plans_orders SET status = 'canceled', updated_at = datetime('now') WHERE id = ?`).bind(id).run();
    }
    return json({ received: true });
  },

  async plan(request, env, url, method, jsonFn) {
    // Every caller's tier limits, free included. Not metered; reads only.
    const user = await currentUser(request, env);
    const tier = user ? await tierForUser(env, user.id) : (url.searchParams.get("tier") ?? "free");
    const t = allowancesFor(tier);
    return jsonFn({
      tier: allowancesFor(tier) === t ? tier : "free",
      allowances: {
        cloud_analyses_month: t.cloud_analyses_month,
        exports_month: t.exports_month,
        library_songs: t.library_songs,
      },
    });
  },

  async portal(request, env) {
    const secret = stripeSecretFor(env);
    if (!secret) return json({ error: "stripe_not_connected" }, 503);
    const user = await currentUser(request, env);
    if (!user) return json({ error: "signed_out" }, 401);
    const customerId = await stripeCustomerFor(env, secret, user);
    if (!customerId) return json({ error: "stripe_not_connected" }, 503);
    const created = await stripeApi(secret, "billing_portal/sessions", {
      customer: customerId,
      return_url: `${originFor(env, request.url)}/account/`,
    });
    if (!created.ok) return json({ error: "portal_failed" }, 502);
    return Response.redirect(created.body.url, 302);
  },

  async status(env, jsonFn) {
    const secret = stripeSecretFor(env);
    const base = { keysBound: Boolean(secret), mode: secret ? stripeMode(secret) : "none" };
    const project = env.SHIPSITE_PROJECT_ID ?? "";
    base.project = project;
    base.products = [];
    if (secret && project) {
      try {
        const found = await Promise.all(
          [["pro", "monthly"], ["pro", "annual"], ["studio", "monthly"], ["studio", "annual"]].map(async ([tier, billing]) => {
            const q = new URLSearchParams({ query: `metadata['shipsite_project_id']:'${project}' AND metadata['shipsite_tier_id']:'${tier}' AND metadata['shipsite_billing']:'${billing}' AND active:'true'`, limit: "1" });
            const res = await fetch(`https://api.stripe.com/v1/prices/search?${q}`, { headers: { Authorization: `Bearer ${secret}` } });
            const body = await res.json();
            return body.data && body.data[0] ? body.data[0].id : null;
          })
        );
        base.products = found.filter(Boolean);
      } catch { /* status stays honest: no products found */ }
    }
    return jsonFn(base);
  },
};
