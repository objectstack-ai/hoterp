import { more } from '@/lib/home/styles';
import { site } from '@/lib/site';
import { notice, stages } from '@/.collected/home.json';

export const en = {
  url: '/',
  docs: '/docs',
  other: { url: '/zh-Hans', lang: 'zh-Hans', name: '中文' },
  nav: { docs: 'Documentation', roadmap: 'Roadmap' },
  images: '',

  title: <>Know what is on the shelf. Never hand out what is not there.</>,
  intro: `HotERP is an open-source ERP for small manufacturers and traders, built in stages. ${notice ? 'Stock comes first.' : 'Stock works today.'} You host it yourself.`,
  notice,
  run: 'Run it on your computer',
  manual: 'Read the manual',
  languages: '',
  onHand: 'The On Hand list of a furniture maker: each item with its code, warehouse, quantity and unit, and the batch and expiry date where the item has them.',
  phoneOnHand: 'On Hand on a phone: one card for each item and warehouse, with its quantity.',

  assistant: {
    title: 'Ask it through the AI assistant you already use',
    // Asked of the demo company on 2026-12-24.
    asked: [
      ['“How many oak chairs do we have, and where?”', '21 pieces: 6 in the Main Warehouse and 15 in the Shop.'],
      ['“Move 4 of them from the Main Warehouse to the Shop.”', 'It prepares the transfer SM-000066 as a draft.'],
      ['“Post it for me.”', 'HotERP refuses. You look at the draft and press Post.'],
    ],
    connect: 'Connect yours',
    image: 'The transfer that the assistant prepared, as a draft: 4 oak chairs from the Main Warehouse to the Shop, with the button Post.',
    limits: (
      <>
        The assistant signs in as you, sees what you may see, and prepares drafts. <strong className="text-fd-foreground">It cannot post them.</strong>{' '}
        HotERP has no chat of its own: you bring the assistant, and no AI key goes into HotERP.
      </>
    ),
  },

  refusal: {
    title: 'It says no before the goods leave',
    image: 'A draft issue of the Shop. Posting it is refused with the message: Not enough CHR-OAK in STORE, 20 asked, 15 on hand.',
    text: (
      <>
        A clerk wants to hand out 20 oak chairs, and the shop has 15. Nothing is posted, and HotERP says why:{' '}
        <strong className="text-hot">“Not enough CHR-OAK in STORE: 20 asked, 15 on hand.”</strong>
      </>
    ),
    rush: '40 people: 16 got their 3 desks, 24 were refused.',
    rushText: (
      <>
        50 desks, and 40 people who each take 3 at the same moment. <strong className="text-fd-foreground">16 get them</strong>,{' '}
        <strong className="text-hot">24 are told there are not enough</strong>, and 2 desks are left. Every change to HotERP runs this test.
      </>
    ),
  },

  stock: {
    title: notice ? 'What the first release does' : 'What it does today',
    parts: [
      ['Receive, issue, transfer', 'By hand, by barcode or from a spreadsheet, in any unit you buy or sell in: a box of 200 screws or a drum of oil.', '/docs/stock/movements'],
      ['Batches and expiry dates', 'One button picks what expires first. Expired goods cannot be sold.', '/docs/stock/batches'],
      ['Counting', 'On screen or on paper, while others go on working.', '/docs/stock/counting'],
      ['Reorder levels', 'An hourly check tells the keeper of a warehouse what runs low and how much to order.', '/docs/stock/low'],
      ['Any past date', 'What was on hand on the last day of a month, and every row that explains it.', '/docs/stock/enquiries'],
      ['Who may do what', 'Clerks, managers and whoever keeps the master data. Only those you choose see costs.', '/docs/setup/roles'],
    ],
  },

  ledger: {
    title: 'Every quantity can be explained',
    text: (
      <>
        <p>An item shows each receipt, issue and transfer behind its number, with the document.</p>
        <p>What is posted stays. A mistake is corrected by a reversal that names the original, so nobody can quietly change last month.</p>
        <p>
          The answers came before the code: <a className={more} href={`${site.github}/blob/main/docs/stages/01/examples.md`}>worked examples</a>{' '}
          were calculated twice, independently, and the tests hold HotERP to them.
        </p>
      </>
    ),
    image: 'The ledger of the item Oak Chair: each sale, transfer and receipt with its document, date, signed quantity and warehouse.',
  },

  leaving: {
    title: 'How you leave your spreadsheet',
    steps: [
      ['Tidy up the spreadsheet', 'One short code for each item.'],
      ['Import your lists', 'Items, units, warehouses, customers, suppliers and batches.'],
      ['Count, and enter what you counted', 'It becomes your opening stock.'],
      ['Stop changing the spreadsheet', 'From here on you enter what comes in and goes out. HotERP works out the rest.'],
    ],
    all: 'The whole way, step by step',
    image: 'A draft transfer from the Main Warehouse to the Shop on a phone, with the buttons Post and Fill in Batches.',
    caption: 'A transfer, posted beside the shelf',
  },

  roadmap: {
    title: 'What comes next',
    stages,
    leftOut: 'General ledger, tax and payroll are left out on purpose. They stay in the software you already use for them.',
    full: 'The full roadmap',
  },

  yours: {
    title: 'Yours to run, and yours to change',
    parts: [
      ['On your own server', 'On PostgreSQL. Your data stays with you, and Apache-2.0 lets you use and change all of it.', 'Try it on your computer', '/docs/try'],
      ['Readable definitions', 'Add a field to a file, and it is in the database, the API and on the screen. You can do that, or your AI coding agent.', 'Change it', '/docs/change'],
      [
        'Or let an AI agent change it',
        '“We want to see on every item on which shelf it lies.” From that sentence an AI agent added the field to a running HotERP, and it was still there after the next update.',
        'How to change it',
        '/docs/change',
      ],
    ],
  },

  footer: { licence: 'HotERP, Apache-2.0', tell: 'Tell us how your company works', platform: 'Built on ObjectStack' },
};

/** A text that one language has and another lacks fails the types. */
export type HomeText = typeof en;
