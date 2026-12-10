"use client";

// The site's shared chrome: the header row and the footer, both composed from
// the layout kit's Header and Footer, styled by the site's recipe sheet. Every
// page renders <SiteHeader /> above its content and <SiteFooter /> below it.
// The site launches free first, so the header carries no account area.

import { usePathname } from "next/navigation";
import { Footer, Header } from "@/components/Layout";
import { siteConfig, type Route, type SiteConfig } from "@/lib/site-config";

export type SiteHeaderProps = {
  /** The site's config; defaults to the site's own. */
  config?: SiteConfig;
  /** The current page's path, when the page knows it; otherwise usePathname decides aria-current. */
  currentPath?: string;
  /** Kept for pages that already pass their route. */
  route?: string | Route;
};

function norm(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

function Brand({ config }: { config: SiteConfig }) {
  return (
    <a href="/" className="ss-brand" aria-label={config.brandName}>
      {config.brandLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={config.brandLogo} alt="" className="brand-logo" width={28} height={28} />
      ) : null}
      <span className="ss-brand-name">{config.brandName}</span>
    </a>
  );
}

export function SiteHeader({ config = siteConfig, currentPath, route }: SiteHeaderProps) {
  const pathname = usePathname();
  const here = currentPath ?? (typeof route === "string" ? route : route?.path) ?? pathname ?? "/";
  const links = config.nav.map((link) => (
    <a
      key={link.href}
      href={link.href}
      aria-current={norm(link.href) === norm(here) ? "page" : undefined}
    >
      {link.label}
    </a>
  ));
  return <Header brand={<Brand config={config} />} links={links} menuLabel="Menu" />;
}

export type SiteFooterProps = {
  config?: SiteConfig;
};

export function SiteFooter({ config = siteConfig }: SiteFooterProps) {
  return (
    <Footer smallprint={<p>{config.footerNote}</p>}>
      {config.footerGroups?.map((group) => (
        <nav key={group.title} aria-label={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </Footer>
  );
}
