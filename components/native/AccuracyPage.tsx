import { Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import accuracyContent from "@/content/accuracy.json";
import type { PageContent } from "@/lib/content";

const content = accuracyContent as unknown as PageContent;

export default function AccuracyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <article className="ss-legal">
          <header className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
            {content.ctas?.length ? (
              <p className="ss-cta-row">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "ss-button" : "ss-button ss-button-secondary"} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </p>
            ) : null}
          </header>
          {content.sections.map((section) => (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body ? <Paragraphs text={section.body} /> : null}
              {section.items?.length ? (
                <ol className="ss-points">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong> <Rich text={item.body} />
                    </li>
                  ))}
                </ol>
              ) : null}
            </Section>
          ))}
          {content.faq?.length ? (
            <Section id="faq" title="Accuracy questions">
              <div className="ss-faq">
                {content.faq.map((qa) => (
                  <details key={qa.question}>
                    <summary>{qa.question}</summary>
                    <p><Rich text={qa.answer} /></p>
                  </details>
                ))}
              </div>
            </Section>
          ) : null}
        </article>
        <Closing
          id="try-it"
          title="Hear the accuracy on your own song"
          line="Run a song through the detector and judge the chart against your ears — free, in the browser, nothing uploaded."
          action={<a className="ss-button" href="/song-chord-finder/">Detect the chords in your song</a>}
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
