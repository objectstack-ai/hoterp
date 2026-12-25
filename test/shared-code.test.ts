import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { describe, expect, it, vi } from 'vitest';
import { decimalsOf } from '../src/logic/currencies';
import * as documents from '../src/logic/drafts';
import { dueOn, sumOf, taxOf } from '../src/logic/money/amounts';
import { billLinesLeft, creditAmounts } from '../src/logic/money/crediting';
import { rateOfNewLine, taxedByRate, taxOfOrder } from '../src/logic/money/tax-on-orders';

import { pricesOfPlain } from '../src/logic/money/plain-prices';
import { creditTaxesOn, taxesOn, typedTaxes, writeTaxRows } from '../src/logic/money/tax-rows';
import { lastConfirmed } from '../src/logic/money/to-bill';
import { addressLines } from '../src/logic/orders/addresses';
import { baseUnitsOf, orderLineQuantity } from '../src/logic/orders/line-quantity';
import { amountOf, findPrices, totalOf } from '../src/logic/orders/pricing';
import { supplierCodes } from '../src/logic/orders/supplier-codes';
import * as orderNumbers from '../src/logic/production/order-numbers';
import * as quantities from '../src/logic/quantities';
import { requestOfLine, unitsOf } from '../src/logic/requests/requests';
import { refuseUnitEntered } from '../src/logic/units-entered';
import { AMOUNTS } from '../src/money/amounts';
import { CREDITS } from '../src/money/crediting';
import { TAX_ON_ORDERS } from '../src/money/tax-on-orders';
import { pricesOfPlain as pricesOfPlainText } from '../src/money/goods-on-line';
import { TAX_ROWS } from '../src/money/tax-rows';
import { LAST_CONFIRMED } from '../src/money/to-bill';
import { ADDRESS_LINES } from '../src/posting/addresses';
import { DAYS } from '../src/posting/days';
import { draftOnly, itemOfLine, lineOfDraft, PURCHASE_ORDER, SALES_ORDER } from '../src/posting/drafts';
import { DECIMALS_OF, PRICING } from '../src/posting/pricing';
import { ORDER_LINE_QUANTITY, QUANTITIES } from '../src/posting/quantities';
import { READING, REFUSE_REQUEST, REQUESTED, REQUEST_OF_LINE } from '../src/posting/requests';
import { SUPPLIER_CODES } from '../src/posting/supplier-codes';
import { UNIT_ENTERED } from '../src/posting/units-entered';
import { ORDER_NUMBERS } from '../src/production/order-numbers';

/**
 * Until all hooks, actions and jobs are functions, some code is there twice: as a function in src/logic, and as a text for the bodies that are still texts. This runs
 * both on the same input. ⛔ Who changes one of them changes the other. With the last body that needs a text, the text and its test here go.
 */
const inText = <T>(text: string, answers: string, given: Record<string, unknown> = {}): T => new Function(...Object.keys(given), `${text}\nreturn ${answers};`)(...Object.values(given));

/** What a function answers or refuses. */
const outcome = async (run: () => unknown) => {
  try {
    return { answer: await run() };
  } catch (refusal) {
    return { refusal };
  }
};

/** Numbers that look random and are the same in every run. */
const numbers = (seed: number) => () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};

/** One of these, by chance. */
const picking = (seed: number) => {
  const random = numbers(seed);
  return <T>(...some: T[]) => some[Math.floor(random() * some.length)];
};

type Stored = Record<string, unknown> & { id: string };
/**
 * A database that writes down everything it is asked. `busy` says how often somebody else is faster than a write on condition. `ctx` has the rest of what a hook gets.
 */
