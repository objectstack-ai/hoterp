import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { LanguageSelectText } from 'fumadocs-ui/layouts/shared/slots/language-select';
import { FullSearchTrigger } from 'fumadocs-ui/layouts/shared/slots/search-trigger';
import { LanguageOnWide, SearchAndLanguage } from '@/components/language';
import { Rush } from '@/components/rush';
import type { HomeText } from '@/lib/home/en';
import { more } from '@/lib/home/styles';
import { sizeOf } from '@/lib/image';
import { baseOptions } from '@/lib/layout';
import { site } from '@/lib/site';

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-20 border-t py-16 md:py-24">
      <h2 className="display mb-10 max-w-3xl text-3xl md:text-4xl">{title}</h2>
      {children}
    </section>
  );
}

/** The home page. Every language has this layout and its own texts and pictures: `lib/home`, `docs/images`. */
export function Home({ text }: { text: HomeText }) {
  const { url, docs, other, story, assistant, refusal, ledger, leaving, parts, yours, footer } = text;
  const Screen = ({ name, alt }: { name: string; alt: string }) => (
    <img className="screen" src={`/images/${text.images}${name}`} alt={alt} {...sizeOf(text.images + name)} loading="lazy" />
  );
  return (
    <HomeLayout
      {...baseOptions}
      slots={{ searchTrigger: { sm: SearchAndLanguage, full: FullSearchTrigger }, languageSelect: { root: LanguageOnWide, text: LanguageSelectText } }}
      nav={{ ...baseOptions.nav, url }}
      links={[
        { text: text.nav.docs, url: docs },
        { text: text.nav.roadmap, url: `${url}#roadmap` },
      ]}
    >
      <main className="mx-auto w-full max-w-6xl px-5 text-[17px] leading-relaxed">
        <header className="pt-16 pb-14 md:pt-24">
          <h1 className="display max-w-4xl text-[2.6rem] md:text-7xl">{text.title}</h1>
          <p className="mt-7 max-w-2xl text-lg text-fd-muted-foreground md:text-xl">{text.intro}</p>
          {text.notice && (
            <p className="mt-6 max-w-2xl border-l-2 border-hot pl-4 text-fd-muted-foreground">
              {text.notice.short} <a className={more} href="#roadmap">{text.notice.more}</a>
            </p>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={`${docs}/try`} className="rounded-md bg-fd-foreground px-5 py-3 font-semibold text-fd-background hover:opacity-90">
              {text.run}
            </Link>
            <Link href={`${docs}/setup/start`} className="rounded-md border px-5 py-3 font-semibold hover:bg-fd-accent">
              {text.manual}
            </Link>
          </div>
          {text.languages && <p className="mt-4 text-base text-fd-muted-foreground">{text.languages}</p>}
        </header>
        <div className="pb-16 md:pb-24">
          <div className="max-md:hidden">
            <Screen name="order-done.png" alt={text.hero} />
          </div>
          {/* A page this wide cannot be read on a phone. A phone shows the phone. */}
          <div className="mx-auto max-w-[320px] md:hidden">
            <Screen name="phone-order.png" alt={text.phoneHero} />
          </div>
        </div>

        <Section title={story.title}>
          <p className="-mt-4 mb-10 max-w-2xl text-fd-muted-foreground">{story.text}</p>
          <div className="grid items-start gap-12 md:grid-cols-2">
            <div>
              <ol>
                {story.steps.map(([name, what], i) => (
                  <li key={name} className="grid grid-cols-[2.5rem_1fr] border-t py-5">
                    <span className="font-semibold tabular-nums text-hot">{i + 1}</span>
                    <div>
                      <p className="font-semibold">{name}</p>
                      <p className="mt-1 text-fd-muted-foreground">{what}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link href={`${docs}/basics/work`} className={more}>{story.all}</Link>
            </div>
            <div className="space-y-10">
              <figure>
                <Screen name="order-materials.png" alt={story.materials} />
                <figcaption className="mt-4 text-fd-muted-foreground">{story.materialsCaption}</figcaption>
              </figure>
              <figure>
                <Screen name="order-paid.png" alt={story.paid} />
                <figcaption className="mt-4 text-fd-muted-foreground">{story.paidCaption}</figcaption>
              </figure>
            </div>
          </div>
        </Section>

        <Section title={refusal.title}>
          <div className="grid items-start gap-12 md:grid-cols-[3fr_2fr]">
            <div>
              <Screen name="not-enough.png" alt={refusal.image} />
              <p className="mt-4 text-fd-muted-foreground">{refusal.text}</p>
            </div>
            <Rush label={refusal.rush}>{refusal.rushText}</Rush>
          </div>
        </Section>

        <Section title={ledger.title}>
          <div className="grid items-start gap-10 md:grid-cols-[2fr_3fr]">
            <div className="space-y-4 text-fd-muted-foreground">{ledger.text}</div>
            <Screen name="item-ledger.png" alt={ledger.image} />
          </div>
        </Section>

        <Section id="assistant" title={assistant.title}>
          <div className="grid items-start gap-12 md:grid-cols-[2fr_3fr]">
            <div>
              <dl>
                {assistant.asked.map(([question, answer]) => (
                  <div key={question} className="border-t py-5">
                    <dt className="font-semibold">{question}</dt>
                    <dd className="mt-1 text-fd-muted-foreground">{answer}</dd>
                  </div>
                ))}
              </dl>
              <Link href={`${docs}/basics/agents`} className={more}>{assistant.connect}</Link>
            </div>
            <div>
              <Screen name="agent-draft.png" alt={assistant.image} />
              <p className="mt-4 text-fd-muted-foreground">{assistant.limits}</p>
            </div>
          </div>
        </Section>

        <Section title={leaving.title}>
          <div className="grid items-start gap-12 md:grid-cols-[3fr_2fr]">
            <div>
              <ol>
                {leaving.steps.map(([name, how], i) => (
                  <li key={name} className="grid grid-cols-[2.5rem_1fr] border-t py-5">
                    <span className="font-semibold tabular-nums text-hot">{i + 1}</span>
                    <div>
                      <p className="font-semibold">{name}</p>
                      <p className="mt-1 text-fd-muted-foreground">{how}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link href={`${docs}/setup/start`} className={more}>{leaving.all}</Link>
            </div>
            <div className="mx-auto max-w-[280px]">
              <Screen name="phone-post.png" alt={leaving.image} />
              <p className="mt-4 text-center text-fd-muted-foreground">{leaving.caption}</p>
            </div>
          </div>
        </Section>

        <Section id="roadmap" title={parts.title}>
          <p className="-mt-4 mb-10 max-w-2xl text-fd-muted-foreground">{parts.text}</p>
          <ul>
            {parts.stages.map(({ name, what, state, page }) => (
              <li key={name} className="grid gap-x-8 gap-y-1 border-t py-5 md:grid-cols-[14rem_1fr_9rem]">
                <Link href={docs + page} className="font-semibold hover:text-hot">{name}</Link>
                <span className="text-fd-muted-foreground">{what}</span>
                <span className="block font-medium first-letter:uppercase md:text-right">{state}</span>
              </li>
            ))}
          </ul>
          {text.notice && <p className="mt-6 max-w-3xl border-l-2 border-hot pl-4 text-fd-muted-foreground">{text.notice.full}</p>}
          <p className="mt-6 text-fd-muted-foreground">
            {parts.later} {parts.leftOut}{' '}
            <a className={more} href={`${site.github}/blob/main/docs/ROADMAP.md`}>{parts.full}</a>
          </p>
        </Section>

        <Section title={yours.title}>
          <div className="grid gap-10 md:grid-cols-2">
            {yours.parts.map(([name, what, how, href]) => (
              <div key={name}>
                <h3 className="font-semibold">{name}</h3>
                <p className="mt-2 mb-3 text-fd-muted-foreground">{what}</p>
                <Link href={docs + href} className={more}>{how}</Link>
              </div>
            ))}
          </div>
        </Section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-5 py-8 text-sm text-fd-muted-foreground">
          <span>{footer.licence}</span>
          <Link href={docs}>{text.nav.docs}</Link>
          <a href={site.github}>GitHub</a>
          <a href={`${site.github}/issues`}>{footer.tell}</a>
          {/* The button at the top is no link. A search engine follows this one. */}
          <Link href={other.url} hrefLang={other.lang} lang={other.lang}>{other.name}</Link>
          <a href="https://objectstack.ai" className="md:ml-auto">{footer.platform}</a>
        </div>
      </footer>
    </HomeLayout>
  );
}
