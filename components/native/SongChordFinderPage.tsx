import { HeroTool, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import ChordDetectorTool from "@/components/native/ChordDetectorTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";
import { Rich } from "@/components/native/prose";
import ChordStripFigure from "@/components/native/ChordStripFigure";
import finderContent from "@/content/song-chord-finder.json";
import type { PageContent } from "@/lib/content";

const content = finderContent as unknown as PageContent;



export default function SongChordFinderPage() {
  const t = uiStringsFor(siteConfig.language);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <HeroTool
          id="chord-tool-top"
          title={content.h1}
          lead={<Rich text={content.heroText} />}
        >
          <ChordDetectorTool t={t} id="chord-tool" />
        </HeroTool>
        {content.lastCheckedAt ? (
          <p className="ss-updated">
            Last updated: <time dateTime={content.lastCheckedAt}>{content.lastCheckedAt}</time>
          </p>
        ) : null}
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <p className="lead"><Rich text={section.body} /></p> : null}
            {section.id === "tool-support" && section.items?.length ? (
              <>
                <ChordStripFigure />
                <Points items={section.items.slice(0, 3).map((item) => ({ title: item.title, text: <Rich text={item.body} /> }))} />
                <ol className="ss-steps">
                  {section.items.slice(3).map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong>
                      <Rich text={item.body} />
                    </li>
                  ))}
                </ol>
              </>
            ) : section.items ? (
              <Points items={section.items.map((item) => ({ title: item.title, text: <Rich text={item.body} /> }))} />
            ) : null}
          </Section>
        ))}
        <Section id="related" title="Related reading">
          <p>
            Wondering how much to trust the chart? Read{" "}
            <a href="/accuracy/">how accurate AI chord detectors are</a> — how
            accuracy is measured, what affects it, and how to get the most
            accurate chords from any song.
          </p>
        </Section>
        <Section id="faq" title="Song chord finder questions">
          <div className="ss-faq">
            {content.faq?.map((qa) => (
              <details key={qa.question}>
                <summary>{qa.question}</summary>
                <p><Rich text={qa.answer} /></p>
              </details>
            ))}
          </div>
        </Section>
        <Closing
          title="Put the song on, read the chords"
          action={<a className="ss-button" href="#chord-tool">Find the chords in your song</a>}
        />
      </main>
      <SiteFooter />
    </>
  );
}