const database = (tables: Record<string, Stored[]>, ctx: Record<string, unknown> = {}, busy = 0) => {
  const asked: unknown[] = [];
  /** In which order the ids of an `$in` are named makes no difference to the answer. */
  const ask = (...question: unknown[]) => asked.push(JSON.parse(JSON.stringify(question, (key, value) => (key === '$in' ? [...value].sort() : value))));
  const rows = structuredClone(tables);
  const is = (value: unknown, wanted: any): boolean => {
    if (wanted === null || typeof wanted !== 'object') return (value ?? null) === wanted;
    return Object.entries<any>(wanted).every(([how, by]) => {
      if (how === '$in') return by.includes(value);
      if (how === '$ne') return (value ?? null) !== by;
      if (how === '$gt') return (value as any) > by;
      if (how === '$lte') return (value as any) <= by;
      throw new Error(`This database does not know ${how}.`);
    });
  };
  const object = (name: string) => {
    const find = ({ where = {}, limit = Infinity }: any) =>
      (rows[name] ?? []).filter((row) => Object.entries(where).every(([field, wanted]) => is(row[field], wanted))).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, limit);
    return {
      find: async (query: any) => (ask(name, 'find', query), structuredClone(find(query))),
      findOne: async (query: any) => (ask(name, 'findOne', query), structuredClone(find(query)[0] ?? null)),
      update: async (values: any, options?: any) => {
        ask(name, 'update', values, options);
        if (options && busy-- > 0) return 0;
        const changed = find({ where: options?.where ?? { id: values.id } });
        for (const row of changed) Object.assign(row, values);
        return changed.length;
      },
      insert: async (values: any) => {
        ask(name, 'insert', values);
        (rows[name] ??= []).push({ id: `new ${rows[name].length}`, ...values });
      },
      delete: async (which: any) => {
        ask(name, 'delete', which);
        rows[name] = rows[name].filter((row) => !find(which).includes(row));
      },
    };
  };
  return { ctx: { timezone: 'UTC', ...structuredClone(ctx), api: { object } } as any, asked, rows };
};
/** Runs both on a database of its own, and holds what they answer or refuse, what they asked, what they left and what they wrote into the record together. */
const same = async (open: () => ReturnType<typeof database>, ours: (ctx: any) => unknown, text: string, answers: string, about?: string) => {
  const [one, two] = [open(), open()];
  const body = Object.getPrototypeOf(async () => {}).constructor('ctx', `${text}\nreturn ${answers};`) as (ctx: unknown) => Promise<unknown>;
  const [mine, theirs] = [await outcome(() => ours(one.ctx)), await outcome(() => body(two.ctx))];
  expect(mine, about).toEqual(theirs);
  expect(one.asked, about).toEqual(two.asked);
  expect(one.rows, about).toEqual(two.rows);
  expect(one.ctx.input, about).toEqual(two.ctx.input);
  return { ...mine, asked: one.asked.length };
};

it('names the same day', async () => {
  for (const timezone of ['Europe/Berlin', 'Asia/Shanghai', 'America/Los_Angeles', 'UTC', '']) {
    const theirs = inText<{ dayOf: (moment: string) => string }>(DAYS, '{ dayOf }', { ctx: { timezone } });
    const random = numbers(7);
    vi.resetModules(); // it keeps the calendar of its first call, and a script runs once
    const { dayOf } = await import('../src/logic/days');
    for (let i = 0; i < 300; i++) {
      const moment = new Date(Date.UTC(2020, 0, 1) + Math.floor(random() * 4e11)).toISOString();
      expect(dayOf({ timezone }, moment), `${moment} in ${timezone}`).toBe(theirs.dayOf(moment));
    }
  }
});

