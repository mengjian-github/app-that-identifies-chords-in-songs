import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import termsContent from "@/content/terms.json";
import type { PageContent } from "@/lib/content";

const content = termsContent as unknown as PageContent;

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <article className="ss-legal">
          <header className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </header>
          {content.sections.map((section, i) => (
            <Section key={section.id} id={section.id} title={`${i + 1}. ${section.title}`}>
              {section.body ? <Paragraphs text={section.body} /> : null}
            </Section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
