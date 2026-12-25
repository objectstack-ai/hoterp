import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { EVERYBODY as WITH_ORDERS, openWithEverybody, type Company, type Person } from './orders-people';

// "A price never reaches somebody who may not see it": every price field of docs/stages/02/design.md, asked for in every way the API has, by everybody.
// Numbers that stand nowhere else in the company, so that they are looked for in the whole answer.
const VALUES = {
  erp_sales_order: { total: 3376.41 },
  erp_sales_order_line: { price: 1357.91, discount: 12.53, amount: 2375.53 },
  erp_sales_price: { price: 2468.13 },
  erp_purchase_order: { total: 2897.35 },
  erp_purchase_order_line: { price: 864.21, discount: 7.53, amount: 2397.4 },
  erp_supplier_item: { price: 975.31 },
} as const;
type Priced = keyof typeof VALUES;
const PRICES = Object.entries(VALUES).flatMap(([object, fields]) => Object.entries(fields).map(([field, value]) => ({ object: object as Priced, field, value })));

/** Whether a text has this number, as it is or as a person reads it: 2397.4 or 2,397.40. A moment such as 14:50:17.531 has none. */
const has = (text: string, value: number) => new RegExp(`(?<![\\d.]|\\d:)${String(value).replace(/^(\d)(\d{3})/, '$1,?$2').replace('.', '\\.')}0*(?!\\d)`).test(text);

/** Since stage 4 Production reads the orders that it makes for, and Shop Floor and who fetches materials the work orders that name them. */
const EVERYBODY: Person[] = [...WITH_ORDERS, 'production', 'shopFloor', 'fetchesMaterials'];
const READS_ORDERS: Person[] = ['clerk', 'manager', 'sales', 'purchasing', 'production', 'administrator', 'installer'];
/** Who reads the records, who of them the prices on them, and who exports. The installer has every right to records, and no capability of ours: no price. */
const WHO: Record<Priced, { reads: Person[]; sees: Person[]; exports: Person[] }> = {
  erp_sales_order: { reads: READS_ORDERS, sees: ['sales', 'administrator'], exports: ['manager', 'sales', 'administrator', 'installer'] },
  erp_sales_order_line: { reads: READS_ORDERS, sees: ['sales', 'administrator'], exports: ['manager', 'sales', 'administrator', 'installer'] },
  erp_sales_price: { reads: ['masterData', 'sales', 'administrator', 'installer'], sees: ['masterData', 'sales', 'administrator'], exports: ['installer'] },
  erp_purchase_order: { reads: READS_ORDERS, sees: ['manager', 'purchasing', 'administrator'], exports: ['manager', 'purchasing', 'administrator', 'installer'] },
  erp_purchase_order_line: { reads: READS_ORDERS, sees: ['manager', 'purchasing', 'administrator'], exports: ['manager', 'purchasing', 'administrator', 'installer'] },
  erp_supplier_item: { reads: ['clerk', 'manager', 'masterData', 'purchasing', 'inspector', 'qualityManager', 'administrator', 'installer'], sees: ['manager', 'purchasing', 'administrator'], exports: ['manager', 'administrator', 'installer'] },
};
/** The numbers this person sees nowhere. */
const hiddenFrom = (person: Person) => PRICES.filter(({ object }) => !WHO[object].sees.includes(person));

