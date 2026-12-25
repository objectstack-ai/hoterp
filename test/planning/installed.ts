import assert from 'node:assert/strict';
import { vi } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { goods } from '../orders/goods/acts';
import { orderroom } from '../orders/orderroom';
import { requesting } from '../requests/acts';
import type { LineOf } from '../movements/stockroom';
import { openPlanner } from './planner';

type Row = Record<string, any>;
type Values = Record<string, unknown>;
type Line = LineOf & { price?: number | null; warehouse?: string | null };

/** The day of the examples, on which `begin` starts the clock at noon, and the days around it. */
export const T = (days = 0) => day(days - passed);
let passed = 0;
const nameOf = (value: unknown) => {
  if (value == null) return 'never';
  const days = Math.round((Date.parse(String(value instanceof Date ? value.toISOString() : value).slice(0, 10)) - Date.parse(T())) / 864e5);
  return days ? `T${days > 0 ? '+' : ''}${days}` : 'T';
};

/** The bills of the examples: `[item, quantity, waste in %, how it is taken]`. */
type Materials = [item: string, quantity: number, waste?: number, how?: 'when_reported' | 'by_hand'][];
export const DESK: Materials = [['TOP', 1], ['LEG', 4], ['SCREW', 16, 5], ['GLUE', 0.05, 0, 'by_hand']];
export const TOP: Materials = [['BOARD', 2]];
const NOTHING_SET = { active: true, days_to_get_it: 0, smallest_order: null, in_multiples_of: null, days_together: 0 };

/**
 * The installed app with the plan as customers have it, in the words of docs/stages/05/examples.md: documents are entered and confirmed by the people whose work it is, *Calculate* is pressed,
 * the job works the run, and `said` answers what the lists of the plan then hold. A document is known by the name that the test gives it, and its lines are 'S1/1', 'S1/2'.
 */
