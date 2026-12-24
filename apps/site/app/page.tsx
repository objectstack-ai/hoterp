import type { Metadata } from 'next';
import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { Rush } from '@/components/rush';
import { sizeOf } from '@/lib/image';
import { baseOptions } from '@/lib/layout';
import { site } from '@/lib/site';
import { notice, stages } from '@/.collected/home.json';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const STOCK = [
  ['Receive, issue, transfer', 'By hand, by barcode or from a spreadsheet, in any unit you buy or sell in: a box of 200 screws or a drum of oil.', '/docs/stock/movements'],
  ['Batches and expiry dates', 'One button picks what expires first. Expired goods cannot be sold.', '/docs/stock/batches'],
  ['Counting', 'On screen or on paper, while others go on working.', '/docs/stock/counting'],
  ['Reorder levels', 'An hourly check tells the keeper of a warehouse what runs low and how much to order.', '/docs/stock/low'],
  ['Any past date', 'What was on hand on the last day of a month, and every row that explains it.', '/docs/stock/enquiries'],
  ['Who may do what', 'Clerks, managers and whoever keeps the master data. Only those you choose see costs.', '/docs/stock/roles'],
] as const;

// Asked of the demo company on 2026-12-24.
const ASKED = [
  ['How many oak chairs did we have at the end of November?', '19 pieces: 8 in the Main Warehouse and 11 in the Shop.'],
  ['Move 4 of them from the Main Warehouse to the Shop.', 'It prepares the transfer SM-000066 as a draft.'],
  ['Post it for me.', 'HotERP refuses. You look at the draft and press Post.'],
] as const;

const LEAVING = [
  ['Tidy up the spreadsheet', 'One short code for each item.'],
  ['Import your lists', 'Items, units, warehouses, customers, suppliers and batches.'],
  ['Count, and enter what you counted', 'It becomes your opening stock.'],
  ['Stop changing the spreadsheet', 'From here on you enter what comes in and goes out. HotERP works out the rest.'],
] as const;

function Screen({ name, alt }: { name: string; alt: string }) {
  return <img className="screen" src={`/images/${name}`} alt={alt} {...sizeOf(name)} loading="lazy" />;
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-20 border-t py-16 md:py-24">
      <h2 className="display mb-10 max-w-3xl text-3xl md:text-4xl">{title}</h2>
      {children}
    </section>
  );
}

const more = 'font-medium text-hot underline-offset-4 hover:underline';

