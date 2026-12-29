import assert from 'node:assert/strict';
import { openCosting } from '../costs/costing-room';
import { runCosts } from '../costs/costs-office';
import { day, UNITS, type Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import type { LineOf, Stockroom } from '../movements/stockroom';

/** The further items of part 7D of docs/stages/07/examples.md, and three that single examples name: CHAIR, OLD, and TIN, glue without batches. */
const ITEMS = {
  EMPTY: { name: 'Empty bottle' }, SECOND: { name: 'Desk, second quality' }, NEW: { name: 'Desk, new code' }, OLD: { name: 'Desk, old code' }, CHAIR: { name: 'Chair' }, LARGE: { name: 'Large board' }, SMALL: { name: 'Small board' },
  GLUEB: { name: 'Glue in a bottle', batch_tracked: true }, TIN: { name: 'Glue in a tin', base_unit: UNITS.kilogram, decimals: 3 },
};
type By = Role | User;
/** `'10 DESK'`, or with what else stands on the line: `['5 GLUE', { batch: 'G1' }]`. */
export type Goods = string | [string, Record<string, unknown>];
export interface ConversionOf { date?: string; share_by?: 'quantity' | 'shares'; compare_in?: string; [field: string]: unknown }

type Room = Pick<Stockroom, 'create' | 'call' | 'rows' | 'idOf' | 'know' | 'codeOf'>;
export const converting = (room: Room) => {
  const press = (action: string, id: string, by: By, params: Record<string, unknown> = {}) => room.call(by, 'POST', `/actions/erp_conversion/${action}/${id}`, { params });
  const lineOf = (goods: Goods, side: 'out' | 'in') => {
    const [text, { batch, ...more }] = typeof goods === 'string' ? [goods, {} as Record<string, unknown>] : goods;
    const [quantity, item] = text.split(' ');
    return { side, item: room.idOf(item), quantity: Number(quantity), ...(batch ? { batch: room.idOf(String(batch)) } : {}), ...more };
  };
  const acts = {
    async furtherItems() {
      for (const [code, item] of Object.entries(ITEMS)) room.know(code, (await room.create('masterData', 'erp_item', { code, base_unit: UNITS.piece, decimals: 0, batch_tracked: false, ...item })).id);
      await room.create('masterData', 'erp_item_unit', { item: room.idOf('GLUEB'), unit: UNITS.kilogram, base_units_per_unit: 2 });
    },
    lineOf,
    /** A draft with its lines, those that go out first. */
    async drafted(out: Goods[], into: Goods[], { date, ...values }: ConversionOf = {}, by: By = 'clerk') {
      const { id, conversion_number } = await room.create(by, 'erp_conversion', { warehouse: room.idOf('MAIN'), ...(date && { conversion_date: date }), ...values });
      for (const line of [...out.map((goods) => lineOf(goods, 'out')), ...into.map((goods) => lineOf(goods, 'in'))]) await room.create(by, 'erp_conversion_line', { conversion: id, ...line });
      return { id: id as string, number: conversion_number as string };
    },
    postConversion: ({ id }: { id: string }, by: By = 'clerk') => press('erp_post_conversion', id, by),
    /** Saves a draft and posts it, and answers what Post answered. */
    async tried(out: Goods[], into: Goods[], values?: ConversionOf, by: By = 'clerk') {
      return acts.postConversion(await acts.drafted(out, into, values, by), by);
    },
    /** The same, and fails the test when it is refused. */
    async converted(out: Goods[], into: Goods[], values?: ConversionOf, by: By = 'clerk') {
      const draft = await acts.drafted(out, into, values, by);
      const answer = await acts.postConversion(draft, by);
      assert.ok(answer.ok, `${answer.status} ${answer.code} ${answer.message}`);
      return draft;
    },
    reverse: ({ id }: { id: string }, conversion_date?: string, by: By = 'manager') => press('erp_reverse_conversion', id, by, conversion_date ? { conversion_date } : {}),
    async undone(conversion: { id: string }, date?: string) {
      const answer = await acts.reverse(conversion, date);
      assert.ok(answer.ok, `${answer.status} ${answer.code} ${answer.message}`);
      return answer.data as { id: string; conversion_number: string };
    },
    pressed: press,
    conversion: async ({ id }: { id: string }) => (await room.rows('erp_conversion', { id }))[0],
    conversionLines: async ({ id }: { id: string }) => (await room.rows('erp_conversion_line', { conversion: id })).sort((a, b) => a.line_number - b.line_number),
    worthWindow: ({ id }: { id: string }, by: By = 'manager') => press('erp_what_a_conversion_is_worth', id, by),
    costsReport: (params: Record<string, unknown> = {}, by: By = 'manager') => room.call(by, 'POST', '/actions/erp_conversion/erp_conversion_costs', { params }),
  };
  return acts;
};

const dateOf = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
const cents = (amount: number) => Math.round(amount * 100) / 100 + 0;
/** In this process, with the costing job. */
export const openConversions = async () => {
  const costing = await openCosting();
  const room = { ...costing, ...converting(costing) };
  await room.start();
  await room.currency('USD');
  await room.furtherItems();
  return {
    ...room,
    /** Everything that is new is valued, some minutes after it was posted, so that a later run begins at what is new to it. A run must not fail. */
    async valued() {
      await room.earlier(5);
      assert.equal(await room.run(), undefined);
    },
    /** The batches that conversions made have a number that a test may ask for. */
    async knowBatches() {
      for (const { id, batch_number } of await room.rows('erp_batch')) room.know(batch_number, id);
    },
    /**
     * *For the test kit* of part 7D: a posted conversion has rows on both sides and one for each line, a reversal the opposite of each; what came in is worth what went out; no item without stock has a value; and no
     * batch that came in expires after one that went out with it.
     */
    async conversionsOutOfBalance() {
      const wrong: string[] = [];
      const ledger = await room.rows('erp_stock_ledger', { source_object: 'erp_conversion' });
      const batches = new Map((await room.rows('erp_batch')).map((batch) => [batch.id, batch]));
      for (const { id, status, conversion_number, reverses } of await room.rows('erp_conversion')) {
        const own = ledger.filter((row) => row.source_record === id);
        if (status === 'draft') { if (own.length) wrong.push(`${conversion_number} is a draft with stock`); continue; }
        const lines = await room.rows('erp_conversion_line', { conversion: id });
        const signed = (side: string) => ((side === 'in') === (status !== 'reversal') ? 1 : -1);
        const said = lines.map(({ line_number, side, base_quantity }) => `${line_number} ${signed(side) * Number(base_quantity)}`).sort();
        const moved = own.map(({ source_line_number, quantity }) => `${source_line_number} ${Number(quantity)}`).sort();
        if (JSON.stringify(said) !== JSON.stringify(moved) || new Set(lines.map(({ side }) => side)).size !== 2) wrong.push(`${conversion_number} says ${said}, and moved ${moved}`);
        if (reverses) for (const { source_line_number, quantity } of ledger.filter((row) => row.source_record === reverses))
          if (Number(own.find((row) => row.source_line_number === source_line_number)?.quantity) !== -Number(quantity)) wrong.push(`${conversion_number} does not reverse line ${source_line_number}`);
        const expiries = (side: string) => lines.filter((line) => line.side === side && line.batch).map(({ batch }) => batches.get(batch)?.expires_on).map((on) => (on ? dateOf(on) : '9999'));
        const earliest = expiries('out').sort()[0] ?? '9999';
        if (status === 'posted' && expiries('in').some((on) => on > earliest)) wrong.push(`${conversion_number} brought in a batch that expires after what went out`);
      }
      // Once all of it is valued: what came in is worth what went out, to within a cent for each item of a ring, but for a ring of which nothing is left.
      const worth = new Map<string, number>();
      for (const { stock_ledger, kind, amount } of await room.rows('erp_value_ledger')) if (kind !== 'added') worth.set(stock_ledger, (worth.get(stock_ledger) ?? 0) + Number(amount));
      for (const { id, status, conversion_number } of await room.rows('erp_conversion', { status: 'posted' })) {
        const own = ledger.filter((row) => row.source_record === id);
        if (status !== 'posted' || !own.every((row) => worth.has(row.id))) continue;
        const came = cents(own.filter(({ quantity }) => Number(quantity) > 0).reduce((sum, row) => sum + worth.get(row.id)!, 0));
        const off = cents(own.reduce((sum, row) => sum + worth.get(row.id)!, 0));
        if (!came && off && 'not_known' in (await room.worthWindow({ id })).data) continue; // a ring of which nothing is left
        if (Math.abs(off) > 0.01 * own.length) wrong.push(`${conversion_number} brought in ${came}, which is ${off} more than went out`);
      }
      for (const [code, { quantity, value }] of await room.itemCosts()) if (!Number(quantity) && Number(value)) wrong.push(`${code} is gone, and worth ${value}`);
      return wrong;
    },
    /** By item, what there is and what it is worth: `{ DESK: [4, 400] }`. */
    async stock(...codes: string[]) {
      const costs = await room.itemCosts();
      return Object.fromEntries(codes.map((code) => [code, [Number(costs.get(code)?.quantity ?? 0), Number(costs.get(code)?.value ?? 0)]]));
    },
    /** What a conversion is worth on a day: what went out, and each line that came in, added costs left out. */
    async worthOf({ id }: { id: string }, on = day(0)): Promise<[number, number[]]> {
      const rows = (await room.rows('erp_stock_ledger', { source_record: id })).sort((a, b) => a.source_line_number - b.source_line_number);
      const values = await room.rows('erp_value_ledger');
      const worth = (ledger: string) => cents(values.filter((row) => row.stock_ledger === ledger && row.kind !== 'added' && dateOf(row.value_date) <= on).reduce((sum, { amount }) => sum + Number(amount), 0));
      return [cents(-rows.filter(({ quantity }) => Number(quantity) < 0).reduce((sum, row) => sum + worth(row.id), 0)), rows.filter(({ quantity }) => Number(quantity) > 0).map((row) => worth(row.id))];
    },
    /** *Costs missing*: the items. */
    withoutCost: async () => [...(await room.itemCosts())].filter(([, cost]) => cost.cost_missing).map(([code]) => code).sort(),
    /** The cause *conversions* of the month in figures, of what is dated on these days. */
    async conversionsInFigures(from: string, through = from) {
      const ledger = new Map((await room.rows('erp_stock_ledger', { reason: 'converted' })).map((row) => [row.id, row]));
      return cents((await room.rows('erp_value_ledger')).filter((row) => ledger.has(row.stock_ledger) && row.kind !== 'added' && dateOf(row.value_date) >= from && dateOf(row.value_date) <= through).reduce((sum, { amount }) => sum + Number(amount), 0));
    },
    /** "Received at": with the reason purchase and without an order. */
    bought: (item: string, quantity: number, unit_cost?: number, { date, ...line }: Partial<LineOf> & { date?: string } = {}) =>
      room.receive('MAIN', [{ item, quantity, ...(unit_cost === undefined ? {} : { unit_cost }), ...line }], date ? { date } : {}),
    sale: (item: string, quantity: number, date?: string) => room.issue('MAIN', [{ item, quantity }], date ? { date } : {}),
    reversedMovement: async ({ id }: { id: string }, movement_date?: string) => {
      const answer = await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: movement_date ? { movement_date } : {} });
      assert.ok(answer.ok, `${answer.status} ${answer.code} ${answer.message}`);
    },
  };
};
export type Conversionroom = Awaited<ReturnType<typeof openConversions>>;

/** In the built app on PostgreSQL, for what several people do at once. */
export const runConversions = async () => {
  const running = await runCosts();
  const room = { ...running, ...converting(running) };
  await room.furtherItems();
  return room;
};
export { day, UNITS };
