import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { createModel } from '../oracle/model';
import { confirming } from '../orders/confirming/acts';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';

/**
 * Rules 53 and 61 against the second calculation (test/oracle): orders with several rates, discounts and currencies as chance makes them, entered in the app and in the model. After every
 * step the rates of the lines, tax, total with tax and deposit are compared. A failure names its seed: run it alone with `TAX_SEED=7`, or several with `TAX_SEED=7,8`.
 */
const SEEDS = process.env.TAX_SEED ? process.env.TAX_SEED.split(',').map(Number) : [1, 2, 3, 4];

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
const ITEMS = ['DESK', 'SCREW', 'OIL'] as const;
const UNIT_OF: Record<string, string> = { DESK: UNITS.piece, SCREW: UNITS.piece, OIL: UNITS.litre };
const PARTIES = { sales: ['NORTH', 'SOUTH'], purchase: ['MILL', 'PAINTCO'] } as const;
const plain = (value: unknown) => (value == null ? null : Number(value));

describe('The tax of orders is that of the second calculation', () => {
  let office: AccountsOffice;
  let acts: ReturnType<typeof confirming>;
  beforeAll(async () => {
    office = await openAccountsOffice();
    acts = confirming(office);
  });
  afterAll(() => office?.close());

  it.each(SEEDS)('seed %i', { timeout: 180_000 }, async (seed) => {
    await office.empty();
    // Confirm keeps what goods in another currency are expected to cost, and so asks for its rate.
    for (const currency of ['EUR', 'JPY', 'KWD']) await office.exchange(currency, 1, '2020-01-01');
    const { below, one, often } = chance(seed);
    const model = createModel({ billing: true });
    const RATES = ['A', 'B', 'C', 'D'];
    const percent = () => one(['0', '20', '7.25', '10', '19', (below(100_001) / 1000).toFixed(3)]);
    for (const code of RATES) {
      const given = percent();
      await office.rate(Number(given), code);
      expect(model.money.saveTaxRate({ code, percent: given })).toEqual({ ok: true });
    }
    const maybe = () => (often(50) ? one(RATES) : undefined);
    const own = new Map<string, string | undefined>([...ITEMS, ...PARTIES.sales, ...PARTIES.purchase].map((code) => [code, maybe()]));
    const write = (object: string, code: string) => office.write(object, { id: office.idOf(code), tax_rate: own.get(code) ? office.idOf(own.get(code)!) : null });
    for (const [code, decimals] of [['DESK', 0], ['SCREW', 0], ['OIL', 3]] as const) {
      await write('erp_item', code);
      model.saveItem({ code, unit: UNIT_OF[code], decimals, taxRate: own.get(code) });
    }
    model.saveWarehouse('MAIN');
    for (const code of PARTIES.sales) (await write('erp_customer', code), model.saveCustomer({ code, taxRate: own.get(code) }));
    for (const code of PARTIES.purchase) (await write('erp_supplier', code), model.saveSupplier({ code, taxRate: own.get(code) }));
    const names = new Map(RATES.map((code) => [office.idOf(code), code]));

    for (let i = 0; i < 6; i++) {
      const side = one(['sales', 'purchase'] as const);
      const by = side === 'sales' ? 'sales' : 'purchasing';
      const [object, party] = [`erp_${side}_order`, side === 'sales' ? 'customer' : 'supplier'];
      interface Line { id?: string; line?: number; item: string; quantity: string; price: string; discount: string; taxRate?: string | null }
      const lineOf = (): Line => ({
        item: one(ITEMS), quantity: `${1 + below(often(70) ? 20 : 5000)}`, price: (below(often(60) ? 100_000 : 100_000_000) / 100_000).toFixed(below(6)),
        discount: often(60) ? '0' : (below(10_001) / 100).toFixed(2), ...(often(40) ? { taxRate: often(25) ? null : one(RATES) } : {}),
      });
      const order = { partner: one(PARTIES[side]) as string, currency: one(['USD', 'USD', 'EUR', 'JPY', 'KWD']), ...(side === 'sales' && often(50) ? { deposit: (below(10_001) / 100).toFixed(2) } : {}) };
      const lines: Line[] = [];
      const { id } = await office.draftOrder(side, { with: order.partner, currency: order.currency, ...(order.deposit ? { deposit_percent: Number(order.deposit) } : {}), lines: [] });
      const inApp = ({ item, quantity, price, discount, taxRate }: Line) => ({
        item: office.idOf(item), quantity: Number(quantity), price: Number(price), discount: Number(discount), warehouse: office.idOf('MAIN'), unit: UNIT_OF[item],
        // On a new line an empty rate is one that is to be found, because a form sends it so. It can be emptied once the line is there.
        ...(taxRate === undefined ? {} : { tax_rate: taxRate && office.idOf(taxRate) }),
      });
      const say = async (method: 'POST' | 'PATCH' | 'DELETE', path: string, values?: Record<string, unknown>) => {
        const answer = await office.call(by, method, `/data/${path}`, values);
        expect(answer, JSON.stringify([path, values, answer])).toMatchObject({ ok: true });
        return answer.data;
      };
      const add = async () => {
        const line = lineOf();
        const saved = await say('POST', `${object}_line`, { [`${side}_order`]: id, ...inApp(line) });
        lines.push({ ...line, id: (saved.record ?? saved).id as string, line: undefined });
      };
      const compare = async (when: string) => {
        expect(model.saveOrder({ id: `${i}`, kind: side, ...order, lines: lines.map(({ id: _, ...line }) => ({ ...line, unit: UNIT_OF[line.item], warehouse: 'MAIN' })) }), when).toEqual({ ok: true });
        const wanted = model.order(`${i}`);
        // Numbers are given for good, on both sides. What was entered counts once.
        wanted.lines.forEach(({ line }: { line: number }, at: number) => { lines[at].line = line; delete lines[at].taxRate; });
        const rows = (await office.rows(`${object}_line`, { [`${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number);
        const about = `${when} ${JSON.stringify({ side, order, lines })}`;
        expect(rows.map((row) => [plain(row.amount), row.tax_rate ? names.get(row.tax_rate) : null]), about).toEqual(wanted.lines.map((line: any) => [plain(line.amount), line.taxRate ?? null]));
        const head = await acts.head(side, { id });
        const sums = model.money.orderTotals(`${i}`);
        expect([head.total, head.tax, head.total_with_tax, head.deposit_amount].map(plain), about).toEqual([wanted.total, sums.tax, sums.total, sums.deposit].map(plain));
      };
      for (let n = 1 + below(4); n > 0; n--) await add();
      await compare(`seed ${seed}, order ${i}, new`);

      for (let step = 0; step < 5; step++) {
        const what = one(['line', 'line', 'add', 'remove', 'partner', 'percentage', 'confirm'] as const);
        const at = below(lines.length);
        if (what === 'add') await add();
        else if (what === 'remove' && lines.length > 1) {
          await say('DELETE', `${object}_line/${lines[at].id}`);
          lines.splice(at, 1);
        } else if (what === 'partner') {
          order.partner = PARTIES[side][order.partner === PARTIES[side][0] ? 1 : 0];
          await say('PATCH', `${object}/${id}`, { [party]: office.idOf(order.partner) });
        } else if (what === 'percentage') {
          const [code, given] = [one(RATES), percent()];
          const answer = await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(code)}`, { percentage: Number(given) });
          expect(answer.ok, `${code} to ${given}`).toBe(model.money.saveTaxRate({ code, percent: given }).ok);
          await say('PATCH', `${object}/${id}`, { note: `${code} is ${given}` });
        } else if (what === 'confirm') {
          await compare(`seed ${seed}, order ${i}, before ${step}`);
          await acts.did(side, 'confirm', { id });
          expect(model.confirm(`${i}`)).toMatchObject({ ok: true });
          await compareConfirmed();
          break;
        } else {
          const [stored] = await office.rows(`${object}_line`, { id: lines[at].id });
          let changed = lineOf();
          while (Number(changed.price) === Number(stored.price)) changed = lineOf();
          // Beside another item, a price or a rate that comes along as it was is none that somebody entered: a form sends every field.
          if ('taxRate' in changed && (changed.taxRate ?? undefined) === names.get(stored.tax_rate)) delete changed.taxRate;
          Object.assign(lines[at], changed);
          await say('PATCH', `${object}_line/${lines[at].id}`, inApp(changed));
        }
        await compare(`seed ${seed}, order ${i}, step ${step}: ${what}`);
      }
      async function compareConfirmed() {
        const head = await acts.head(side, { id });
        const sums = model.money.orderTotals(`${i}`);
        expect([head.tax, head.total_with_tax, head.deposit_amount].map(plain), `seed ${seed}, order ${i}, confirmed`).toEqual([sums.tax, sums.total, sums.deposit].map(plain));
      }
    }
  });
});
