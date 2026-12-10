import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import refundContent from "@/content/refund.json";
import type { PageContent } from "@/lib/content";

const content = refundContent as unknown as PageContent;

export default function RefundPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <article className="ss-legal">
          <header className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </header>
          {content.sections.map((section) => (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body ? <Paragraphs text={section.body} /> : null}
              {section.items?.length ? (
                <ol className="ss-points">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong> {item.body}
                    </li>
                  ))}
                </ol>
              ) : null}
            </Section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