export const openInstalled = async () => {
  const planner = await openPlanner({}, { whole: true });
  const room = { ...planner, ...orderroom(planner) };
  const requests = requesting(room);
  const { delivered, received } = goods(room);
  let names = new Map<string, string>();
  let ids = new Map<string, string>();
  const named = (name: string, id: string) => {
    names.set(id, name);
    ids.set(name, id);
    return id;
  };
  const good = async (answer: Promise<{ ok: boolean; code?: string; message?: string; data?: any }>) => {
    const { ok, code, message, data } = await answer;
    assert.ok(ok, `${code} ${message}`);
    return data?.result ?? data;
  };
  const idOf = (name: string) => ids.get(name) ?? assert.fail(`Nothing is called ${name}`);
  const nameOfId = (id: unknown) => names.get(String(id)) ?? assert.fail(`Nothing is known of ${id}`);

  const app = {
    good,
    delivered,
    received,
    of: idOf,
    named,
    /**
     * Every example starts here: nothing is there, MAIN is the main warehouse, and it is noon on T. That is today, or so many days `ago` for an example that goes on for longer: the people of
     * the examples are signed in for seven days from today.
     */
    async begin({ ago = 0 } = {}) {
      vi.useRealTimers();
      passed = 0;
      vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(`${day(-ago)}T12:00:00Z`) });
      names = new Map();
      ids = new Map();
      await room.empty();
    },
    /** Goes to another day, forward or back. */
    on(days: number) {
      vi.setSystemTime(Date.now() + (days - passed) * 864e5);
      passed = days;
    },
    /** An item planned by need, which is made there once and stays. */
    async planned(code: string, values: Values) {
      if (!(await room.rows('erp_item', { code })).length) await room.newItem(code, values);
      await good(room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { planned_by: 'need', get_it_by: 'buying', ...NOTHING_SET, ...values }));
    },
    pin: (values: Values = {}) => app.planned('PIN', { days_to_get_it: 5, ...values }),
    async bill(item: string, materials: Materials, { makes = 1 } = {}) {
      const { id } = await room.draftBill({ item, makes, lines: materials.map(([material, quantity, waste_percent = 0, how_taken = 'when_reported']) => ({ item: material, quantity, waste_percent, how_taken })) });
      await good(room.press('erp_bill_of_materials', 'erp_activate_bill', id, 'production'));
      return id;
    },
    minimum: async (item: string, minimum: number, warehouse = 'MAIN') => void (await requests.level(item, minimum, minimum * 10, warehouse)),
    /** *Items for planning* and the two bills. */
    async desks() {
      const buying = (days_to_get_it: number, in_multiples_of: number) => ({ days_to_get_it, in_multiples_of });
      await app.planned('DESK', { get_it_by: 'making', days_to_get_it: 2 });
      await app.planned('TOP', { get_it_by: 'making', days_to_get_it: 3 });
      for (const [code, values] of Object.entries({ LEG: buying(10, 50), SCREW: buying(5, 200), GLUE: buying(4, 2.5), BOARD: buying(7, 10) })) await app.planned(code, values);
      await app.minimum('SCREW', 100);
      await app.bill('DESK', DESK);
      await app.bill('TOP', TOP);
    },
    /** Goods come in without an order. GLUE is of batch L1, which expires on T+300. */
    async holds(stock: Record<string, number>, warehouse = 'MAIN') {
      if (stock.GLUE && !(await room.rows('erp_batch', { batch_number: 'L1' })).length) await room.batch('GLUE', 'L1', T(300));
      await room.receive(warehouse, Object.entries(stock).map(([item, quantity]) => ({ item, quantity, ...(item === 'GLUE' ? { batch: 'L1' } : {}) })));
    },
    usualStock: () => app.holds({ DESK: 4, TOP: 10, LEG: 40, SCREW: 500, GLUE: 1, BOARD: 15 }),

    async draftSale(name: string, lines: Line[], more: Values = {}) {
      const order = await room.draftOrder('sales', { with: 'NORTH', lines, ...more });
      order.lines.forEach((id, i) => named(`${name}/${i + 1}`, id));
      return named(name, order.id);
    },
    /** A sales order that is confirmed and reserves then. */
    async sold(name: string, lines: Line[], more: Values = {}) {
      const id = await app.draftSale(name, lines, more);
      await good(room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales'));
    },
    /** 'PIN needs 4 on T+10', one order for each, by hand. */
    async needs(...needs: [quantity: number, day: number][]) {
      for (const [i, [quantity, on]] of needs.entries()) await app.sold(`S${i + 1}`, [{ item: 'PIN', quantity, promised_on: T(on) }]);
    },
    async draftPurchase(name: string, lines: Line[], more: Values = {}) {
      const order = await room.draftOrder('purchase', { with: 'MILL', lines, ...more });
      order.lines.forEach((id, i) => named(`${name}/${i + 1}`, id));
      return named(name, order.id);
    },
    async bought(name: string, lines: Line[], more: Values = {}) {
      const id = await app.draftPurchase(name, lines, more);
      await good(room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'purchasing'));
    },
    async asked(name: string, lines: Parameters<typeof requests.wanted>[0], { submitted = true } = {}) {
      const request = await requests.wanted(lines);
      request.lines.forEach((id, i) => named(`${name}/${i + 1}`, id));
      named(name, request.id);
      if (submitted) await requests.asks('submit', request.id);
    },
    /** A work order from MAIN into MAIN, with the materials of its bill or those that are given: `[item, quantity, warehouse]`, issued by hand. */
    async works(name: string, product: string, quantity: number, { released = true, materials = [], ...more }: { released?: boolean; materials?: [item: string, each: number, warehouse?: string][]; [field: string]: unknown } = {}) {
      const { id } = await room.draftWorkOrder({ product, quantity, ...more });
      for (const [item, base_quantity, warehouse] of materials)
        await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity, how_taken: 'by_hand', ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}) });
      const lines = (await room.rows('erp_work_order_material', { work_order: id })).sort((a, b) => a.line_number - b.line_number);
      lines.forEach((line, i) => named(`${name}/${i + 1}`, line.id));
      if (released) await good(room.press('erp_work_order', 'erp_release_work_order', id, 'production'));
      return named(name, id);
    },
    does: (object: string, action: string, name: string, by: Parameters<typeof room.press>[3], params: Values = {}) => good(room.press(object, action, idOf(name), by, params)),

    /** *Calculate*, the run, and what the lists then say. */
    async plans() {
      await room.plan();
      return app.said();
    },
    async said() {
      const byCode = (a: Row, b: Row) => (a.item_code < b.item_code ? -1 : a.item_code > b.item_code ? 1 : 0);
      const at = (row: Row, field: string) => String(row[field] instanceof Date ? row[field].toISOString() : row[field]);
      const suggestions = (await room.rows('erp_suggestion')).sort((a, b) => byCode(a, b) || (at(a, 'needed_on') < at(b, 'needed_on') ? -1 : 1));
      const planned = (await room.rows('erp_plan_item')).sort(byCode);
      const place = (row: Row) => (room.codeOf(row.warehouse) === 'MAIN' ? '' : ` in ${room.codeOf(row.warehouse)}`);
      return {
        rows: suggestions,
        /** 'make 26 DESK for T+20 on T+18': the kind, the quantity, *needed on* and *start on* or *order on*. */
        suggested: suggestions.map((one) => `${one.kind} ${Number(one.quantity)} ${one.item_code} for ${nameOf(one.needed_on)} on ${nameOf(one.start_on)}${place(one)}`),
        ready: suggestions.map((one) => (one.waits_for ? `${one.item_code} waits for ${one.waits_for}` : `${one.item_code} ready ${nameOf(one.ready_on)}${one.late_by == null ? '' : `, late by ${Number(one.late_by)}`}`)),
        /** 'P1/1 needed_earlier T+10' or 'P1/1 less_needed 30'. Those that somebody has seen are not in the list. */
        messages: (await room.rows('erp_plan_message')).filter(({ seen_at }) => !seen_at).map(({ kind, purchase_order_line, purchase_request_line, work_order, wanted_on, wanted_quantity }) =>
          [nameOfId(purchase_order_line ?? purchase_request_line ?? work_order), kind, ...(wanted_on ? [nameOf(wanted_on)] : []), ...(wanted_quantity == null ? [] : [Number(wanted_quantity)])].join(' ')).sort(),
        /** '10 DESK of S1/1, T+6, possible T+12'. */
        late: (await room.rows('erp_plan_late_line')).map((line) =>
          `${Number(line.quantity)} ${room.codeOf(line.item)} of ${nameOfId(line.sales_order_line)}, ${nameOf(line.day)}, ${line.waits_for ? `waits for ${line.waits_for}` : `possible ${nameOf(line.possible_on)}`}`).sort(),
        cover: Object.fromEntries(planned.map((row) => [row.item_code + place(row), Number(row.cover)])),
        problems: planned.filter(({ problem }) => problem).map((row) => `${row.item_code}: ${row.problem}`),
      };
    },
  };
  return { ...room, ...requests, ...app };
};
export type Installed = Awaited<ReturnType<typeof openInstalled>>;
export { UNITS };
