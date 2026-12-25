import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { holds, model } from '../oracle/bench';
import { toMake } from '../oracle/making-bench';
import type { Answer as Expected } from '../oracle/model';
import { beginOutside } from '../oracle/outside-bench';
import { OUTSIDE_ORDERS, OUTSIDE_STOCK, outsideStory, playOutside, type OutsideStep } from '../oracle/outside-story';
import type { Answer } from '../kit/app';
import { openOrdering, type Ordering } from './ordering';

/** `STORIES=20 FROM_SEED=100 pnpm vitest run test/outside/ordering-stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
/** The second calculation names a supplier in capitals. */
const SUPPLIERS: Record<string, string> = { 'BRIGHT COATING': 'Bright Coating', 'OAK WORKS': 'Oak Works' };
const n = (value: unknown) => Number(value ?? 0);
type Did = Pick<Answer, 'ok'> & Partial<Answer>;

/**
 * Random stories of work orders and purchase orders for outside work, told to the app and to the second calculation (test/oracle/README.md, *Checking work done outside*).
 * What this card is about is pressed in the app: work orders, their reports, purchase orders and *Order Outside Work*. ⛔ Sending and receiving are cards 8 and 9: whether
 * they go through says the second calculation, and what they leave is written beneath the app. So `brokenOutside`, which wants their documents, is asked there.
 */
