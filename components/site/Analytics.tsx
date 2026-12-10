"use client";

// The site's analytics tags, from lib/site-config.json's analyticsTags
// (Shipsite keeps that object current from the owner's settings, so an id
// change needs no code change here). Rendered by app/layout.tsx on every
// page; it draws nothing and loads the vendors' scripts only on a production
// build (NEXT_PUBLIC_BUILD_ENV=production), never on a preview.

import { useEffect } from "react";
import siteConfig from "@/lib/site-config.json";
import measurementMode from "@/lib/shipsite-measure-mode";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

function loadScript(src: string, attrs?: Record<string, string>) {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs ?? {})) {
    script.setAttribute(name, value);
  }
  document.head.appendChild(script);
}

export function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    if (measurementMode === "none") return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags) return;

    if (tags.ga4) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag(...args: unknown[]) {
        w.dataLayer!.push(args);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      loadScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    if (tags.clarity) {
      const w = window as unknown as {
        clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
      };
      w.clarity =
        w.clarity ||
        function (...args: unknown[]) {
          (w.clarity!.q = w.clarity!.q || []).push(args);
        };
      loadScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    if (tags.gtm) {
      const w = window as unknown as { dataLayer?: Record<string, unknown>[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      loadScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    if (tags.cloudflare) {
      loadScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    if (tags.plausible?.src) {
      loadScript(tags.plausible.src, {
        "data-domain": tags.plausible.domain ?? "",
      });
    }
  }, []);

  return null;
}
