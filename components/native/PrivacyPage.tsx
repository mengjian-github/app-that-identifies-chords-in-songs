import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import privacyContent from "@/content/privacy.json";
import type { PageContent } from "@/lib/content";

const content = privacyContent as unknown as PageContent;

export default function PrivacyPage() {
  const intro = content.sections[0];
  const body = content.sections.slice(1);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <article className="ss-legal">
          <header className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </header>
          {intro ? (
            <Section id={intro.id} title={intro.title}>
              {intro.body ? <Paragraphs text={intro.body} /> : null}
            </Section>
          ) : null}
          {body.map((section) => (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body ? <Paragraphs text={section.body} /> : null}
            </Section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