describe('Stories of ordering outside work', () => {
  let room: Ordering;
  beforeAll(async () => {
    room = await openOrdering();
  });
  afterAll(() => room?.close());

  it.each(SEEDS)('seed %i', async (seed) => {
    await room.empty();
    await room.prepare();
    await room.good(room.activate((await room.frameBill()).id));
    await room.good(room.activate((await room.drawerBill()).id));
    await room.receive('MAIN', OUTSIDE_STOCK.map(([item, quantity]) => ({ item, quantity })));
    beginOutside();
    holds(OUTSIDE_STOCK.map(([item, quantity]) => [item, quantity]));

    /** Work orders, purchase orders, reports and receipts by the names of the story. */
    const works = new Map<string, string>();
    const purchases = new Map<string, string>();
    const reports = new Map<string, string>();
    const receipts = new Map<string, Awaited<ReturnType<Ordering['received']>>[]>();
    for (const { id, product, quantity } of OUTSIDE_ORDERS) {
      toMake(id, quantity, product);
      const order = await room.draftWorkOrder({ product, quantity });
      await room.good(room.release(order.id));
      works.set(id, order.id);
    }
    const linesOf = async (purchase: string) => (await room.rows('erp_purchase_order_line', { purchase_order: purchases.get(purchase) })).sort((a, b) => a.line_number - b.line_number);
    const purchase = async (step: { purchase: string }, press: (id: string) => Promise<Answer>): Promise<Did> => press(purchases.get(step.purchase)!);

    const tell = async (step: OutsideStep, expected: Expected): Promise<Did> => {
      switch (step.do) {
        case 'report': {
          if (!expected.ok && expected.rule === 277) return expected; // only a receipt reports outside work: card 9
          const answer = await room.report(works.get(step.order)!, step.operation, step.good, step.scrapped ? { scrapped_quantity: step.scrapped, scrap_reason: 'work' } : {});
          const [last] = (await room.rows('erp_production_report', { status: 'posted' })).filter(({ id, receipt_line }) => !receipt_line && ![...reports.values()].includes(id));
          if (answer.ok && last) reports.set(step.id, last.id);
          return answer;
        }
        case 'reverse report': {
          if (!expected.ok && expected.rule === 277) return expected;
          const answer = await room.reverse(reports.get(step.report)!);
          for (const { id } of await room.rows('erp_production_report', { reverses: reports.get(step.report) })) reports.set(step.as, id);
          return answer;
        }
        case 'order outside work': {
          const ids: string[] = [];
          for (const { order, operation } of step.ticked) ids.push((await room.operation(works.get(order)!, operation)).id);
          const answer = await room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', ids, 'purchasing');
          const made: string[] = 'made' in expected ? (expected.made as string[]) : [];
          // Where nothing is left the app refuses, and the second calculation makes no draft.
          if (answer.code === 'NO_OUTSIDE_WORK_TO_ORDER') { expect(made).toEqual([]); return { ok: true }; }
          const drafts = ((answer.data?.result ?? answer.data)?.made ?? []) as { order: string; supplier: string }[];
          expect(drafts.map(({ supplier }) => supplier).sort()).toEqual(made.map((id) => SUPPLIERS[model.order(id).partner]).sort());
          for (const id of made) {
            const { order } = drafts.find(({ supplier }) => supplier === SUPPLIERS[model.order(id).partner])!;
            purchases.set(id, (await room.rows('erp_purchase_order', { order_number: order }))[0]!.id);
          }
          return answer;
        }
        case 'write purchase order': {
          const { id } = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf(SUPPLIERS[step.supplier]), currency: 'USD' });
          const answer = await room.addLine(id, { for: [works.get(step.order), step.operation], quantity: step.quantity, scrapped_is_paid: step.paysScrap });
          if (answer.ok) purchases.set(step.id, id);
          return answer;
        }
        case 'confirm': return purchase(step, room.confirmOrder);
        case 'reopen purchase order': return purchase(step, room.reopenOrder);
        case 'close': return purchase(step, room.closeOrder);
        case 'cancel': return purchase(step, room.cancelOrder);
        case 'delete purchase order': return purchase(step, (id) => room.call('purchasing', 'DELETE', `/data/erp_purchase_order/${id}`));
        case 'reopen work order': return room.tryReopen(works.get(step.order)!);
        case 'release': return room.release(works.get(step.order)!);
        case 'finish': return room.tryFinish(works.get(step.order)!, expected.ok); // materials are issued only in the second calculation
        case 'change work order': {
          const { order, quantity, supplier } = step;
          if (quantity !== undefined) return room.call('production', 'PATCH', `/data/erp_work_order/${works.get(order)}`, { quantity });
          const [{ operation_number }] = (await room.operations(works.get(order)!)).filter(({ service }) => service);
          return room.change(works.get(order)!, operation_number, { supplier: room.idOf(SUPPLIERS[supplier!]) });
        }
        case 'receive':
          if (expected.ok) {
            const came = [];
            for (const line of step.lines) came.push(await room.received((await linesOf(line.purchase)).find(({ line_number }) => line_number === line.line)!.id, line.good, line.scrapped));
            receipts.set(step.id, came);
          }
          return expected;
        case 'reverse receipt':
          if (expected.ok) for (const one of receipts.get(step.receipt)!.reverse()) await one.back();
          return expected;
        default: return expected; // sending: only its pieces matter here
      }
    };

    for (const [i, step] of outsideStory({ seed }).entries()) {
      const what = `seed ${seed}, step ${i}: ${JSON.stringify(step)}`;
      if (step.do === 'report' && !step.good && !step.scrapped) continue; // the app takes no report of nothing, and the second calculation does
      const expected = playOutside(model, step);
      if (!expected) continue;
      const did = await tell(step, expected);
      expect(did.ok, `${what} ${JSON.stringify(expected)} ${did.code} ${did.message}`).toBe(expected.ok);
      if (!did.ok && did !== expected) expect((did as { status?: number }).status, `${what} ${did.message}`).toBeLessThan(500); // a refusal, and no mistake

      for (const [name, id] of works)
        for (const operation of (await room.operations(id)).filter(({ service }) => service)) {
          const should = model.outside.of(name, operation.operation_number);
          if (n(operation.sent_quantity) !== n(should.sent)) await room.sent(id, n(should.sent) - n(operation.sent_quantity), operation.operation_number);
          const now = (await room.operations(id)).find((one) => one.id === operation.id)!;
          // Rule 278 keeps *not needed* of a reopened work order as it was while released, and the second calculation shows 0 for it (asked of its session, 25 December).
          // `workAddsUp` below holds that number to the rule.
          const reopened = (await room.rows('erp_work_order', { id })).some(({ status, first_released_at }) => status === 'draft' && first_released_at != null);
          expect(
            [now.supplier, ...['on_order_quantity', 'good_quantity', 'scrapped_quantity', 'at_supplier_quantity', 'ready_quantity', 'left_to_do_quantity', 'to_send_quantity', 'not_needed_quantity'].map((field) => n(now[field]))],
            `${what}\n${name} ${now.name}`,
          ).toEqual([room.idOf(SUPPLIERS[should.supplier!]), ...[should.onOrder, should.good, should.scrapped, should.atSupplier, should.ready, should.leftToDo, should.toSend, reopened ? now.not_needed_quantity : should.notNeeded].map(n)]);
        }
      for (const [name, id] of purchases) {
        const [order] = await room.rows('erp_purchase_order', { id });
        if (!order) continue;
        const should = model.order(name);
        expect(order.status, `${what}\n${name}`).toBe(should.status);
        expect((await linesOf(name)).map((line) => [line.line_number, n(line.quantity), n(line.delivered_quantity), n(line.open_quantity)]), `${what}\n${name}`)
          .toEqual(should.lines.map((line) => [line.line, n(line.quantity), n(line.delivered), n(line.open)]));
      }
      await room.workAddsUp();
      expect(await ordersOutOfBalance(room.rows), what).toEqual([]);
    }
  });
});
