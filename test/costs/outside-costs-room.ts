import { expect } from 'vitest';
import { day } from '../fixtures/stock-company';
import { jobsIn } from '../making/work-orders/jobs';
import { workshop } from '../making/workshop';
import { openJournals } from '../money/export/journal-acts';
import { ordering } from '../outside/ordering';
import { receiving } from '../outside/receiving';
import { sender } from '../outside/sending/sender';
import { shop as shopIn, type Shop } from '../outside/shop';

type Row = Record<string, any>;
const cents = (amount: unknown) => Math.round(Number(amount ?? 0) * 100) / 100 + 0;
const dayText = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
const BRIGHT = 'Bright Coating';

/** Outside work with bills, closings and exports: *Part 5C* of docs/stages/05/examples.md. TUBE costs 2.00 there and HANGER 0.50. */
export const openOutsideCosts = async () => {
  const office = await openJournals();
  const jobs = jobsIn({ ...office, ...workshop(office as never) } as never);
  const base = { ...office, ...jobs } as unknown as typeof office & typeof jobs & Shop;
  const shop = { ...base, ...shopIn(base as never) };
  const room = { ...shop, ...ordering(shop), ...receiving(shop) };
  const { good } = shop;
  const sending = sender(shop as never);
  const acts = {
    ...room,
    /** Beneath the app. */
    remove: office.remove,
    /** Emptied, with the bill of FRAME in force and what it needs in MAIN. `coat` is what an example has otherwise about *Coat*. */
    async begin(coat: Row = {}) {
      const engine = room.stack.kernel.getService<any>('objectql');
      for (const { id, receipt_line } of await room.rows('erp_production_report')) if (receipt_line) await engine.update('erp_production_report', { id, receipt_line: null }, { context: { isSystem: true } });
      for (const { id } of await room.rows('erp_purchase_receipt_line')) await engine.update('erp_purchase_receipt_line', { id, production_report: null }, { context: { isSystem: true } });
      for (const object of ['erp_outside_cost', 'erp_production_loss', 'erp_work_order_cost']) await office.remove(object);
      await office.start();
      await shop.prepare();
      await good(shop.activate((await shop.frameBill(coat)).id));
      await office.receive('MAIN', [{ item: 'TUBE', quantity: 200, unit_cost: 2 }, { item: 'HANGER', quantity: 50, unit_cost: 0.5 }], { date: day(-40) });
      await room.run();
    },
    run: async () => expect(await office.run()).toBeUndefined(),
    /** Runs it once, and answers what it failed with. */
    failing: () => office.run(),
    /** A released work order for 20 FRAME, everything welded and sent. */
    async welded() {
      const { id } = await shop.usualOrder(20, 20);
      await sending.sent(id);
      return id;
    },
    /** 20 COATING for a work order, confirmed at this price, or at none. */
    ordered: (work: string, price: number | null = 6, quantity = 20, more: Row = {}) => room.confirmedPurchase(BRIGHT, [{ for: [work], quantity, ...(price === null ? {} : { price }), ...more }]),
    /** Without the price that the supplier asks. */
    async noPriceKnown() {
      for (const { id, item } of await room.rows('erp_supplier_item')) if (item === room.idOf('COATING')) await office.write('erp_supplier_item', { id, price: null });
    },
    packed: async (work: string, pieces: number) => ((await good(shop.report(work, 30, pieces))) as Row).report,
    billed: async (line: string, price: number, more: Row = {}) => (await office.billed(0, [{ order_line: line, quantity: 20, price }], { supplier: room.idOf(BRIGHT), ...more })),
    /** Billed in the old system: only the accounts manager posts it. */
    async settled(line: string, price: number, on = 0) {
      const bill = await office.draftPurchaseBill({ bill_date: day(on), supplier: room.idOf(BRIGHT), kind: 'settled_outside', note: 'Billed in the old system.', lines: [{ order_line: line, quantity: 20, price }] });
      await good(room.press('erp_purchase_bill', 'erp_post_purchase_bill', bill.id, 'accountsManager'));
      return bill;
    },
    /** What a work order cost by kind, and what is expected. */
    async costs(work_order: string) {
      const [cost] = await room.rows('erp_work_order_cost', { work_order }) as [Row];
      return Object.fromEntries(['material', 'outside', 'total', 'made_value', 'expected_material', 'expected_outside'].map((field) => [field, cents(cost[field])]));
    },
    says: async (work_order: string) => Boolean((await room.rows('erp_work_order_cost', { work_order }))[0]!.outside_missing),
    /** What the pieces are worth that *Pack* reported, by kind, through a day. */
    async worthOf(work_order: string, kinds = ['material', 'outside', 'work'], through = day(0)) {
      const reports = new Set((await room.rows('erp_production_report', { work_order })).map(({ id }) => id));
      const rows = (await room.rows('erp_value_ledger')).filter((row) => reports.has(row.source_record) && kinds.includes(row.kind) && dayText(row.value_date) <= through);
      return cents(rows.reduce((all, { amount }) => all + Number(amount), 0));
    },
    /** What outside work cost: expected, and billed. */
    async outside(work_order: string) {
      const rows = await room.rows('erp_outside_cost', { work_order });
      return [true, false].map((expected) => cents(rows.filter((row) => Boolean(row.expected) === expected).reduce((all, { amount }) => all + Number(amount), 0)));
    },
    /** The same by the day from which it counts. */
    async outsideByDay(work_order: string) {
      const days: Record<string, number> = {};
      for (const { value_date, amount } of await room.rows('erp_outside_cost', { work_order })) days[dayText(value_date)] = cents((days[dayText(value_date)] ?? 0) + Number(amount));
      return days;
    },
    /** The inspector rejects some of what *Coat* brought. Answers the hold. */
    async rejected(work: string, rejected: number): Promise<string> {
      const [{ id: report }] = await room.rows('erp_production_report', { operation: (await room.operation(work, 20)).id }) as [Row];
      const [{ id: inspection }] = await room.rows('erp_inspection', { source_record: report }) as [Row];
      await good(room.press('erp_inspection', 'erp_finish_inspection', inspection, 'inspector', { rejected, reason: 'work' }));
      return (await room.rows('erp_hold', { inspection }))[0]!.id;
    },
    async figures() {
      const { outside_work_not_billed, outside_work_not_received, received_not_billed, billed_not_here, suppliers } = await office.running();
      return { not_billed: Number(outside_work_not_billed), not_received: Number(outside_work_not_received), goods: [Number(received_not_billed), Number(billed_not_here)], settled_outside: Number(suppliers.settled_outside) };
    },
  };
  return acts;
};
export type OutsideCosts = Awaited<ReturnType<typeof openOutsideCosts>>;