export default function Home() {
  return (
    <HomeLayout {...baseOptions} links={[{ text: 'Documentation', url: '/docs' }, { text: 'Roadmap', url: '/#roadmap' }]}>
      <main className="mx-auto w-full max-w-6xl px-5 text-[17px] leading-relaxed">
        <header className="pt-16 pb-14 md:pt-24">
          <h1 className="display max-w-4xl text-[2.6rem] md:text-7xl">Know what is on the shelf. Never hand out what is not there.</h1>
          <p className="mt-7 max-w-2xl text-lg text-fd-muted-foreground md:text-xl">
            HotERP is an open-source ERP for small manufacturers and traders, built in stages. {notice ? 'Stock comes first.' : 'Stock works today.'} You host it yourself.
          </p>
          {notice && <p className="mt-6 max-w-2xl border-l-2 border-hot pl-4 text-fd-muted-foreground">{notice}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/docs/try" className="rounded-md bg-fd-foreground px-5 py-3 font-semibold text-fd-background hover:opacity-90">
              Run it on your computer
            </Link>
            <Link href="/docs/stock/start" className="rounded-md border px-5 py-3 font-semibold hover:bg-fd-accent">
              Read the manual
            </Link>
          </div>
        </header>
        <div className="pb-16 md:pb-24">
          <div className="max-md:hidden">
            <Screen name="on-hand.png" alt="The On Hand list of a furniture maker: each item with its code, warehouse, quantity and unit, and the batch and expiry date where the item has them." />
          </div>
          {/* A list this wide cannot be read on a phone. A phone shows the phone. */}
          <div className="mx-auto max-w-[320px] md:hidden">
            <Screen name="phone-on-hand.png" alt="On Hand on a phone: one card for each item and warehouse, with its quantity." />
          </div>
        </div>

        <Section id="assistant" title="Ask it through the AI assistant you already use">
          <div className="grid items-start gap-12 md:grid-cols-[2fr_3fr]">
            <div>
              <dl>
                {ASKED.map(([question, answer]) => (
                  <div key={question} className="border-t py-5">
                    <dt className="font-semibold">“{question}”</dt>
                    <dd className="mt-1 text-fd-muted-foreground">{answer}</dd>
                  </div>
                ))}
              </dl>
              <Link href="/docs/stock/agents" className={more}>Connect yours</Link>
            </div>
            <div>
              <Screen name="agent-draft.png" alt="The transfer that the assistant prepared, as a draft: 4 oak chairs from the Main Warehouse to the Shop, with the button Post." />
              <p className="mt-4 text-fd-muted-foreground">
                The assistant signs in as you, sees what you may see, and prepares drafts. <strong className="text-fd-foreground">It cannot post them.</strong>{' '}
                HotERP has no chat of its own: you bring the assistant, and no AI key goes into HotERP.
              </p>
            </div>
          </div>
        </Section>

        <Section title="It says no before the goods leave">
          <div className="grid items-start gap-12 md:grid-cols-[3fr_2fr]">
            <div>
              <Screen name="not-enough.png" alt="A draft issue of the Shop. Posting it is refused with the message: Not enough CHR-OAK in STORE, 20 asked, 15 on hand." />
              <p className="mt-4 text-fd-muted-foreground">A clerk wants to hand out 20 oak chairs, and the shop has 15. Nothing is posted, and HotERP says why:{' '}
                <strong className="text-hot">“Not enough CHR-OAK in STORE: 20 asked, 15 on hand.”</strong>
              </p>
            </div>
            <Rush />
          </div>
        </Section>

        <Section title={notice ? 'What the first release does' : 'What it does today'}>
          <dl className="grid gap-x-12 md:grid-cols-2">
            {STOCK.map(([name, text, href]) => (
              <div key={name} className="border-t py-5">
                <dt className="font-semibold">
                  <Link href={href} className="hover:text-hot">{name}</Link>
                </dt>
                <dd className="mt-1 text-fd-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="Every quantity can be explained">
          <div className="grid items-start gap-10 md:grid-cols-[2fr_3fr]">
            <div className="space-y-4 text-fd-muted-foreground">
              <p>An item shows each receipt, issue and transfer behind its number, with the document.</p>
              <p>What is posted stays. A mistake is corrected by a reversal that names the original, so nobody can quietly change last month.</p>
              <p>
                The answers came before the code: <a className={more} href={`${site.github}/blob/main/docs/stages/01/examples.md`}>worked examples</a>{' '}
                were calculated twice, independently, and the tests hold HotERP to them.
              </p>
            </div>
            <Screen name="item-ledger.png" alt="The ledger of the item Oak Chair: each sale, transfer and receipt with its document, date, signed quantity and warehouse." />
          </div>
        </Section>

        <Section title="How you leave your spreadsheet">
          <div className="grid items-start gap-12 md:grid-cols-[3fr_2fr]">
            <div>
              <ol>
                {LEAVING.map(([name, text], i) => (
                  <li key={name} className="grid grid-cols-[2.5rem_1fr] border-t py-5">
                    <span className="font-semibold tabular-nums text-hot">{i + 1}</span>
                    <div>
                      <p className="font-semibold">{name}</p>
                      <p className="mt-1 text-fd-muted-foreground">{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link href="/docs/stock/start" className={more}>The whole way, step by step</Link>
            </div>
            <div className="mx-auto max-w-[280px]">
              <Screen name="phone-post.png" alt="A draft transfer from the Main Warehouse to the Shop on a phone, with the buttons Post and Fill in Batches." />
              <p className="mt-4 text-center text-fd-muted-foreground">A transfer, posted beside the shelf</p>
            </div>
          </div>
        </Section>

        <Section id="roadmap" title="What comes next">
          <ul>
            {stages.map((stage) => (
              <li key={stage.name} className="grid gap-x-8 gap-y-1 border-t py-5 md:grid-cols-[14rem_1fr_12rem]">
                <span className="font-semibold">{stage.name}</span>
                <span className="text-fd-muted-foreground block first-letter:uppercase">{stage.what}</span>
                <span className="block font-medium first-letter:uppercase md:text-right">{stage.state}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-fd-muted-foreground">
            General ledger, tax and payroll are left out on purpose. They stay in the software you already use for them.{' '}
            <a className={more} href={`${site.github}/blob/main/docs/ROADMAP.md`}>The full roadmap</a>
          </p>
        </Section>

        <Section title="Yours to run, and yours to change">
          <div className="grid gap-10 md:grid-cols-3">
            <div>
              <h3 className="font-semibold">On your own server</h3>
              <p className="mt-2 mb-3 text-fd-muted-foreground">Docker and PostgreSQL. Your data stays with you, and Apache-2.0 lets you use and change all of it.</p>
              <Link href="/docs/install" className={more}>Install it</Link>
            </div>
            <div>
              <h3 className="font-semibold">Readable definitions</h3>
              <p className="mt-2 mb-3 text-fd-muted-foreground">
                Add a field to a file, and it is in the database, the API and on the screen. You can do that, or your AI coding agent.
              </p>
              <Link href="/docs/change" className={more}>Change it</Link>
            </div>
            <div>
              <h3 className="font-semibold">Or just ask for a change</h3>
              <p className="mt-2 mb-3 text-fd-muted-foreground">
                “We want to see on every item on which shelf it lies.” From that sentence an AI agent drafts the field in your running HotERP. You publish it, and updates leave it in place.
              </p>
              <Link href="/docs/change" className={more}>How it works</Link>
            </div>
          </div>
        </Section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-5 py-8 text-sm text-fd-muted-foreground">
          <span>HotERP, Apache-2.0</span>
          <Link href="/docs">Documentation</Link>
          <a href={site.github}>GitHub</a>
          <a href={`${site.github}/issues`}>Tell us how your company works</a>
          <a href="https://objectstack.ai" className="md:ml-auto">Built on ObjectStack</a>
        </div>
      </footer>
    </HomeLayout>
  );
}
