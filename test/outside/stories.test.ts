import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { holds, model } from '../oracle/bench';
import { toMake } from '../oracle/making-bench';
import type { Answer as Expected } from '../oracle/model';
import { beginOutside } from '../oracle/outside-bench';
import { brokenOutside, OUTSIDE_ORDERS, OUTSIDE_STOCK, outsideStory, playOutside, type OutsideStep } from '../oracle/outside-story';
import type { Answer } from '../kit/app';
import { outsideBooks } from './books';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

/** `STORIES=20 FROM_SEED=100 pnpm vitest run test/outside/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const HALVES = 5;
/** The second calculation names a supplier in capitals. */
const SUPPLIERS: Record<string, string> = { 'BRIGHT COATING': 'Bright Coating', 'OAK WORKS': 'Oak Works' };
const n = (value: unknown) => Number(value ?? 0);
type Did = Pick<Answer, 'ok'> & Partial<Answer>;

/**
 * Random stories of work orders and purchase orders for outside work, told to the app and to the second calculation (test/oracle/README.md, *Checking work done outside*).
 * Everything is pressed in the app, and compared with the second calculation after every step.
 */
describe('Stories of ordering, sending and receiving outside work', () => {
  let room: ThereAndBack;
  beforeAll(async () => {
    room = await openThereAndBack();
  });
  afterAll(() => room?.close());

  // The last one also has drafts for a part of a piece (rule 273). Its seed was chosen for how often the button finds one.
  it.each([...SEEDS.map((seed) => [seed, false] as const), ...(process.env.STORIES ? [] : [[HALVES, true] as const])])('seed %i, with half pieces: %s', async (seed, halves) => {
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
    const receipts = new Map<string, string>();
    const issues = new Map<string, string>();
    for (const { id, product, quantity } of OUTSIDE_ORDERS) {
      toMake(id, quantity, product);
      const order = await room.draftWorkOrder({ product, quantity });
      await room.good(room.release(order.id));
      works.set(id, order.id);
    }
    const linesOf = async (purchase: string) => (await room.rows('erp_purchase_order_line', { purchase_order: purchases.get(purchase) })).sort((a, b) => a.line_number - b.line_number);
    const purchase = async (step: { purchase: string }, press: (id: string) => Promise<Answer>): Promise<Did> => press(purchases.get(step.purchase)!);

    const receive = async ({ id, lines, warehouse }: Extract<OutsideStep, { do: 'receive' }>): Promise<Did> => {
      const found = [];
      for (const { purchase, line, good, scrapped, anyway } of lines) {
        const own = purchases.has(purchase) ? (await linesOf(purchase)).find(({ line_number }) => line_number === line) : undefined;
        if (own) found.push({ for: own.id as string, good, scrapped, report_anyway: anyway });
      }
      const [first] = await room.rows('erp_purchase_order_line', { id: found[0]!.for });
      const [{ supplier }] = await room.rows('erp_purchase_order', { id: first!.purchase_order }) as [{ supplier: string }];
      const paper = await room.create('clerk', 'erp_purchase_receipt', { supplier, warehouse: room.idOf(warehouse) });
      let answer: Answer | undefined;
      for (const line of found) if (!answer || answer.ok) answer = await room.addReceived(paper.id, line);
      if (answer!.ok) answer = await room.postReceipt(paper.id);
      if (answer!.ok) receipts.set(id, paper.id);
      else await room.good(room.call('clerk', 'DELETE', `/data/erp_purchase_receipt/${paper.id}`)); // as the second calculation does
      return answer!;
    };

    /** By item and warehouse: the app has a batch another name for. */
    const added = (rows: [place: string, quantity: number][]) => {
      const sums: Record<string, number> = {};
      for (const [place, quantity] of rows) sums[place] = (sums[place] ?? 0) + quantity;
      return Object.fromEntries(Object.entries(sums).filter(([, quantity]) => quantity !== 0).sort(([a], [b]) => (a < b ? -1 : 1)));
    };
    const stockInApp = async () => added((await room.rows('erp_stock_balance')).map(({ item, warehouse, on_hand }) => [`${room.codeOf(item)} ${room.codeOf(warehouse)}`, n(on_hand)]));
    const stockInModel = () => added(model.inStock().map(({ item, warehouse, onHand }) => [`${item} ${warehouse}`, n(onHand)]));

    /** What an issue has: pieces, and the quantities by item. */
    const inApp = async (id: string) => {
      const [issue] = await room.rows('erp_material_issue', { id });
      return { pieces: n(issue!.pieces_quantity), ...Object.fromEntries((await room.rows('erp_material_issue_line', { material_issue: id })).map(({ item, quantity }) => [room.codeOf(item), n(quantity)])) };
    };
    const inModel = (name: string) => {
      const { pieces, lines } = model.making.issue(name);
      return { pieces: n(pieces), ...Object.fromEntries(lines.map(({ item, quantity }) => [item, n(quantity)])) };
    };

    const tell = async (step: OutsideStep, expected: Expected): Promise<Did> => {
      switch (step.do) {
        case 'report': {
          const answer = await room.report(works.get(step.order)!, step.operation, step.good, step.scrapped ? { scrapped_quantity: step.scrapped, scrap_reason: 'work' } : {});
          const [last] = (await room.rows('erp_production_report', { status: 'posted' })).filter(({ id, receipt_line }) => !receipt_line && ![...reports.values()].includes(id));
          if (answer.ok && last) reports.set(step.id, last.id);
          return answer;
        }
        case 'reverse report': {
          if (!reports.has(step.report)) return expected; // refused before, and only the second calculation remembers it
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
          // Rule 273: every order whose lines hold a part, and no other.
          const partly = await Promise.all(('partly' in expected ? expected.partly ?? [] : []).map(async (id) => (await room.rows('erp_purchase_order', { id: purchases.get(id) }))[0]!.order_number as string));
          const named = (JSON.stringify((answer.data?.result ?? answer.data)?.partly) ?? '').match(/\bPO-\d+/g);
          expect([...new Set(named)].sort()).toEqual(partly.sort());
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
        case 'finish': return room.tryFinish(works.get(step.order)!, expected.ok);
        case 'change work order': {
          const { order, quantity, supplier } = step;
          if (quantity !== undefined) return room.call('production', 'PATCH', `/data/erp_work_order/${works.get(order)}`, { quantity });
          const [{ operation_number }] = (await room.operations(works.get(order)!)).filter(({ service }) => service);
          return room.change(works.get(order)!, operation_number, { supplier: room.idOf(SUPPLIERS[supplier!]) });
        }
        case 'receive': return receive(step);
        case 'reverse receipt': return room.tryReverse(receipts.get(step.receipt)!);
        case 'send': {
          const answer = await room.press('erp_work_order_operation', 'erp_send_outside_work', (await room.operation(works.get(step.order)!, step.operation)).id, 'clerk');
          const made = 'made' in expected ? (expected.made as string[]) : [];
          // Where nothing can go the app refuses, and the second calculation makes no draft.
          if (answer.code === 'NOTHING_TO_SEND') { expect(made).toEqual([]); return { ok: true }; }
          if (!answer.ok) return answer;
          const numbers = ((answer.data?.result ?? answer.data).issues as string).split(', ');
          expect(numbers.length).toBe(made.length);
          for (const [i, name] of made.entries()) {
            issues.set(name, (await room.rows('erp_material_issue', { issue_number: numbers[i] }))[0]!.id);
            expect(await inApp(issues.get(name)!)).toEqual(inModel(name));
          }
          return answer;
        }
        case 'write issue': {
          const { id, kind, order, operation, pieces, material } = step;
          const entered = await room.sending.saved(works.get(order)!, { kind, at: operation, pieces });
          if (!entered.ok) return entered;
          const issue = (entered.data.record ?? entered.data).id as string;
          if (material) await room.create('clerk', 'erp_material_issue_line', { material_issue: issue, item: room.idOf(material.item), quantity: material.quantity });
          issues.set(id, issue);
          return entered;
        }
        case 'post issue': return room.press('erp_material_issue', 'erp_post_material_issue', issues.get(step.issue)!, 'clerk');
        case 'reverse issue': {
          const answer = await room.press('erp_material_issue', 'erp_reverse_material_issue', issues.get(step.issue)!, 'manager');
          if (answer.ok) issues.set(step.as, (await room.rows('erp_material_issue', { reverses: issues.get(step.issue) }))[0]!.id);
          return answer;
        }
        default: throw new Error(step.do); // inspections are not in these stories
      }
    };

    const books = async (what: string) => {
      expect(brokenOutside(await outsideBooks(room)), what).toEqual([]);
      await room.workAddsUp();
      for (const { id, batch_number } of await room.rows('erp_batch')) room.know(batch_number, id); // a received DRAWER brings its own
      await room.addsUp();
      expect(await ordersOutOfBalance(room.rows), what).toEqual([]);
    };
    const story = outsideStory({ seed, halves });
    for (const [i, step] of story.entries()) {
      const what = `seed ${seed}, step ${i}: ${JSON.stringify(step)}`;
      if (step.do === 'report' && !step.good && !step.scrapped) continue; // the app takes no report of nothing, and the second calculation does
      // The app refuses pieces for the first operation where they are typed, and the second calculation where they are posted.
      if (step.do === 'write issue' && step.pieces && model.making.order(step.order).operations[0]!.number === step.operation) continue;
      const expected = playOutside(model, step);
      if (!expected) continue;
      const did = await tell(step, expected);
      expect(did.ok, `${what} ${JSON.stringify(expected)} ${did.code} ${did.message}`).toBe(expected.ok);
      if (!did.ok && did !== expected) expect((did as { status?: number }).status, `${what} ${did.message}`).toBeLessThan(500); // a refusal, and no mistake

      for (const [name, id] of works)
        for (const operation of (await room.operations(id)).filter(({ service }) => service)) {
          const should = model.outside.of(name, operation.operation_number);
          expect(
            [operation.supplier, Boolean(operation.something_to_send), ...['on_order_quantity', 'sent_quantity', 'good_quantity', 'scrapped_quantity', 'at_supplier_quantity', 'ready_quantity', 'left_to_do_quantity', 'to_send_quantity', 'not_needed_quantity'].map((field) => n(operation[field]))],
            `${what}\n${name} ${operation.name}`,
          ).toEqual([room.idOf(SUPPLIERS[should.supplier!]), should.somethingToSend, ...[should.onOrder, should.sent, should.good, should.scrapped, should.atSupplier, should.ready, should.leftToDo, should.toSend, should.notNeeded].map(n)]);
        }
      // Rule 124: what each order has reserved.
      for (const [name, id] of works) {
        const reserved = (await room.rows('erp_work_order_material', { work_order: id })).map(({ item, reserved_quantity }) => [room.codeOf(item), n(reserved_quantity)] as [string, number]);
        expect(added(reserved), `${what}\n${name}`).toEqual(added(model.making.order(name).materials.map(({ item, reserved: own }) => [item, n(own)])));
      }
      for (const [name, id] of purchases) {
        const [order] = await room.rows('erp_purchase_order', { id });
        if (!order) continue;
        const should = model.order(name);
        expect(order.status, `${what}\n${name}`).toBe(should.status);
        expect((await linesOf(name)).map((line) => [line.line_number, n(line.quantity), n(line.delivered_quantity), n(line.open_quantity)]), `${what}\n${name}`)
          .toEqual(should.lines.map((line) => [line.line, n(line.quantity), n(line.delivered), n(line.open)]));
      }
      expect(await stockInApp(), what).toEqual(stockInModel());
      if (i % 10 === 9) await books(what);
    }
    await books(`seed ${seed}, at the end`);
  }, 180_000);
});
