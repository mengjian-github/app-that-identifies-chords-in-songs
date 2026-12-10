// The site's shared chrome: the header row and the footer, both composed from
// the layout kit's Header and Footer, styled by the site's recipe sheet. Every
// page renders <SiteHeader /> above its content and <SiteFooter /> below it.

import { Footer, Header } from "@/components/Layout";
import { AccountArea } from "@/components/AccountArea";
import { siteConfig } from "@/lib/site-config";
import type { Route } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";

const t = uiStringsFor(siteConfig.language);

function Brand() {
  return (
    <a href="/" className="ss-brand" aria-label={siteConfig.brandName}>
      {siteConfig.brandLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={siteConfig.brandLogo} alt="" width={28} height={28} />
      ) : null}
      <span className="ss-brand-name">{siteConfig.brandName}</span>
    </a>
  );
}

export function SiteHeader({ route }: { route?: Route | string }) {
  const links = siteConfig.nav.map((link) => (
    <a
      key={link.href}
      href={link.href}
      aria-current={link.href === route ? "page" : undefined}
    >
      {link.label}
    </a>
  ));
  return (
    <Header
      brand={<Brand />}
      links={links}
      menuLabel="Menu"
      actions={<AccountArea />}
    />
  );
}

export function SiteFooter() {
  return (
    <Footer smallprint={<p>{siteConfig.footerNote}</p>}>
      {siteConfig.footerGroups?.map((group) => (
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
