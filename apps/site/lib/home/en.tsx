import { stagesOf } from '@/lib/home/stages';
import { more } from '@/lib/home/styles';
import { site } from '@/lib/site';
import { notice, stages } from '@/.collected/home.json';

export const en = {
  url: '/',
  docs: '/docs',
  other: { url: '/zh-Hans', lang: 'zh-Hans', name: '中文' },
  nav: { docs: 'Documentation', roadmap: 'What it covers' },
  images: '',

  title: <>From the order to the payment, in one system.</>,
  intro: 'HotERP is an open-source ERP for small manufacturers and traders: buying, stock, production, quality, delivery and bills, all in one place, on your own server.',
  /** While the README has its notice. The banner on every page says that this is a preview version, so this line only adds what that means and leads to the state of each part. */
  notice: notice && { short: 'Until its final acceptance nobody promises that your data survives an update.', more: 'What is finished, and what is not', full: notice },
  run: 'Run it on your computer',
  manual: 'Read the manual',
  languages: '',
  film: {
    name: 'HotERP in 75 seconds: one order, from the start to the payment',
    play: 'Play the film',
    failed: 'The film could not be loaded. The same order is described step by step below.',
    poster: '/film/poster.jpg',
    captions: [
      { lang: 'en', name: 'English', shown: false },
      { lang: 'zh-Hans', name: '简体中文', shown: false },
    ],
    caption: 'One order for 12 oak desks, in 75 seconds. The voice is made by AI, the companies and their data are invented.',
  },

  // Walked through the demo company on 2026-12-27: SO-000029, WO-000024, PO-000026, DL-000019, SB-000013, CP-000013.
  story: {
    title: 'Follow one order: 12 oak desks',
    text: 'A furniture maker gets an order, and none of the desks is free in the warehouse. This is how it goes through HotERP.',
    steps: [
      ['Take the order', 'Sales enters it with the price from the price list and confirms it. HotERP shows that no desk can be reserved.'],
      ['Plan the work', 'One button makes a work order for the 12 desks. They need 48 steel legs, and 16 are there.'],
      ['Buy what is missing', 'Overnight HotERP works out what is missing: 32 legs, and by which day to order them. One button makes the purchase order.'],
      ['Make them', 'The workshop reports 12 good desks. The materials leave the stock, and the desks are reserved for this customer.'],
      ['Deliver', 'The clerk posts the delivery, and the order says: all delivered.'],
      ['Bill, and get paid', 'The bill comes from the order. The payment of 4,908.00 closes it.'],
    ],
    materials: 'The materials of the work order: 48 table legs are still needed and 16 are reserved. Everything else is reserved in full.',
    materialsCaption: 'What 12 desks need. Only the legs are short: 48 needed, 16 reserved.',
    paid: 'The payment CP-000013 of 4,908.00 USD, posted, with the bill SB-000013 on its line.',
    paidCaption: 'The payment names the bill it settles.',
    all: 'How the work runs, step by step',
  },

  assistant: {
    title: 'Your AI assistant prepares. You post.',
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

  ledger: {
    title: 'Every number shows where it came from',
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

  parts: {
    title: 'What it covers, and how far each part is',
    text: 'Begin with stock alone, and add the rest when you need it.',
    // The name and the state of each part come from the roadmap. The build stops when one is missing here.
    stages: stagesOf(stages, {
      Stock: ['Receipts, issues, transfers and counts, in any unit you buy or sell in. Batches with expiry dates, a notice when something runs low, and what was on hand on any past day.', '/stock/movements'],
      'Purchasing and sales': ['What is reserved for one customer, nobody else can take. Receive and deliver in as many parts as you need, take goods back, and print the papers.', '/sales/orders'],
      'Receivables and payables': ['Bill a part of an order or several deliveries at once. Match each payment with its bills, and what is not paid stays in sight.', '/money/billing'],
      Production: ['Bills of materials, work orders and reports from the workshop. Follow a batch of material to every customer who got some of it.', '/making/start'],
      'Planning and subcontracting': ['Every night: what to order, what to make, and by which day. Work that a supplier does for you is ordered like anything else.', '/planning/start'],
      'Quality and equipment': ['Goods that failed inspection stay where they are until somebody decides. Machines get their maintenance when it is due, and everybody can report a fault.', '/quality/start'],
    }),
    later: 'What goods cost, what a sale earns, closing a month and the export to accounting software come in the version after 0.3.0.',
    leftOut: 'General ledger, tax filing and payroll are left out on purpose. They stay in the software you already use for them.',
    full: 'The full roadmap',
  },

  yours: {
    title: 'Yours to run, and yours to change',
    parts: [
      ['On your own server', 'It keeps its data in your own PostgreSQL. The data stays with you, and Apache-2.0 lets you use and change all of it.', 'Try it on your computer', '/try'],
      [
        'Changed in a sentence',
        '“We want to see on every item on which shelf it lies.” From that sentence an AI agent added the field to a running HotERP, and it was still there after the next update. You can also add it yourself, in a file you can read.',
        'Change it',
        '/change',
      ],
    ],
  },

  footer: { licence: 'HotERP, Apache-2.0', tell: 'Tell us how your company works', platform: 'Built on ObjectStack' },
};

/** A text that one language has and another lacks fails the types. */
export type HomeText = typeof en;
