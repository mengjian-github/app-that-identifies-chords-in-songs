import { Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, Paragraphs } from "@/components/native/prose";
import ContactForm from "@/components/native/ContactForm";
import contactContent from "@/content/contact.json";
import type { PageContent } from "@/lib/content";

const content = contactContent as unknown as PageContent;

export default function ContactPage() {
  const whatToInclude = content.sections.find((s) => s.items?.length);
  const rest = content.sections.filter((s) => s !== whatToInclude);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Section id="contact-head" title={null as unknown as string}>
          <div className="ss-page-head">
            <h1>{content.h1}</h1>
            <p className="ss-lead"><Rich text={content.heroText} /></p>
          </div>
        </Section>
        <Section id="contact-form" title="Write to us">
          <div className="ss-contact-grid">
            <ContactForm statusEmpty="We answer every message within two working days." />
            <div className="ss-contact-aside" id="what-to-write">
              {whatToInclude ? (
                <>
                  <h3>{whatToInclude.title}</h3>
                  {whatToInclude.body ? <Paragraphs text={whatToInclude.body} /> : null}
                  <Points items={whatToInclude.items!.map((item) => ({ title: item.title, text: <Rich text={item.body} /> }))} />
                </>
              ) : null}
            </div>
          </div>
        </Section>
        {rest.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <Paragraphs text={section.body} /> : null}
            {section.items?.length ? (
              <Points items={section.items.map((item) => ({ title: item.title, text: <Rich text={item.body} /> }))} />
            ) : null}
          </Section>
        ))}
        <Closing
          title="Or go straight back to the tool"
          action={<a className="ss-button" href="/song-chord-finder/">Find the chords in your song</a>}
        />
      </main>
      <SiteFooter />
    </>
  );
}