describe('A price never reaches somebody who may not see it', () => {
  let room: Company;
  const ids = {} as Record<
    Priced | 'erp_delivery_line' | 'erp_purchase_receipt_line' | 'erp_purchase_request_line' | 'erp_work_order' | 'erp_suggestion' | 'erp_plan_message' | 'erp_plan_late_line', string
  >;
  beforeAll(async () => {
    room = await openWithEverybody();
    await room.desks(10);
    const [DESK, MILL] = [room.idOf('DESK'), room.idOf('MILL')];
    ids.erp_sales_price = (await room.create('masterData', 'erp_sales_price', { item: DESK, unit: 'H87', currency: 'USD', price: 2468.13 })).id;
    ids.erp_supplier_item = (await room.create('purchasing', 'erp_supplier_item', { item: DESK, supplier: MILL, unit: 'H87', currency: 'USD', price: 975.31 })).id;
    // 2 at 1357.91 less 12.53 % are 2375.53, and with 1 at 1000.88 it is 3376.41. 3 at 864.21 less 7.53 % are 2397.40, and with 499.95 it is 2897.35.
    const sold = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 2, price: 1357.91, discount: 12.53 }, { item: 'DESK', quantity: 1, price: 1000.88 }] });
    const bought = await room.confirmed('purchase', {
      with: 'MILL', lines: [{ item: 'DESK', quantity: 3, price: 864.21, discount: 7.53, sales_order_line: sold.lines[0] }, { item: 'DESK', quantity: 1, price: 499.95 }],
    });
    [ids.erp_sales_order, ids.erp_sales_order_line] = [sold.id, sold.lines[0]];
    [ids.erp_purchase_order, ids.erp_purchase_order_line] = [bought.id, bought.lines[0]];
    ids.erp_delivery_line = (await room.delivered({ with: 'SOUTH', lines: [{ for: sold.lines[0], quantity: 1 }] })).lines[0];
    ids.erp_purchase_request_line = (await room.create('sales', 'erp_purchase_request_line', {
      purchase_request: (await room.create('sales', 'erp_purchase_request', {})).id, item: DESK, quantity: 1, sales_order_line: sold.lines[0],
    })).id;
    ids.erp_work_order = (await room.create('production', 'erp_work_order', { product: DESK, quantity: 1, sales_order_line: sold.lines[0] })).id;
    // As a run and *Order* leave them behind.
    const planned = { item: DESK, warehouse: room.idOf('MAIN'), base_unit: 'H87', quantity: 1 };
    const seed = async (object: string, values: Record<string, unknown>) => String((await room.stack.seed(object, [{ ...planned, ...values }]))[0].id);
    ids.erp_suggestion = await seed('erp_suggestion', { kind: 'order', needed_on: '2030-01-02', start_on: '2030-01-01', purchase_order: bought.id });
    ids.erp_plan_message = await seed('erp_plan_message', { kind: 'too_early', document: 'One', day: '2030-01-01', purchase_order: bought.id, purchase_order_line: bought.lines[0] });
    ids.erp_plan_late_line = await seed('erp_plan_late_line', { document: 'Two', day: '2030-01-01', sales_order: sold.id, sales_order_line: sold.lines[0] });
    ids.erp_purchase_receipt_line = (await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 1 }] })).lines[0];
  });
  afterAll(() => room?.close());

  /** Hidden with the price, but not one: how much was delivered or received, such as "1 H87", which everybody who reads the line sees in *Delivered* too. */
  const NO_PRICE = ['delivered_at_price'];
  it('every price field is asked for here, and has the number that is looked for', async () => {
    for (const text of ['{"amount":2397.4}', '{"amount":"2397.40"}', 'Amount: $2,397.40', '2397.4,1', '2397.4']) expect(has(text, 2397.4), text).toBe(true);
    for (const text of ['12397.4', '2397.41', '"2026-12-24T14:50:12397.4Z"']) expect(has(text, 2397.4), text).toBe(false);
    // By their names alone, so that a new price fails here also when its author forgot to say who may see it.
    const priced = config.objects!.flatMap(({ name, fields }) =>
      Object.keys(fields).filter((field) => /price|discount|amount|total/.test(field) && !NO_PRICE.includes(field)).map((field) => `${name}.${field}`));
    expect(PRICES.map(({ object, field }) => `${object}.${field}`).sort()).toEqual(priced.sort());
    for (const { object, field, value } of PRICES) expect([object, field, Number((await room.rows(object, { id: ids[object] }))[0][field])]).toEqual([object, field, value]);
  });

  /** Reading a record, whose answer leaves out what is hidden: each way with the path and, where there is one, the body. */
  const readings = ({ object, field }: (typeof PRICES)[number]): [string, string, string, unknown?][] => [
    ['opens it', 'GET', `/data/${object}/${ids[object]}`],
    ['opens it for this field', 'GET', `/data/${object}/${ids[object]}?select=id,${field}`],
    ['lists', 'GET', `/data/${object}`],
    ['lists this field', 'GET', `/data/${object}?select=id,${field}`],
    ['queries this field', 'POST', `/data/${object}/query`, { fields: ['id', field] }],
  ];
  it.each(PRICES)('$object $field is read by who sees it, and left out for the others', async (price) => {
    const { reads, sees } = WHO[price.object];
    for (const person of EVERYBODY) {
      for (const [how, method, path, body] of readings(price)) {
        const { status, text } = await room.words(person, method, path, body);
        const said = `${person} ${how}`;
        expect([said, status]).toEqual([said, reads.includes(person) ? 200 : 403]);
        expect([said, has(text, price.value)]).toEqual([said, sees.includes(person)]);
        if (status !== 200 || sees.includes(person)) continue;
        const { record, records = [record] } = JSON.parse(text);
        for (const row of records) expect(row, said).not.toHaveProperty(price.field);
      }
    }
  });

  /** A number beside the price to compare it with. */
  const COMPARED: Partial<Record<Priced, string>> = { erp_sales_order: 'revision', erp_sales_order_line: 'quantity', erp_purchase_order: 'revision', erp_purchase_order_line: 'quantity' };
  /** Asking by a price, which would tell it to who tries often enough. */
  const questions = ({ object, field, value }: (typeof PRICES)[number]): [string, string, string, unknown?][] => {
    const query = (body: unknown): [string, string, unknown] => ['POST', `/data/${object}/query`, body];
    const above = { [field]: { $gt: value - 1 } };
    const inOneCurrency = field === 'total' ? { groupBy: ['currency'] } : {};
    return [
      ['filters', 'GET', `/data/${object}?filter=${encodeURIComponent(JSON.stringify(above))}`],
      ['filters by its value', 'GET', `/data/${object}?${field}=${value}`],
      ['sorts', 'GET', `/data/${object}?sort=${field}`],
      ['sorts the other way', 'GET', `/data/${object}?sort=-${field}`],
      ['queries with a filter', ...query({ where: above })],
      ['queries with a filter inside another', ...query({ where: { $or: [{ id: 'nothing' }, { $and: [{ $not: { [field]: { $lt: value - 1 } } }] }] } })],
      ['compares it with another field', ...query({ where: { [COMPARED[object] ?? field]: { $ne: { $field: field } } } })],
      ['queries in its order', ...query({ orderBy: [{ field, order: 'desc' }] })],
      ['groups', ...query({ groupBy: [field], aggregations: [{ function: 'count', field: 'id', alias: 'rows' }] })],
      // The amount of a line is in the currency of its order, so nobody can add up lines, not even who sees them.
      ...(field === 'amount' ? [] : [
        ['takes the highest', ...query({ ...inOneCurrency, aggregations: [{ function: 'max', field, alias: 'highest' }] })],
        ['adds them up', ...query({ ...inOneCurrency, aggregations: [{ function: field === 'discount' ? 'avg' : 'sum', field, alias: 'sum' }] })],
      ] as [string, string, string, unknown][]),
      ['counts those above', ...query({ aggregations: [{ function: 'count', field: 'id', alias: 'rows', filter: above }] })],
    ];
  };
  it.each(PRICES)('$object $field answers no question of who may not see it', async (price) => {
    const { sees } = WHO[price.object];
    const answered: Record<string, Person[]> = {};
    for (const person of EVERYBODY) {
      for (const [how, method, path, body] of questions(price)) {
        const { status, text } = await room.words(person, method, path, body);
        if (status === 200) (answered[how] ??= []).push(person);
        else expect([person, how, status, sees.includes(person) ? text : '']).toEqual([person, how, sees.includes(person) ? 200 : 403, '']);
      }
    }
    for (const [how, people] of Object.entries(answered)) expect([how, people]).toEqual([how, EVERYBODY.filter((person) => sees.includes(person))]);
  });

  /** What an answer about one record may bring along of another: by expanding the link, and by asking about the other through it. */
  const PLAN: Person[] = ['manager', 'purchasing', 'production', 'administrator', 'installer'];
  const LINKS: { from: string; link: string; to: Priced; reads?: Person[] }[] = [
    { from: 'erp_sales_order_line', link: 'sales_order', to: 'erp_sales_order' },
    { from: 'erp_purchase_order_line', link: 'purchase_order', to: 'erp_purchase_order' },
    { from: 'erp_purchase_order_line', link: 'sales_order_line', to: 'erp_sales_order_line' },
    { from: 'erp_purchase_request_line', link: 'sales_order_line', to: 'erp_sales_order_line' },
    { from: 'erp_work_order', link: 'sales_order_line', to: 'erp_sales_order_line' },
    { from: 'erp_delivery_line', link: 'order_line', to: 'erp_sales_order_line' },
    { from: 'erp_purchase_receipt_line', link: 'order_line', to: 'erp_purchase_order_line' },
    // The plan has readers of its own.
    { from: 'erp_suggestion', link: 'purchase_order', to: 'erp_purchase_order', reads: PLAN },
    { from: 'erp_plan_message', link: 'purchase_order', to: 'erp_purchase_order', reads: PLAN },
    { from: 'erp_plan_message', link: 'purchase_order_line', to: 'erp_purchase_order_line', reads: PLAN },
    { from: 'erp_plan_late_line', link: 'sales_order', to: 'erp_sales_order', reads: [...PLAN, 'sales'] },
    { from: 'erp_plan_late_line', link: 'sales_order_line', to: 'erp_sales_order_line', reads: [...PLAN, 'sales'] },
  ];
  /** Who reads the record with the link, where that is not who reads orders. */
  const FINDS: Record<string, Person[]> = {
    erp_purchase_request_line: ['sales', 'purchasing', 'production', 'administrator', 'installer'], // Sales' own, and everybody's for those who buy and make
    erp_work_order: [...READS_ORDERS, 'shopFloor', 'fetchesMaterials'],
  };
  it('names every link to a record with prices', () => {
    const links = config.objects!.flatMap(({ name, fields }) => Object.entries(fields).filter(([, { reference }]) => reference! in VALUES).map(([field, { reference }]) => `${name}.${field} ${reference}`));
    expect(LINKS.map(({ from, link, to }) => `${from}.${link} ${to}`).sort()).toEqual(links.sort());
  });
  it.each(LINKS)('nor through the link $link of $from', async ({ from, link, to, reads: readsIt }) => {
    const { sees } = WHO[to];
    const reads = readsIt ?? WHO[to].reads;
    for (const person of EVERYBODY) {
      const answers = [
        await room.words(person, 'GET', `/data/${from}?expand=${link}`),
        await room.words(person, 'GET', `/data/${from}/${ids[from as Priced]}?expand=${link}`),
        await room.words(person, 'POST', `/data/${from}/query`, { expand: { [link]: { object: to, fields: ['id', ...Object.keys(VALUES[to])] } } }),
      ];
      for (const [i, { status, text }] of answers.entries()) {
        // Everybody reads their own requests, and this one is Sales': the others do not find it.
        const refused = from !== 'erp_purchase_request_line' ? 403 : i === 1 ? 404 : 200;
        const finds = FINDS[from] ?? reads;
        expect([person, i, status]).toEqual([person, i, finds.includes(person) ? 200 : refused]);
        for (const { object, field, value } of hiddenFrom(person)) expect(has(text, value), `${person} ${i} ${object}.${field}`).toBe(false);
        if (sees.includes(person)) for (const value of Object.values(VALUES[to])) expect(has(text, value), `${person} ${i} ${value}`).toBe(true);
      }
      for (const [field, value] of Object.entries(VALUES[to])) {
        const { status } = await room.words(person, 'POST', `/data/${from}/query`, { where: { [link]: { [field]: { $gt: value - 1 } } } });
        expect([person, field, status]).toEqual([person, field, sees.includes(person) ? 200 : 403]);
      }
    }
  });

  it('nor in an export: who exports gets the columns they may see', async () => {
    for (const [object, { exports, sees }] of Object.entries(WHO)) {
      for (const person of EVERYBODY) {
        for (const fields of ['', `&fields=${Object.keys(VALUES[object as Priced])[0]}`]) {
          const { status, text } = await room.words(person, 'GET', `/data/${object}/export?format=csv${fields}`);
          if (!exports.includes(person)) expect([object, person, status]).toEqual([object, person, 403]);
          else if (sees.includes(person)) expect([object, person, status, has(text, Object.values(VALUES[object as Priced])[0])]).toEqual([object, person, 200, true]);
          for (const { value } of hiddenFrom(person)) expect(has(text, value), `${person} exports ${object}`).toBe(false);
        }
      }
    }
  });

  it('nor on a tile or in a report: a dataset is asked for by a price only by who sees it', async () => {
    const datasets = config.datasets!.filter(({ object }) => object in VALUES);
    expect(datasets.map(({ object }) => object).sort()).toEqual(['erp_purchase_order', 'erp_purchase_order_line', 'erp_sales_order', 'erp_sales_order_line']);
    for (const { name, object, measures } of datasets) {
      expect(JSON.stringify(datasets), 'no dataset has a price').not.toMatch(/price|discount|amount|total/);
      for (const [field, value] of Object.entries(VALUES[object as Priced])) {
        for (const person of EVERYBODY) {
          const selection = { dimensions: [], measures: [measures[0].name], runtimeFilter: { [field]: { $gt: value - 1 } } };
          const { status } = await room.words(person, 'POST', '/analytics/dataset/query', { datasetName: name, selection });
          expect([person, object, field, status]).toEqual([person, object, field, WHO[object as Priced].sees.includes(person) ? 200 : 403]);
        }
      }
    }
  });

  it('nor in what the platform keeps beside the records: the stream, the history, the bin, the search and the notices', async () => {
    const DESK = room.idOf('DESK');
    // A line that was deleted, with its price.
    const thrown = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1, price: 1357.91 }] });
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${thrown.lines[0]}`)).toMatchObject({ ok: true });
    const paths = ['sys_activity', 'sys_audit_log', 'recycle-bin', 'sys_inbox_message', 'sys_notification'].map((name) => `/data/${name}?limit=500`);
    for (const person of EVERYBODY) {
      for (const path of [...paths.map((path) => path.replace('recycle-bin?limit=500', 'recycle-bin')), '/search?q=DESK', '/search?q=SO-', `/data/erp_item/${DESK}`]) {
        const { status, text } = await room.words(person, 'GET', path);
        expect([200, 403, 404], `${person} ${path}: ${text.slice(0, 200)}`).toContain(status);
        for (const { object, field, value } of hiddenFrom(person)) expect(has(text, value), `${person} reads ${object}.${field} at ${path}`).toBe(false);
      }
    }
  }, 120_000); // a hundred questions one after the other: 18 seconds with nothing beside it, over 30 on a slow machine

  it('and nobody writes one who does not see it', async () => {
    const rows = async () => Object.fromEntries(await Promise.all((Object.keys(VALUES) as Priced[]).map(async (object) => [object, await room.rows(object)])));
    // Drafts, so that nothing but the missing right refuses.
    const sold = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 2, price: 5 }] });
    const bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2, price: 5 }] });
    const before = await rows();
    for (const [object, id, field] of [
      ['erp_sales_order_line', sold.lines[0], 'price'], ['erp_sales_order_line', sold.lines[0], 'discount'],
      ['erp_purchase_order_line', bought.lines[0], 'price'], ['erp_purchase_order_line', bought.lines[0], 'discount'],
      ['erp_sales_price', ids.erp_sales_price, 'price'], ['erp_supplier_item', ids.erp_supplier_item, 'price'],
    ] as [Priced, string, string][]) {
      for (const person of EVERYBODY.filter((person) => !WHO[object].sees.includes(person))) {
        const answer = await room.ask(person, 'PATCH', `${object}/${id}`, { [field]: 4 });
        expect([person, object, field, answer.ok, answer.status]).toEqual([person, object, field, false, 403]);
        const several = await room.call(room.as(person), 'POST', '/batch', { operations: [{ object, action: 'update', id, data: { [field]: 4 } }], atomic: true });
        expect([person, object, field, several.ok]).toEqual([person, object, field, false]);
      }
    }
    expect(await rows()).toEqual(before);
  });

  it('and no button answers one to who may press it and does not see it', async () => {
    const sold = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 2, price: 1357.91, discount: 12.53 }] });
    const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, price: 864.21, discount: 7.53 }] });
    const press = async (person: Person, object: string, action: string, id: string) => {
      const answer = await room.words(person, 'POST', `/actions/${object}/${action}/${id}`, { params: {} });
      assert.ok(answer.status < 500, `${action}: ${answer.status} ${answer.text}`);
      for (const { value } of hiddenFrom(person)) expect(has(answer.text, value), `${person} presses ${action}`).toBe(false);
    };
    for (const person of ['clerk', 'manager', 'purchasing', 'sales', 'production', 'shopFloor'] as Person[]) {
      for (const action of ['erp_deliver', 'erp_reserve_stock', 'erp_release_stock']) await press(person, 'erp_sales_order', action, sold.id);
      await press(person, 'erp_purchase_order', 'erp_receive', bought.id);
      await press(person, 'erp_item', 'erp_stock_by_warehouse', room.idOf('DESK'));
      for (const object of ['erp_delivery', 'erp_purchase_receipt'])
        for (const { id, status } of await room.rows(object)) if (status === 'draft') await press(person, object, object === 'erp_delivery' ? 'erp_post_delivery' : 'erp_post_receipt', id);
    }
  });
});
