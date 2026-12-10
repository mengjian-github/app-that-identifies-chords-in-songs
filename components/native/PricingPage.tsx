import { Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import pricingContent from "@/content/pricing.json";
import type { PageContent } from "@/lib/content";

const content = pricingContent as unknown as PageContent;

type PriceRow = { big: string; unit: string; was?: string; terms?: string };

const PRICE_ROWS: Record<string, PriceRow> = {
  Free: { big: "$0", unit: "forever" },
  Pro: { big: "$2.99", unit: "first month", was: "$6.99", terms: "then $6.99/mo" },
  "Pro yearly": { big: "$5.83", unit: "/mo", was: "$6.99", terms: "billed $69.99 yearly · save 17%" },
  Studio: { big: "$16.99", unit: "/mo" },
  "Studio yearly": { big: "$12.50", unit: "/mo", was: "$16.99", terms: "billed $150 yearly · save 26%" },
};

function PriceLine({ row }: { row: PriceRow }) {
  return (
    <p className="ss-price">
      <strong>{row.big}</strong>
      <span className="ss-price-was" aria-hidden={row.was ? undefined : true}>{row.was ?? ""}</span>
      <small>{row.unit}</small>
      {row.terms ? <small className="ss-price-terms">{row.terms}</small> : null}
    </p>
  );
}

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Section id="plans" title={null as unknown as string}>
          <div className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </div>
        </Section>
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <Paragraphs text={section.body} /> : null}
            {section.items?.length ? (
              <div className="ss-cards ss-plan-cards">
                {section.items.map((item) => (
                  <article key={item.title} className="ss-card">
                    <h3>{item.title}</h3>
                    {PRICE_ROWS[item.title] ? <PriceLine row={PRICE_ROWS[item.title]} /> : null}
                    <Paragraphs text={item.body} />
                    {item.title === "Pro" ? (
                      <a className="ss-button" data-shipsite-checkout data-product="pro" href="/api/pay/checkout?tier=pro&billing=monthly">Start Pro — $2.99 first month</a>
                    ) : item.title === "Pro yearly" ? (
                      <a className="ss-button" data-shipsite-checkout data-product="pro" href="/api/pay/checkout?tier=pro&billing=annual">Start Pro yearly</a>
                    ) : item.title === "Studio" ? (
                      <a className="ss-button" data-shipsite-checkout data-product="studio" href="/api/pay/checkout?tier=studio&billing=monthly">Start Studio</a>
                    ) : item.title === "Studio yearly" ? (
                      <a className="ss-button" data-shipsite-checkout data-product="studio" href="/api/pay/checkout?tier=studio&billing=annual">Start Studio yearly</a>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}
            {section.table ? (
              <div className="ss-table-wrap">
                <table className="ss-table">
                  <caption>
                    {section.table.caption}
                    {section.table.lastCheckedAt ? (
                      <> — <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time></>
                    ) : null}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col"><span className="ss-sr-only">Feature</span></th>
                      {section.table.columns.map((col) => (
                        <th key={col} scope="col">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.table.rows.map((row) => (
                      <tr key={row.cells[0]}>
                        <th scope="row">{row.cells[0]}</th>
                        {row.cells.slice(1).map((cell, ci) => (
                          <td key={ci}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {section.id === "faq" && content.faq?.length ? (
              <div className="ss-faq">
                {content.faq.map((qa) => (
                  <details key={qa.question}>
                    <summary>{qa.question}</summary>
                    <p>{qa.answer}</p>
                  </details>
                ))}
              </div>
            ) : null}
          </Section>
        ))}
        <Closing
          title="Start with the free tool"
          action={<a className="ss-button" href="/song-chord-finder/">Find chords in a song — free</a>}
        />
      </main>
      <SiteFooter />
    </>
  );
}
