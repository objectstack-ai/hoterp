import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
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
  const { url, docs, other, assistant, refusal, stock, ledger, leaving, roadmap, yours, footer } = text;
  const Screen = ({ name, alt }: { name: string; alt: string }) => (
    <img className="screen" src={`/images/${text.images}${name}`} alt={alt} {...sizeOf(text.images + name)} loading="lazy" />
  );
  const otherLanguage = <Link href={other.url} hrefLang={other.lang} lang={other.lang}>{other.name}</Link>;
  return (
    <HomeLayout
      {...baseOptions}
      // The other language is a link, which a search engine can follow.
      i18n={false}
      // On a phone the links are in a closed menu, so the other language stands beside the name.
      nav={{ ...baseOptions.nav, url, children: <span className="ms-4 text-sm text-fd-muted-foreground sm:hidden">{otherLanguage}</span> }}
      links={[
        { text: text.nav.docs, url: docs },
        { text: text.nav.roadmap, url: `${url}#roadmap` },
        { text: <span lang={other.lang}>{other.name}</span>, url: other.url, on: 'nav' },
      ]}
    >
      <main className="mx-auto w-full max-w-6xl px-5 text-[17px] leading-relaxed">
        <header className="pt-16 pb-14 md:pt-24">
          <h1 className="display max-w-4xl text-[2.6rem] md:text-7xl">{text.title}</h1>
          <p className="mt-7 max-w-2xl text-lg text-fd-muted-foreground md:text-xl">{text.intro}</p>
          {text.notice && <p className="mt-6 max-w-2xl border-l-2 border-hot pl-4 text-fd-muted-foreground">{text.notice}</p>}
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
            <Screen name="on-hand.png" alt={text.onHand} />
          </div>
          {/* A list this wide cannot be read on a phone. A phone shows the phone. */}
          <div className="mx-auto max-w-[320px] md:hidden">
            <Screen name="phone-on-hand.png" alt={text.phoneOnHand} />
          </div>
        </div>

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

        <Section title={refusal.title}>
          <div className="grid items-start gap-12 md:grid-cols-[3fr_2fr]">
            <div>
              <Screen name="not-enough.png" alt={refusal.image} />
              <p className="mt-4 text-fd-muted-foreground">{refusal.text}</p>
            </div>
            <Rush label={refusal.rush}>{refusal.rushText}</Rush>
          </div>
        </Section>

        <Section title={stock.title}>
          <dl className="grid gap-x-12 md:grid-cols-2">
            {stock.parts.map(([name, what, href]) => (
              <div key={name} className="border-t py-5">
                <dt className="font-semibold">
                  <Link href={href} className="hover:text-hot">{name}</Link>
                </dt>
                <dd className="mt-1 text-fd-muted-foreground">{what}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title={ledger.title}>
          <div className="grid items-start gap-10 md:grid-cols-[2fr_3fr]">
            <div className="space-y-4 text-fd-muted-foreground">{ledger.text}</div>
            <Screen name="item-ledger.png" alt={ledger.image} />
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

        <Section id="roadmap" title={roadmap.title}>
          <ul>
            {roadmap.stages.map((stage) => (
              <li key={stage.name} className="grid gap-x-8 gap-y-1 border-t py-5 md:grid-cols-[14rem_1fr_12rem]">
                <span className="font-semibold">{stage.name}</span>
                <span className="text-fd-muted-foreground block first-letter:uppercase">{stage.what}</span>
                <span className="block font-medium first-letter:uppercase md:text-right">{stage.state}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-fd-muted-foreground">
            {roadmap.leftOut}{' '}
            <a className={more} href={`${site.github}/blob/main/docs/ROADMAP.md`}>{roadmap.full}</a>
          </p>
        </Section>

        <Section title={yours.title}>
          <div className="grid gap-10 md:grid-cols-3">
            {yours.parts.map(([name, what, how, href]) => (
              <div key={name}>
                <h3 className="font-semibold">{name}</h3>
                <p className="mt-2 mb-3 text-fd-muted-foreground">{what}</p>
                <Link href={href} className={more}>{how}</Link>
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
          {otherLanguage}
          <a href="https://objectstack.ai" className="md:ml-auto">{footer.platform}</a>
        </div>
      </footer>
    </HomeLayout>
  );
}
