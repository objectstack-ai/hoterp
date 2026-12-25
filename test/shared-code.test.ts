import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { describe, expect, it, vi } from 'vitest';
import { decimalsOf } from '../src/logic/currencies';
import * as locks from '../src/logic/locks';
import { machineOf } from '../src/logic/maintenance/machines';
import { amountOf, findPrices, totalOf } from '../src/logic/orders/pricing';
import { supplierCodes } from '../src/logic/orders/supplier-codes';
import { taxOnMadeOrder } from '../src/logic/orders/tax-on-made-orders';
import * as quantities from '../src/logic/quantities';
import { refuseUnitEntered } from '../src/logic/units-entered';
import { LOCKS } from '../src/maintenance/locks';
import { TAX_ON_MADE_ORDERS, TAX_ON_ORDERS } from '../src/money/tax-on-orders';
import { DAYS } from '../src/posting/days';
import { PRICING } from '../src/posting/pricing';
import { QUANTITIES } from '../src/posting/quantities';
import { READING } from '../src/posting/requests';
import { SUPPLIER_CODES } from '../src/posting/supplier-codes';
import { UNIT_ENTERED } from '../src/posting/units-entered';
import { QUALITY_LOCKS } from '../src/quality/locks';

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

describe('Taking a row', () => {
  /** A database with one row, which other people change before the first `others` writes, and everything that was asked of it. */
  const database = (row: Record<string, unknown> | null, others = 0) => {
    const asked: unknown[] = [];
    const object = (name: string) => ({
      findOne: async (query: unknown) => (asked.push([name, 'findOne', query]), row && { ...row }),
      update: async (...change: unknown[]) => (asked.push([name, 'update', ...change]), others-- > 0 ? 0 : 1),
    });
    return { ctx: { timezone: 'UTC', api: { object } } as any, asked };
  };
  const NAMES = ['takeMachine', 'takeJob', 'takePlan', 'takeInspectionPlan'] as const;

  it.each(NAMES)('%s asks the same of the database, and answers the same', async (name) => {
    for (const [row, others] of [[{ id: 'a', active: true, status: 'open' }, 0], [{ id: 'a', active: false, status: 'done' }, 3], [{ id: 'a', active: true, status: 'open' }, 1000], [null, 0]] as const) {
      const [one, two] = [database(row, others), database(row, others)];
      const text = inText<Record<string, (id: string) => Promise<unknown>>>(QUALITY_LOCKS, '{ takeMachine, takeJob, takePlan, takeInspectionPlan }', { ctx: two.ctx });
      expect(await outcome(() => locks[name](one.ctx, 'a'))).toEqual(await outcome(() => text[name]('a')));
      expect(one.asked).toEqual(two.asked);
      expect(one.asked.length).toBeGreaterThan(0);
    }
  });

  it('names a machine the same', () => {
    const machine = { name: 'Lift', code: 'LIFT' };
    expect(machineOf(machine)).toBe(inText<typeof machineOf>(LOCKS, 'machineOf')(machine));
  });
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

it('puts the same tax on a purchase order that the app makes', async () => {
  const pick = picking(41);
  const rates = [{ id: 'low', percentage: '7.25' }, { id: 'high', percentage: 20 }, { id: 'odd', percentage: 0.125 }, { id: 'none', percentage: 0 }];
  const items = Array.from({ length: 130 }, (_, i) => ({ id: `i${i}`, tax_rate: pick(null, 'low', 'high', 'odd', 'none') }));
  let taxed = 0;
  for (let i = 0; i < 200; i++) {
    const currency = pick('EUR', 'JPY', 'KWD');
    const coins = { EUR: 100, JPY: 1, KWD: 1000 }[currency]!;
    const lines = Array.from({ length: pick(1, 5, 150) }, () => ({ item: pick(...items).id, amount: pick(null, Math.floor(pick(1, 3, 99, 12345, 9999999) * pick(1, 7, 13)) / coins) }));
    const total = lines.reduce((sum, { amount }) => sum + Math.round((amount ?? 0) * coins), 0) / coins;
    const supplier = { id: 'mill', tax_rate: pick(null, null, 'high') };
    const given = JSON.stringify(lines);
    const { answer } = await same(() => database({ erp_item: items, erp_tax_rate: rates }), async (ctx) => {
      const priced = JSON.parse(given);
      return [await taxOnMadeOrder(ctx, priced, supplier, currency, total), priced];
    }, QUANTITIES + PRICING + READING + TAX_ON_ORDERS, `(async () => {
      const priced = ${given}, supplier = 'mill', suppliers = new Map([['mill', ${JSON.stringify(supplier)}]]), order = { currency: '${currency}' }, total = ${total}, onOrder = {};
      ${TAX_ON_MADE_ORDERS}
      return [onOrder, priced];
    })()`);
    if ((answer as [{ tax: number }])[0].tax) taxed++;
  }
  expect(taxed).toBeGreaterThan(100);
});

it('finds the same codes of a supplier', async () => {
  const items = Array.from({ length: 230 }, (_, i) => `i${i}`);
  const tables = { erp_supplier_item: items.map((item, i) => ({ id: item, item, supplier: i % 2 ? 'mill' : 'other', supplier_code: i % 5 ? `M${i}` : null })) };
  for (const supplier of ['mill', null]) {
    const { answer } = await same(() => database(tables), (ctx) => supplierCodes(ctx, supplier, [...items, 'i1']), SUPPLIER_CODES, `supplierCodes(${JSON.stringify(supplier)}, ${JSON.stringify([...items, 'i1'])})`);
    expect((answer as Map<string, unknown>).size).toBe(supplier ? 115 : 0);
  }
});

it('knows as many decimals of every currency as the platform', () => {
  for (const [currency, decimals] of Object.entries(CURRENCY_FRACTION_DIGITS)) expect(decimalsOf(currency), currency).toBe(decimals);
  expect(decimalsOf(undefined)).toBe(2);
});
