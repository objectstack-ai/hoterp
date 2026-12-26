import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { openGoods, runGoods, type Goodsroom } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';

type Room = Pick<Goodsroom, 'create' | 'idOf' | 'know' | 'rows' | 'codeOf' | 'press' | 'call' | 'postGoods'>;
const day = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** What the tests of costs say on top of the room of receipts and deliveries: rates, value rows, and orders that change after they were confirmed. */
export const costsOffice = (room: Room) => {
  const well = (answer: { ok: boolean; status: number; code?: string; message?: string }) => assert.ok(answer.ok, `${answer.status} ${answer.code} ${answer.message}`);
  const office = {
    ...returning(room),
    /** One USD buys so much of the currency from a day on. */
    exchange: (currency: string, rate: number, effective_date: string) => room.create('accountsManager', 'sys_exchange_rate', { currency, rate, effective_date }),
    async holz() {
      room.know('HOLZ', (await room.create('masterData', 'erp_supplier', { code: 'HOLZ', name: 'Holz', currency: 'EUR' })).id);
    },
    async taxedAsCost(percentage: number) {
      return (await room.create('accountsManager', 'erp_tax_rate', { name: `${percentage} percent, a cost`, percentage, counts_as_cost: true })).id as string;
    },
    confirmOrder: (order: { id: string }, by: Role | User = 'purchasing') => room.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, by),
    /** Reopens an order, changes one of its lines, and confirms it again. */
    async confirmedAgain(order: { id: string }, line: string, values: Record<string, unknown> = {}) {
      well(await room.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing'));
      if (Object.keys(values).length) well(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${line}`, values));
      well(await office.confirmOrder(order));
    },
    /** What each ledger row got, in the order in which it was posted and dated: `['PR-000001', '2026-01-31', 1000, 'expected']`. The first is the document that moved the goods. */
    async valueRows() {
      const ledger = new Map((await room.rows('erp_stock_ledger')).map((row) => [row.id, row]));
      return (await room.rows('erp_value_ledger'))
        .sort((a, b) => Number(new Date(a.posted_at)) - Number(new Date(b.posted_at)) || (day(a.value_date) < day(b.value_date) ? -1 : 1) || Number(a.source_line_number) - Number(b.source_line_number))
        .map((row) => [ledger.get(row.stock_ledger)!.source_document_number, day(row.value_date), Number(row.amount), row.expected ? 'expected' : 'final']);
    },
    /** A draft cost entry with these lines. */
    async entered(values: Record<string, unknown>, lines: Record<string, unknown>[], by: Role = values.kind === 'set_cost' ? 'manager' : 'accounts') {
      const { id, entry_number } = await room.create(by, 'erp_cost_entry', values);
      for (const line of lines) await room.create(by, 'erp_cost_entry_line', { cost_entry: id, ...line });
      return { id: id as string, number: entry_number as string };
    },
    postEntry: (entry: { id: string }, by: Role | User = 'accounts') => room.press('erp_cost_entry', 'erp_post_cost_entry', entry.id, by),
    reverseEntry: (entry: { id: string }, entry_date?: string) => room.press('erp_cost_entry', 'erp_reverse_cost_entry', entry.id, 'accountsManager', entry_date ? { entry_date } : {}),
    shares: async (entry: { id: string }) => (await room.rows('erp_cost_entry_line', { cost_entry: entry.id })).sort((a, b) => a.line_number - b.line_number).map(({ share }) => (share == null ? null : Number(share))),
    async orderCosts(line: string) {
      return (await room.rows('erp_purchase_order_cost', { purchase_order_line: line }))
        .sort((a, b) => Number(new Date(a.confirmed_at)) - Number(new Date(b.confirmed_at)))
        .map(({ valid_from, amount, currency, ordered_quantity, exchange_rate }) => [day(valid_from), amount == null ? null : Number(amount), currency, Number(ordered_quantity), Number(exchange_rate)]);
    },
    /** What holds after every test: each row of the kind *price* is of a movement that brought goods in, dated on its day or later, and says of which item, unit and day that was. */
    async valuesAddUp() {
      const ledger = new Map((await room.rows('erp_stock_ledger')).map((row) => [row.id, row]));
      const reversed = new Set([...ledger.values()].map(({ reverses }) => reverses));
      const sums = new Map<string, number>();
      for (const row of await room.rows('erp_value_ledger', { kind: 'price' })) {
        const moved = ledger.get(row.stock_ledger)!;
        assert.deepEqual([row.item, row.unit, day(row.ledger_date)], [moved.item, moved.unit, day(moved.ledger_date)]);
        assert.ok(Number(moved.quantity) > 0 && !moved.reverses && day(row.value_date) >= day(moved.ledger_date), JSON.stringify(row));
        sums.set(row.stock_ledger, Math.round((sums.get(row.stock_ledger) ?? 0) * 1e5 + Number(row.quantity) * 1e5) / 1e5);
      }
      for (const [id, quantity] of sums) {
        const moved = ledger.get(id)!;
        assert.ok(reversed.has(id) ? quantity === 0 : quantity >= 0 && quantity <= Number(moved.quantity), `${moved.source_document_number} has a cost for ${quantity} of ${moved.quantity}`);
      }
    },
  };
  return office;
};

const EMPTIED = ['sys_exchange_rate'];
/** In this process, with an empty stock and USD as the currency of the company. `currency: null` leaves it without one. */
export const openCosts = async (...app: Parameters<typeof openGoods>) => {
  const room = await openGoods(...app);
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const office = {
    ...room,
    ...costsOffice(room),
    /** Beneath the app, for what a customer has from before costs were kept. */
    write: (object: string, values: Record<string, unknown>) => engine.update(object, values, system),
    remove: (object: string, where: object = { id: { $ne: '' } }) => engine.delete(object, { where, multi: true, ...system }),
    async currency(currency: string | null) {
      const set = await room.stack.raw('/api/settings/localization', {
        method: 'PUT', headers: { authorization: `Bearer ${await room.stack.signIn()}`, 'content-type': 'application/json' }, body: JSON.stringify({ currency }),
      });
      assert.ok(set.ok, await set.text());
    },
  };
  const start = async () => {
    await room.start();
    for (const object of EMPTIED) await office.remove(object);
    await office.holz();
  };
  return { ...office, start };
};
export type Costsroom = Awaited<ReturnType<typeof openCosts>>;

/** In the built app on PostgreSQL, for what several people do at once. */
export const runCosts = async (config?: string, currency: string | null = 'USD') => {
  const room = await runGoods(config);
  const companyCurrency = async (chosen: string) => {
    const set = await room.app.owner.call('PUT', '/../settings/localization', { currency: chosen }); // outside /api/v1
    assert.ok(set.ok, JSON.stringify(set));
  };
  if (currency) await companyCurrency(currency);
  return { ...room, ...costsOffice(room), companyCurrency };
};
