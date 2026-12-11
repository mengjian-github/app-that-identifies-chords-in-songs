import { HeroTool, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import ChordDetectorTool from "@/components/native/ChordDetectorTool";
import ChordStripFigure from "@/components/native/ChordStripFigure";
import { uiStringsFor } from "@/lib/ui-strings";
import { Rich, Paragraphs } from "@/components/native/prose";
import type { NativeRouteProps } from "@/components/native/registry";

export default function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader route={route} />
      <main id="main">
        <HeroTool title={content.h1} lead={<Rich text={content.heroText} />} id="chord-tool-top">
          <ChordDetectorTool t={t} id="chord-tool" />
        </HeroTool>

        {content.sections.map((section) =>
          section.id === "faq" ? (
            <section key={section.id} id={section.id} className="ss-section ss-faq">
              <h2>{section.title}</h2>
              {content.faq?.map((qa) => (
                <details key={qa.question} className="ss-qa">
                  <summary>{qa.question}</summary>
                  <p><Rich text={qa.answer} /></p>
                </details>
              ))}
            </section>
          ) : (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
            >
              {section.items?.length ? (
                section.id === "capabilities" ? (
                  <>
                    <ChordStripFigure />
                    <Points items={section.items.map((i) => ({ title: i.title, text: <Rich text={i.body} /> }))} />
                  </>
                ) : (
                  <Points items={section.items.map((i) => ({ title: i.title, text: <Rich text={i.body} /> }))} />
                )
              ) : (
                <Paragraphs text={section.body} />
              )}
            </Section>
          )
        )}

        <Closing
          title={content.title ?? "Find the chords in any song"}
          action={<a className="ss-button" href="#chord-tool">Detect chords in your song</a>}
        />
        {content.lastCheckedAt ? (
          <p className="ss-updated">
            Last updated: <time dateTime={content.lastCheckedAt}>{content.lastCheckedAt}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
