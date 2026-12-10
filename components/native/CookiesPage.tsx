import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import cookiesContent from "@/content/cookies.json";
import type { PageContent } from "@/lib/content";

const content = cookiesContent as unknown as PageContent;

export default function CookiesPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <article className="ss-legal">
          <header className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </header>
          {content.ctas?.length ? (
            <p className="ss-legal-ctas">
              {content.ctas.map((cta) => (
                <a key={cta.href} className="ss-button" href={cta.href}>{cta.label}</a>
              ))}
            </p>
          ) : null}
          {content.sections.map((section) => (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body ? <Paragraphs text={section.body} /> : null}
              {section.items?.length ? (
                <ul className="ss-points-list">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong> — <Rich text={item.body} />
                    </li>
                  ))}
                </ul>
              ) : null}
              {section.table ? (
                <div className="ss-table-wrap">
                  <table className="ss-table">
                    <thead>
                      <tr>
                        {section.table.columns.map((col) => (
                          <th key={col} scope="col">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
                        <tr key={row.cells[0]}>
                          {row.cells.map((cell, ci) => (
                            <td key={ci}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </Section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