describe('Quantities', () => {
  const texts = inText<Pick<typeof quantities, 'whole' | 'fromWhole' | 'inDecimals' | 'baseQuantity'>>(QUANTITIES, '{ whole, fromWhole, inDecimals, baseQuantity }');

  it('are counted and shown the same', () => {
    for (const quantity of [0, 1.5, '2.25', 0.00001, 1234567890.12345, -3, '', null, 'x']) {
      expect(quantities.whole(quantity), String(quantity)).toBe(texts.whole(quantity));
      expect(quantities.fromWhole(texts.whole(quantity))).toBe(texts.fromWhole(texts.whole(quantity)));
      for (const decimals of [0, 3, 5]) expect(quantities.inDecimals(texts.whole(quantity), decimals)).toBe(texts.inDecimals(texts.whole(quantity), decimals));
    }
  });

  it('have the same base quantity, or the same refusal', () => {
    const random = numbers(11);
    const pick = <T>(...some: T[]) => some[Math.floor(random() * some.length)];
    const seen = new Set<string>();
    for (let i = 0; i < 20_000; i++) {
      const line = {
        line_number: i % 9, unit: pick('EA', 'BOX', null, 'BOX', 'BOX'),
        quantity: pick(0, -1, 1, 0.00001, Math.floor(random() * 1e4), Number((random() * 100).toFixed(pick(1, 3, 5))), Math.floor(random() * 1e10) / 1e5),
      };
      const item = { code: 'LEG', base_unit: 'EA', decimals: pick<unknown>(0, 0, 2, '3', 5) };
      const unit = pick(undefined, { base_units_per_unit: pick<unknown>(12, 0.5, '0.33333', 0.00001, 1000, Math.floor(random() * 1e8) / 1e5) });
      const answer = quantities.baseQuantity(line, item, unit);
      expect(answer, JSON.stringify({ line, item, unit })).toEqual(texts.baseQuantity(line, item, unit));
      seen.add(answer.refusal?.code ?? 'ok');
    }
    expect([...seen].sort()).toEqual(['NOT_WHOLE', 'QUANTITY_NOT_ABOVE_ZERO', 'ROUNDS_TO_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'ok']);
  });
});

it('works out the same quantity for the line of an order', () => {
  const texts = inText<{ orderLineQuantity: typeof orderLineQuantity; baseUnitsOf: typeof baseUnitsOf }>(QUANTITIES + ORDER_LINE_QUANTITY, '{ orderLineQuantity, baseUnitsOf }');
  const pick = picking(13);
  const seen = new Set<string>();
  for (let i = 0; i < 20_000; i++) {
    const line = {
      line_number: i % 9, unit: pick('EA', 'BOX', 'BOX'), quantity: pick(0, 0, 1, 2.5, 7, -1, 0.33333, 0.00001),
      confirmed: pick(true, false, null, undefined), unit_changed: pick(true, false, null), base_units_per_unit: pick(12, 0.5, 1000),
    };
    const item = { code: 'LEG', base_unit: 'EA', decimals: pick(0, 2, 5) };
    const unit = pick(undefined, { base_units_per_unit: pick(12, 0.5, 0.33333) });
    const [answer, about] = [orderLineQuantity(line, item, unit), JSON.stringify({ line, item, unit })];
    expect(answer, about).toEqual(texts.orderLineQuantity(line, item, unit));
    expect(baseUnitsOf(line, item, unit), about).toEqual(texts.baseUnitsOf(line, item, unit));
    seen.add(answer.refusal?.code ?? (answer.base_quantity ? 'ok' : 'zero'));
  }
  expect([...seen].sort()).toEqual(['NOT_WHOLE', 'QUANTITY_NOT_ABOVE_ZERO', 'ROUNDS_TO_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'ZERO_ON_NEW_LINE', 'ok', 'zero']);
});

it('refuses the same unit on a line, in the same words', async () => {
  const item = { id: 'i', code: 'LEG', base_unit: 'EA' };
  const refused = new Set<unknown>();
  let looked = false;
  for (const user of [{ id: 'u' }, null])
    for (const isSystem of [true, false])
      for (const unit of ['EA', 'BOX', 'PAL', undefined])
        for (const previous of [null, { unit: 'PAL', item: 'i' }, { unit: 'PAL', item: 'other' }])
          for (const line_number of [3, null]) {
            // The units that the item has, and everything that was asked for them.
            const database = () => {
              const asked: unknown[] = [];
              const find = (name: string) => async (query: unknown) => (asked.push([name, 'find', query]), [{ unit: 'PCK' }, { unit: 'BOX' }]);
              const ctx = { user, session: { isSystem }, previous, input: { unit }, timezone: 'UTC', event: 'beforeUpdate', api: { object: (name: string) => ({ find: find(name) }) } } as any;
              return { ctx, asked };
            };
            const [one, two] = [database(), database()];
            const line = { unit, item: 'i', line_number };
            const byPerson = Boolean(user && !isSystem);
            const theirs = await outcome(() => inText<(item: unknown) => Promise<void>>(UNIT_ENTERED, 'refuseUnitEntered', { ctx: two.ctx, line, byPerson })(item));
            expect(await outcome(() => refuseUnitEntered(one.ctx, line, item))).toEqual(theirs);
            expect(one.asked).toEqual(two.asked);
            looked ||= one.asked.length > 0;
            refused.add((theirs.refusal as { reason: string } | undefined)?.reason);
          }
  expect(refused).toEqual(new Set([undefined, 'price', 'entered']));
  expect(looked).toBe(true);
});

describe('Saving', () => {
  const ITEMS = [{ id: 'leg', code: 'LEG', kind: 'stock', base_unit: 'EA' }, { id: 'top', code: 'TOP', kind: 'stock', base_unit: 'EA' }, { id: 'fitting', code: 'FIT', kind: 'service', base_unit: 'HUR' }];

  it.each([SALES_ORDER, PURCHASE_ORDER])('an order holds it as a draft the same: $object', async (kind) => {
    const pick = picking(17);
    const seen = new Set<unknown>();
    for (let i = 0; i < 500; i++) {
      const order = { id: 'o', status: pick('draft', 'draft', 'confirmed'), order_number: 'O-1', customer: 'now' };
      const ctx = { previous: pick<unknown>(undefined, { ...order, customer: 'before', status: 'draft' }), user: pick<unknown>({ id: 'u' }, { id: 'u' }, undefined), session: pick<unknown>({ isSystem: false }, {}, { isSystem: true }), input: {} };
      const { refusal, asked } = await same(() => database({ [kind.object]: pick([order], [order]) }, ctx), (given) => documents.draftOnly(given, kind), draftOnly(kind), '{ id, before }');
      seen.add((refusal as any)?.code ?? asked);
    }
    expect(seen).toEqual(new Set([0, 2, 'ORDER_JUST_CHANGED']));
  });

  it.each([SALES_ORDER, PURCHASE_ORDER])('the line of an order is numbered, held and given its item the same: $object', async (kind) => {
    const pick = picking(19);
    const seen = new Set<unknown>();
    for (let i = 0; i < 3000; i++) {
      const line = { id: 'l', [kind.field]: 'o', item: pick('leg', 'top'), unit: pick('EA', 'BOX'), line_number: 3, warehouse: pick(null, 'main') };
      const previous = pick(undefined, { ...line, item: 'leg' });
      const input = {
        ...(previous ? pick({}, {}, {}, { [kind.field]: 'other' }) : pick({ [kind.field]: 'o' }, { [kind.field]: 'o' }, { [kind.field]: 'gone' }, {})),
        ...pick({}, { item: pick('leg', 'top', 'fitting', 'gone') }), ...pick({}, { unit: pick('EA', 'BOX', 'PAL', null) }), ...pick({}, { warehouse: null }),
      };
      const tables = {
        [kind.object]: [{ id: 'o', order_number: 'O-1', status: pick('draft', 'draft', 'draft', 'confirmed'), last_line_number: pick(null, 7), warehouse: pick(null, 'main') }],
        [`${kind.object}_line`]: pick([line], [line], []), erp_item: ITEMS, erp_item_unit: [{ id: 'u', item: 'leg', unit: 'BOX' }],
      };
      const ctx = {
        previous, input, event: previous ? pick('beforeUpdate', 'beforeUpdate', 'beforeDelete') : 'beforeInsert', referentialFieldClear: pick(false, false, false, true) || undefined,
        user: pick<unknown>({ id: 'u' }, { id: 'u' }, undefined), session: pick<unknown>({}, { isSystem: true }),
      };
      const busy = pick(0, 0, 1, 100);
      const { answer, refusal } = await same(() => database(tables, ctx, busy), async (given) => {
        const draft = await documents.lineOfDraft(given, kind);
        return draft && { ...draft, byPerson: draft.byPerson, item: await documents.itemOfLine(given, draft.line, kind) };
      }, lineOfDraft(kind) + itemOfLine(kind), '{ line, byPerson: Boolean(byPerson), id, before, item }', JSON.stringify({ previous, input, busy, tables, ctx }));
      seen.add((refusal as any)?.code ?? (answer ? 'ok' : 'nothing'));
    }
    expect([...seen].sort()).toEqual(['DOCUMENT_BUSY', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'ORDER_JUST_CHANGED', 'UNIT_NOT_OF_ITEM', 'nothing', 'ok']);
  });

  it('a purchase order line counts what is ordered of a request the same', async () => {
    const pick = picking(23);
    const seen = new Set<unknown>();
    const asksFor = (id: string) => ({ id, purchase_request_line: pick(null, 'r1', 'r2', 'r3'), ordered_quantity: pick(0, 2, 5.5), delivered_quantity: pick(0, 2), returned_quantity: pick(0, 1), line_number: 1 });
    for (let i = 0; i < 1000; i++) {
      const before = pick(undefined, asksFor('l1'));
      const line = { ...asksFor('l1'), id: before?.id };
      const tables = {
        erp_purchase_request: ['a', 'b'].map((id) => ({ id, request_number: `PR-${id}`, status: pick('submitted', 'submitted', 'closed') })),
        erp_purchase_request_line: [['r1', 'b'], ['r2', 'a'], ['r3', 'a']].map(([id, purchase_request]) => ({ id, purchase_request, base_quantity: pick(null, 5, 5.5, 20), ordered_quantity: pick(null, 0, 2), open_quantity: pick(null, 0, 3) })),
        erp_purchase_order: ['x', 'y'].map((id) => ({ id, status: pick('draft', 'confirmed', 'closed', 'cancelled') })),
        erp_purchase_order_line: [...(before ? [{ ...before, purchase_order: 'x' }] : []), ...['l2', 'l3', 'l4'].map((id) => ({ ...asksFor(id), purchase_order: pick('x', 'y') }))],
      };
      const event = before ? pick('beforeUpdate', 'beforeDelete') : 'beforeInsert';
      const busy = pick(0, 0, 0, 1, 100);
      const { refusal, asked } = await same(() => database(tables, { event, line, before }, busy), (given) => requestOfLine(given, given),
        `${QUANTITIES}${READING}${REQUESTED}${REFUSE_REQUEST}const byPerson = true;\nconst { line, before } = ctx;${REQUEST_OF_LINE}`, 'undefined', JSON.stringify({ line, before, tables }));
      seen.add((refusal as any)?.code ?? asked > 0);
    }
    expect(seen).toEqual(new Set([false, true, 'DOCUMENT_BUSY', 'REQUEST_NOT_OPEN']));
  });

  it('reads the units of items the same', async () => {
    const items = Array.from({ length: 230 }, (_, i) => `i${i}`);
    const tables = { erp_item_unit: items.filter((_, i) => i % 3).map((item) => ({ id: item, item, unit: 'BOX', base_units_per_unit: 5 })) };
    const { answer } = await same(() => database(tables), (ctx) => unitsOf(ctx, [...items, 'i1']), READING, `unitsOf(${JSON.stringify([...items, 'i1'])})`);
    expect((answer as Map<string, unknown>).size).toBe(153);
  });
});

describe('Prices', () => {
  it('are found the same, and with the same questions', async () => {
    const pick = picking(29);
    const items = Array.from({ length: 60 }, (_, i) => `i${i}`);
    let [found, missed] = [0, 0];
    for (let i = 0; i < 60; i++)
      for (const object of ['erp_sales_order', 'erp_purchase_order'] as const) {
        const prices = Array.from({ length: pick(40, 400, 2300) }, (_, id) => ({
          id: String(id).padStart(4, '0'), item: pick(...items), unit: pick('EA', 'BOX'), price: pick<unknown>(null, 0, '19.99', 12.34567), currency: pick('EUR', 'EUR', 'USD'),
          ...(object === 'erp_sales_order' ? { customer_key: pick('-', 'north', 'south'), valid_from: pick('2026-01-01', '2026-12-24T00:00:00.000Z', '2027-01-01') } : { supplier: pick('mill', 'other') }),
        }));
        const order = { customer: 'north', supplier: 'mill', currency: 'EUR', order_date: '2026-12-25T00:00:00.000Z' };
        const lines = Array.from({ length: pick(1, 70) }, () => ({ item: pick(...items), unit: pick('EA', 'BOX', 'PAL'), base_unit: 'EA', base_units_per_unit: pick(undefined, 1, 12, 0.33333) }));
        const { answer } = await same(() => database({ erp_sales_price: prices, erp_supplier_item: prices }), (ctx) => findPrices(ctx, object, order, lines),
          QUANTITIES + PRICING, `findPrices(${[object, order, lines].map((given) => JSON.stringify(given)).join(', ')})`);
        for (const price of answer as (number | null)[]) price === null ? missed++ : found++;
      }
    expect(Math.min(found, missed)).toBeGreaterThan(100);
  });

  it('come to the same amounts and totals', () => {
    const texts = inText<{ amountOf: typeof amountOf; totalOf: typeof totalOf }>(QUANTITIES + PRICING, '{ amountOf, totalOf }');
    const random = numbers(31);
    const pick = picking(37);
    for (let i = 0; i < 20_000; i++) {
      const line = {
        quantity: pick(3, 0, -1, Math.floor(random() * 1e8) / 1e5, 1e10, Number.NaN), price: pick<any>(null, 0, '19.99', Math.floor(random() * 1e8) / 1e5, 0.000001), discount: pick(null, undefined, 0, 2.5, 100, 101, 0.001),
      };
      const currency = pick('EUR', 'JPY', 'KWD');
      expect(amountOf(line, currency), JSON.stringify({ line, currency })).toBe(texts.amountOf(line, currency));
      const amounts = [0, 1, 2].map(() => pick(null, Math.floor(random() * 1e6) / 100));
      expect(totalOf(amounts, currency)).toBe(texts.totalOf(amounts, currency));
    }
  });
});

describe('Tax', () => {
  const RATES = [{ id: 'full', percentage: 19 }, { id: 'low', percentage: 7.125 }, { id: 'none', percentage: 0 }];

  it('is the same for lines and for an order, and so is the deposit', async () => {
    const TEXTS = QUANTITIES + DECIMALS_OF + TAX_ON_ORDERS;
    const texts = inText<any>(TEXTS, '{ taxedByRate, rateOfNewLine, taxOf, sumOf, dueOn }');
    const [pick, random] = [picking(47), numbers(53)];
    const percentages = new Map(RATES.map(({ id, percentage }) => [id, percentage]));
    for (let i = 0; i < 1500; i++) {
      const currency = pick('EUR', 'JPY', 'KWD');
      const lines = Array.from({ length: Math.floor(random() * 6) }, () => ({ amount: pick(null, 0, Math.floor(random() * 2e6 - 5e5) / 100), tax_rate: pick(null, undefined, 'full', 'full', 'low', 'none') }));
      const about = JSON.stringify({ currency, lines });
      expect(taxOf(lines, percentages, currency), about).toEqual(texts.taxOf(lines, percentages, currency));
      const taxed = taxedByRate(lines, currency);
      expect(taxed, about).toEqual(texts.taxedByRate(lines, currency));
      const amounts = lines.map(({ amount }) => amount);
      expect(sumOf(amounts, currency), about).toBe(texts.sumOf(amounts, currency));
      const order = { id: 'o', currency, deposit_percent: pick(undefined, null, 0, 30, 33.33), deposit_amount: pick(undefined, null, 5) };
      const total = sumOf(amounts, currency);
      await same(() => database({ erp_tax_rate: RATES }), (ctx) => taxOfOrder(ctx, taxed, total, order), TEXTS, `taxOfOrder(${JSON.stringify(taxed)}, ${total}, ${JSON.stringify(order)})`);
      const [party, item] = [pick(null, undefined, {}, { tax_rate: null }, { tax_rate: 'low' }), pick(undefined, {}, { tax_rate: 'full' })];
      expect(rateOfNewLine(party, item)).toBe(texts.rateOfNewLine(party, item));
      const terms = pick(null, {}, { days: 30 }, { days: 14, from_end_of_month: true });
      const day = `2026-${pick('01', '02', '12')}-${pick('01', '28')}`;
      expect(dueOn(day, terms)).toBe(texts.dueOn(day, terms));
    }
  });
});

it('finds the same codes of a supplier', async () => {
  const items = Array.from({ length: 230 }, (_, i) => `i${i}`);
  const tables = { erp_supplier_item: items.map((item, i) => ({ id: item, item, supplier: i % 2 ? 'mill' : 'other', supplier_code: i % 5 ? `M${i}` : null })) };
  for (const supplier of ['mill', null]) {
    const { answer } = await same(() => database(tables), (ctx) => supplierCodes(ctx, supplier, [...items, 'i1']), SUPPLIER_CODES, `supplierCodes(${JSON.stringify(supplier)}, ${JSON.stringify([...items, 'i1'])})`);
    expect((answer as Map<string, unknown>).size).toBe(supplier ? 115 : 0);
  }
});

describe('Bills', () => {
  it('take the line of an order as it was last confirmed the same', () => {
    const theirs = inText<typeof lastConfirmed>(`${QUANTITIES}${LAST_CONFIRMED}`, 'lastConfirmed');
    const pick = picking(37);
    const holds = new Set<unknown>();
    for (let i = 0; i < 2000; i++) {
      const line = {
        id: 'l', quantity: pick(1, 2.5), unit: pick(null, 'EA', 'BOX'), base_unit: 'EA', base_units_per_unit: pick<unknown>(null, 12, '0.5'), unit_changed: pick(false, true, undefined), price: pick(null, 0, 9.99),
        discount: pick(null, 5), tax_rate: pick(null, 'full'), confirmed_quantity: pick(null, undefined, 0, 3), confirmed_unit: pick('EA', 'BOX'), confirmed_price: pick(null, 7.5), confirmed_discount: pick(0, 2.5), confirmed_tax_rate: pick(null, 'low'),
      };
      const mine = lastConfirmed(line);
      expect(mine, JSON.stringify(line)).toEqual(theirs(line));
      holds.add(mine.holds);
    }
    expect(holds).toEqual(new Set([1, null, 0, 12, 0.5]));
  });

  it.each(['sales', 'purchase'] as const)('have the same tax by rate, and write the same rows of it: %s', async (side) => {
    const document = { object: `erp_${side}_bill`, field: `${side}_bill` };
    const pick = picking(41);
    const written = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const currency = pick('USD', 'JPY', 'KWD');
      const lines = Array.from({ length: pick(0, 1, 4, 9) }, () => ({ amount: pick(null, 0, 10, 99.95, -3.5, 1234), tax_rate: pick(null, 'a', 'b', 'c') }));
      const typed = pick(undefined, undefined, new Map([['a', 0.23]]));
      const rates = [['a', 7.25], ['b', '20'], ['c', 0]].map(([id, percentage]) => ({ id: id as string, percentage }));
      const there = ['a', 'b', 'c'].flatMap((tax_rate) => pick([], [{ id: 'row ' + tax_rate, [document.field]: 'bill', tax_rate, percentage: 20, taxed_amount: pick(10, 0), tax: pick(2, 0), ...(side === 'sales' ? {} : { tax_typed: pick(null, true, true) }) }]));
      const { asked } = await same(() => database({ erp_tax_rate: rates, [document.object + '_tax']: there }), async (ctx) => {
        const taxes = await taxesOn(ctx, lines, currency, typed);
        const typedBefore = await typedTaxes(ctx, document, 'bill', taxes.rows);
        await writeTaxRows(ctx, document, 'bill', taxes.rows);
        return { taxes, typedBefore };
      }, `${QUANTITIES}${DECIMALS_OF}${AMOUNTS}${TAX_ROWS}
        const typed = ${typed ? `new Map(${JSON.stringify([...typed])})` : 'undefined'};
        const taxes = await taxesOn(${JSON.stringify(lines)}, '${currency}', typed);
        const typedBefore = await typedTaxes(${JSON.stringify(document)}, 'bill', taxes.rows);
        await writeTaxRows(${JSON.stringify(document)}, 'bill', taxes.rows);`, '{ taxes, typedBefore }', JSON.stringify({ lines, currency, there }));
      written.add(String(asked > 2));
    }
    expect(written).toEqual(new Set(['true', 'false']));
  });

  it.each(['sales', 'purchase'] as const)('have the same price for goods that moved without an order: %s', async (side) => {
    const pick = picking(43);
    const party = side === 'sales' ? 'customer' : 'supplier';
    const settings = [{ id: 's', namespace: 'localization', key: 'currency', scope: 'tenant', value: 'USD' }];
    const found = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const prices = Array.from({ length: pick(0, 3) }, (_, id) => ({
        id: `p${id}`, item: pick('i1', 'i2'), unit: pick('EA', 'BOX'), currency: pick('USD', 'EUR'), customer_key: pick('-', 'them'), supplier: 'them', valid_from: pick('2026-11-01', '2026-12-03'), price: pick(9.99, 120),
      }));
      const goods = Array.from({ length: pick(0, 1, 3) }, () => ({
        moved: { id: 'l', unit_cost: pick<unknown>(null, 7.5, '0.33333'), base_units_per_unit: pick(1, 12) }, movement_date: pick('2026-12-01', '2026-12-05T00:00:00.000Z'),
        values: { item: pick('i1', 'i2'), ...pick({ unit: 'EA', base_units_per_unit: 1 }, { unit: 'BOX', base_units_per_unit: 12 }), base_unit: 'EA' },
      }));
      const currency = pick('USD', 'EUR');
      const { answer } = await same(() => database({ sys_setting: settings, erp_sales_price: prices, erp_supplier_item: prices }), (ctx) => pricesOfPlain(ctx, side, { party: 'them', currency }, goods),
        `${QUANTITIES}${PRICING}${AMOUNTS}${pricesOfPlainText(side)}`, `pricesOfPlain(${JSON.stringify({ [party]: 'them', currency })}, ${JSON.stringify(goods)})`, JSON.stringify({ prices, goods, currency }));
      for (const price of answer as (number | null)[]) found.add(typeof price);
    }
    expect(found).toEqual(new Set(['number', 'object']));
  });

  it('leave the same to credit, and a credit takes the same of it', async () => {
    const pick = picking(41);
    for (let i = 0; i < 200; i++) {
      const currency = pick('USD', 'JPY');
      const line = (id: string, sales_bill: string, more: Record<string, unknown> = {}) => ({
        id, sales_bill, line_number: Number(id.slice(1)), amount: pick(0, 7, 100, 333), tax_rate: pick('t1', 't2', null), base_quantity: pick(null, 1, 2.5, 30), ...more,
      });
      const document = (id: string, kind: string, status: string) => ({ id, kind, status, currency, bill_date: `2026-07-${pick('01', '05', '09')}` });
      const credits = ['c1', 'c2', 'c3', 'c4'].map((id) => document(id, pick('credit', 'credit', 'bill'), pick('draft', 'posted', 'posted', 'reversed', 'reversal')));
      const tables = {
        erp_sales_bill: [document('b1', 'bill', 'posted'), document('b2', 'settled_outside', 'posted'), ...credits],
        erp_sales_bill_line: [
          ...['l1', 'l2', 'l3', 'l4'].map((id, at) => line(id, pick('b1', 'b2'), at === 3 ? { amount: -40 } : {})),
          ...credits.map(({ id }, at) => line(`m${at}`, id, { credited_line: pick('l1', 'l2', 'l3'), tax: pick(null, 0, 3), amount: pick(null, 5, 20, 60), price_only: pick(true, false) })),
        ],
        erp_sales_bill_tax: ['b1', 'b2'].flatMap((sales_bill) => ['t1', 't2'].map((tax_rate) => ({ id: sales_bill + tax_rate, sales_bill, tax_rate, percentage: pick(7, 20) }))),
        erp_tax_rate: [{ id: 't1', percentage: 20 }, { id: 't2', percentage: 7.5 }],
      };
      const lines = Array.from({ length: pick(1, 3, 5) }, () => ({
        credited_line: pick('l1', 'l2', 'l3', null), tax_rate: pick('t1', 't2', null), price_only: pick(true, false), quantity: pick(1, 2), base_quantity: pick(null, 1, 2.5), price: pick(null, 10, 33.33), discount: pick(0, 5),
        ...pick({}, {}, { amount_typed: true, amount: pick(null, 12) }),
      }));
      const except = pick('c1', undefined);
      const typed = pick(undefined, new Map([['t1', 3.21]]));
      await same(() => database(tables), async (ctx) => {
        const left = await billLinesLeft(ctx, 'sales', ['l1', null, 'l2', 'l3', 'gone'], except);
        const worked = creditAmounts(lines, left, currency);
        return { left, worked, taxes: await creditTaxesOn(ctx, lines.map((one, at) => ({ ...one, ...worked[at] })), currency, typed) };
      }, `${QUANTITIES}${DECIMALS_OF}${AMOUNTS}${READING}${TAX_ROWS}
        const BILL = { object: 'erp_sales_bill', field: 'sales_bill' };${CREDITS}
        const lines = ${JSON.stringify(lines)};
        const left = await billLinesLeft(['l1', null, 'l2', 'l3', 'gone'], ${except ? "'c1'" : 'undefined'});
        const worked = creditAmounts(lines, left, '${currency}');
        const taxes = await creditTaxesOn(lines.map((one, at) => ({ ...one, ...worked[at] })), '${currency}', ${typed ? `new Map(${JSON.stringify([...typed])})` : 'undefined'});`, '{ left, worked, taxes }', `story ${i}`);
    }
  });
});

it('writes the same address on an envelope', () => {
  const theirs = inText<typeof addressLines>(ADDRESS_LINES, 'addressLines');
  const pick = picking(41);
  for (let i = 0; i < 2000; i++) {
    const address = pick<unknown>(null, undefined, Object.fromEntries(['street', 'city', 'state', 'postalCode', 'country', 'countryCode', 'formatted'].map((part) => [part, pick(undefined, '', part)])));
    expect(addressLines(address), JSON.stringify(address)).toEqual(theirs(address));
  }
});

it('works out the same numbers of a work order, which the calculation of a plan still needs as a text', () => {
  type Numbers = Pick<typeof orderNumbers, 'plannedOf' | 'plannedMinutesOf' | 'dueOf' | 'numbersOf'>;
  const texts = inText<Numbers>(QUANTITIES + ORDER_NUMBERS, '{ plannedOf, plannedMinutesOf, dueOf, numbersOf }');
  const pick = picking(43);
  for (let i = 0; i < 3000; i++) {
    const order = {
      id: 'o', status: pick('draft', 'released', 'finished', 'cancelled'), revision: pick(0, 1), first_released_at: pick(null, '2026-12-01'), quantity: pick(1, 10, 7), bill_makes: pick(1, 3), to_make_quantity: pick(0, 10, 7),
      made_quantity: pick(0, 3, 10), open_quantity: pick(0, 4), may_exceed_percent: pick(0, 10),
    };
    const operations = [10, 20, 30].slice(0, pick(0, 1, 2, 3)).map((operation_number) => ({
      id: `s${operation_number}`, operation_number, reported: pick(true, true, false), setup_minutes: pick(null, 15), minutes: pick(null, 2.5), good_quantity: pick(0, 3, 10), scrapped_quantity: pick(0, 1), ready_quantity: pick(0, 5),
      left_to_do_quantity: pick(0, 5), planned_minutes: pick(null, 40), minutes_reported: pick(0, 12),
    }));
    const materials = ['m1', 'm2', 'm3'].map((id, at) => ({
      id, line_number: at + 1, item: pick('leg', 'glue'), base_quantity: pick(1, 4, 0.33333), waste_percent: pick(null, 0, 5), how_taken: pick('when_reported', 'by_hand'), operation: pick(null, ...operations.map((step) => step.id)),
      required_quantity: pick(0, 10, 13.33333), planned_quantity: pick(null, 10), issued_quantity: pick(0, 4), returned_quantity: pick(0, 1), taken_quantity: pick(0, 6), used_quantity: pick(0, 9), owed_quantity: pick(0, 2),
      still_needed_quantity: pick(0, 4), reserved_quantity: pick(0, 3, 8),
    }));
    const now = { order, operations, materials, decimals: new Map([['leg', 0], ['glue', 3]]) } as any;
    const about = JSON.stringify(now);
    expect(orderNumbers.numbersOf(now), about).toEqual(texts.numbersOf(now));
    for (const material of now.materials) {
      expect(orderNumbers.plannedOf(material, now.order, 3), about).toBe(texts.plannedOf(material, now.order, 3));
      expect(orderNumbers.dueOf(material, now.order, orderNumbers.reportedOf(now.operations), 3), about).toBe(texts.dueOf(material, now.order, orderNumbers.reportedOf(now.operations), 3));
    }
    for (const step of now.operations) expect(orderNumbers.plannedMinutesOf(step, now.order), about).toBe(texts.plannedMinutesOf(step, now.order));
  }
});

it('knows as many decimals of every currency as the platform', () => {
  for (const [currency, decimals] of Object.entries(CURRENCY_FRACTION_DIGITS)) expect(decimalsOf(currency), currency).toBe(decimals);
  expect(decimalsOf(undefined)).toBe(2);
});
