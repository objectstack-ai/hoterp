import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { createModel } from '../../oracle/model';
import { openOrderroom } from '../orderroom';

/**
 * Rules 27 and 28 against the second calculation (test/oracle): price lists and orders as chance makes them, entered in the app and in the model, and
 * then every price, amount and total compared. A failure names its seed: run it alone with `PRICES_SEED=7`.
 */
const SEEDS = process.env.PRICES_SEED ? [Number(process.env.PRICES_SEED)] : [1, 2, 3, 4];

/** The same numbers for the same seed (mulberry32). */
const chance = (seed: number) => {
  let state = seed >>> 0;
  const below = (n: number) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % n;
  };
  return { below, one: <T>(of: readonly T[]) => of[below(of.length)], often: (percent: number) => below(100) < percent };
};
const ITEMS = [
  { code: 'DESK', base: UNITS.piece, decimals: 0, units: {} },
  { code: 'SCREW', base: UNITS.piece, decimals: 0, units: { [UNITS.box]: '200' } },
  { code: 'OIL', base: UNITS.litre, decimals: 3, units: { [UNITS.usGallon]: '3.78541', [UNITS.can]: '1.0005' } },
  { code: 'ASSEMBLY', base: UNITS.hour, decimals: 2, kind: 'service', units: {} },
] as const;
const CURRENCIES = ['USD', 'USD', 'EUR', 'JPY', 'KWD'];

describe('Prices, amounts and totals are those of the second calculation', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  beforeAll(async () => {
    room = await openOrderroom();
  });
  afterAll(() => room?.close());

  it.each(SEEDS)('seed %i', { timeout: 120_000 }, async (seed) => {
    await room.empty();
    const { below, one, often } = chance(seed);
    const model = createModel();
    for (const { code, base, decimals, units, ...rest } of ITEMS) {
      model.saveItem({ code, unit: base, decimals, ...rest });
      for (const [unit, holds] of Object.entries(units)) model.saveUnit(code, unit, holds);
    }
    model.saveWarehouse('MAIN');
    for (const code of ['NORTH', 'SOUTH']) model.saveCustomer({ code });
    for (const code of ['MILL', 'PAINTCO']) model.saveSupplier({ code });

    const price = () => (below(often(50) ? 100_000 : 100_000_000) / 100_000).toFixed(below(6));
    const unitOf = (item: (typeof ITEMS)[number]) => one([item.base, item.base, ...Object.keys(item.units)]);
    for (let i = 0; i < 40; i++) {
      const item = one(ITEMS);
      const offer = { item: item.code, unit: unitOf(item), currency: one(CURRENCIES), price: price() };
      const customer = often(40) ? one(['NORTH', 'SOUTH']) : undefined;
      const from = day(below(20) - 15);
      const saved = await room.call('masterData', 'POST', '/data/erp_sales_price', { ...offer, price: Number(offer.price), item: room.idOf(item.code), customer: customer && room.idOf(customer), valid_from: from });
      expect(saved.ok, `price ${i}: ${JSON.stringify(offer)}`).toBe(model.addSalesPrice({ ...offer, customer, from }).ok);
      const supplier = one(['MILL', 'PAINTCO']);
      if ((await room.rows('erp_supplier_item', { item: room.idOf(item.code), supplier: room.idOf(supplier) })).length) continue;
      await room.create('purchasing', 'erp_supplier_item', { ...offer, price: Number(offer.price), item: room.idOf(item.code), supplier: room.idOf(supplier) });
      expect(model.saveSupplierItem({ ...offer, supplier })).toEqual({ ok: true });
    }

    let found = 0;
    for (let i = 0; i < 12; i++) {
      const side = one(['sales', 'purchase'] as const);
      /** A price of `null` is none, and one that is left out is not mentioned. */
      const lineOf = (): { item: string; unit: string; quantity: string; discount: string; price?: string | null } => {
        const item = one(ITEMS);
        return {
          item: item.code,
          unit: unitOf(item),
          quantity: ((below(often(70) ? 2_000 : 500_000) + 1) / 1_000).toFixed(item.decimals === 0 ? 0 : 2).replace(/^0(\.00)?$/, '1'),
          price: often(60) ? null : price(),
          discount: often(60) ? '0' : (below(10_001) / 100).toFixed(2),
        };
      };
      const lines = Array.from({ length: 1 + below(5) }, lineOf);
      const order = { currency: one(CURRENCIES), date: day(-below(12)) };
      const partner = side === 'sales' ? one(['NORTH', 'SOUTH']) : one(['MILL', 'PAINTCO']);
      const { id, lines: ids } = await room.draftOrder(side, {
        with: partner, currency: order.currency, order_date: order.date,
        lines: lines.map((line) => ({ ...line, quantity: Number(line.quantity), price: line.price == null ? null : Number(line.price), discount: Number(line.discount) })),
      });
      const saveInModel = () => model.saveOrder({
        id: `${i}`, kind: side, partner, ...order,
        lines: lines.map((line, n) => ({ line: saved ? n + 1 : undefined, ...line, ...(line.item === 'ASSEMBLY' ? {} : { warehouse: 'MAIN' }) })),
      });
      let saved = false;
      const compare = async (when: string) => {
        expect(saveInModel(), when).toEqual({ ok: true });
        saved = true;
        const expected = model.order(`${i}`);
        const rows = (await room.rows(`erp_${side}_order_line`, { [`${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number);
        found += expected.lines.filter((line, n) => lines[n].price == null && line.price !== null).length;
        const plain = (value: unknown) => (value == null ? null : Number(value));
        expect(rows.map((row) => [plain(row.price), plain(row.amount)]), `${when} ${JSON.stringify({ side, partner, order, lines })}`).toEqual(expected.lines.map((line) => [plain(line.price), plain(line.amount)]));
        expect(plain((await room.rows(`erp_${side}_order`, { id }))[0].total), when).toBe(plain(expected.total));
      };
      await compare(`seed ${seed}, order ${i}, new`);

      // Somebody changes a line: another quantity, item or unit, with or without a price of its own.
      const n = below(lines.length);
      const { price: entered, ...other } = lineOf();
      for (const line of lines) delete line.price;
      Object.assign(lines[n], often(50) ? other : { quantity: other.quantity }, entered === null ? {} : { price: entered });
      const { item, quantity, discount, price: own, unit } = lines[n];
      expect(await room.call(side === 'sales' ? 'sales' : 'purchasing', 'PATCH', `/data/erp_${side}_order_line/${ids[n]}`, {
        item: room.idOf(item), unit, quantity: Number(quantity), discount: Number(discount),
        ...(own ? { price: Number(own) } : {}), warehouse: item === 'ASSEMBLY' ? null : room.idOf('MAIN'),
      })).toMatchObject({ ok: true });
      await compare(`seed ${seed}, order ${i}, changed`);
    }
    expect(found, 'how often a price was looked up and found').toBeGreaterThan(10);
  });
});
