"use client";
// The pricing page's trust line, beside the plans: this week's real usage
// numbers straight from the site's own event record (GET /api/_site/stats —
// never invented, shown even when they are 0) and the refund-and-cancel terms
// the refund policy already promises, with a link to it.
import { useEffect, useState } from "react";

type Stats = { days: number; visits: number; results: number; downloads: number };

export function TrustProof() {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    fetch("/api/_site/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Stats | null) => { if (d) setStats(d); })
      .catch(() => {});
  }, []);

  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  return (
    <aside className="ss-trust" data-shipsite-trust>
      <p className="ss-trust-proof">
        {stats ? (
          <>
            Real numbers, last {stats.days} days: <strong>{stats.visits}</strong>{" "}
            {plural(stats.visits, "visit", "visits")} ·{" "}
            <strong>{stats.results}</strong>{" "}
            {plural(stats.results, "chord chart completed", "chord charts completed")} ·{" "}
            <strong>{stats.downloads}</strong>{" "}
            {plural(stats.downloads, "chart downloaded", "charts downloaded")}.
          </>
        ) : (
          <>Real usage numbers load with the page from the site's own event record.</>
        )}
      </p>
      <p className="ss-trust-terms">
        Plans are cancelled anytime: cancelling takes effect at the end of the current billing
        period, with no further charge, and your cloud analyses keep working until that day. If a
        charge was made in error or a paid plan failed to deliver what it sells, we refund it —{" "}
        <a href="/refund/">read the full refund and cancellation terms</a>.
      </p>
    </aside>
  );
}
