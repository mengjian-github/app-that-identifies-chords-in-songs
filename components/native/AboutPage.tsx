import { Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import aboutContent from "@/content/about.json";
import type { PageContent } from "@/lib/content";

const content = aboutContent as unknown as PageContent;

export default function AboutPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Section id="intro" title={null as unknown as string}>
          <div className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </div>
        </Section>
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <Paragraphs text={section.body} /> : null}
            {section.items?.length ? (
              <Points items={section.items.map((item) => ({ title: item.title, text: <Rich text={item.body} /> }))} />
            ) : null}
          </Section>
        ))}
        <Closing
          title="Try it on a song you know"
          action={<a className="ss-button" href="/song-chord-finder/">Find the chords in your song</a>}
        />
      </main>
      <SiteFooter />
    </>
  );
}
