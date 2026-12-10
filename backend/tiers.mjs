// Audio Tools — tier allowances, from the plan's pricing contract.
export const TIERS = {
  free:   { cloud_analyses_month: 0,   exports_month: 5,   library_songs: 0 },
  pro:    { cloud_analyses_month: 50,  exports_month: 20,  library_songs: 100 },
  studio: { cloud_analyses_month: 100, exports_month: 100, library_songs: 1000 },
};

export function allowancesFor(tier) {
  return TIERS[tier] ?? TIERS.free;
}

// Preview charges with the test key, production with the live one. The
// environment decides, never which key happens to be present.
export function stripeSecretFor(env) {
  return env.SHIPSITE_ENVIRONMENT === "preview"
    ? (env.PAYMENT_TEST_SECRET_KEY ?? "")
    : (env.PAYMENT_SECRET_KEY ?? "");
}

export function stripeMode(secret) {
  return /^sk_live_|^rk_live_/.test(secret) ? "live" : "test";
}

export function tierPriceUsd(tier, billing) {
  if (tier === "pro") return billing === "annual" ? 69.99 : 6.99;
  if (tier === "studio") return billing === "annual" ? 150 : 16.99;
  return 0;
}
