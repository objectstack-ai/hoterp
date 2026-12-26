import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as bench from '../../oracle/bench';
import { toMake } from '../../oracle/making-bench';
import type { Answer } from '../../oracle/model';
import { beginOutside } from '../../oracle/outside-bench';
import { brokenOutside, OUTSIDE_ORDERS, OUTSIDE_STOCK, outsideBooksOf, outsideStory, playOutside, type OutsideStep } from '../../oracle/outside-story';
import { openSender } from './sender';

type Row = Record<string, any>;
const SEEDS = process.env.STORY_SEEDS ? process.env.STORY_SEEDS.split(',').map(Number) : [1, 2, 3, 4];

/**
 * Random orders, issues, returns, reports and their reversals, step by step in the app and in the second calculation (test/oracle/README.md, *Checking work done
 * outside*). Purchase orders and receipts are cards 7 and 9: until they are written, the app follows the second calculation there. An accepted receipt is the reports that
 * it makes.
 */
describe('Random stories of what is sent', () => {
  let shop: Awaited<ReturnType<typeof openSender>>;
  const seen = new Set<string>();
  beforeAll(async () => {
    shop = await openSender();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    beginOutside();
    bench.holds(OUTSIDE_STOCK.map(([item, quantity]) => [item, quantity]));
    for (const { id, product, quantity } of OUTSIDE_ORDERS) toMake(id, quantity, product);
    await shop.empty();
    await shop.prepare();
    for (const bill of [await shop.frameBill(), await shop.drawerBill()]) await shop.good(shop.activate(bill.id));
    await shop.receiveGoods('MAIN', OUTSIDE_STOCK.map(([item, quantity]) => ({ item, quantity })));
  });

  it.each(SEEDS)('story %i', async (seed) => {
    const orders = new Map<string, string>();
    for (const { id, product, quantity } of OUTSIDE_ORDERS) {
      // What an order reserves is told in test/making/reserving. The second calculation of outside work reserves nothing.
      const order = await shop.draftWorkOrder({ product, quantity, reserve_stock: 'by_hand' });
      await shop.good(shop.release(order.id));
      orders.set(id, order.id);
    }
    /** Documents by the name that the story gives them. */
    const issues = new Map<string, string>();
    const reports = new Map<string, string[]>();
    /** What the app refuses when it is saved, the second calculation refuses when it is posted. */
    const notSaved = new Set<string>();

    const good = ({ ok, code, message, data }: Row) => ({ ok: ok ?? !code, says: `${code} ${message}`, id: data?.result?.id ?? data?.record?.id ?? data?.id });
    const answered = (answer: Row) => ({ ok: !answer.code, says: answer.message as string, id: answer.id });
    const acts = async (step: OutsideStep, theirs: Answer, before: ReturnType<typeof outsideBooksOf>): Promise<{ ok: boolean; says?: string } | undefined> => {
      if ('order' in step && !('ticked' in step) && step.do !== 'write purchase order') {
        const id = orders.get(step.order)!;
        if (step.do === 'report') {
          const made = !theirs.ok && theirs.rule === 277 ? undefined : good(await shop.report(id, step.operation, step.good, { ...(step.scrapped ? { scrapped_quantity: step.scrapped, scrap_reason: 'work' } : {}), ...(step.good || step.scrapped ? {} : { minutes: 5 }) }));
          if (made?.ok) reports.set(step.id, [made.id]);
          return made;
        }
        if (step.do === 'send') {
          const answer = await shop.send(id, step.operation);
          if (answer.code === 'NOTHING_TO_SEND') return { ok: true };
          if (!answer.code) {
            const made = (theirs as Row).made as string[];
            const names = String(answer.issues).split(', ');
            expect(names, step.as).toHaveLength(made.length);
            for (const [i, number] of names.entries()) issues.set(made[i], (await shop.rows('erp_material_issue', { issue_number: number }))[0].id);
          }
          return answered(answer);
        }
        if (step.do === 'write issue') {
          const answer = await shop.saved(id, { kind: step.kind, pieces: step.pieces, at: step.operation });
          if (!answer.ok) {
            notSaved.add(step.id);
            expect(answer.message, step.id).toMatch(/is the first operation of/);
            return undefined;
          }
          const issue = good(answer).id;
          if (step.material) await shop.good(shop.issues.addIssueLine(issue, step.material));
          issues.set(step.id, issue);
          return { ok: true };
        }
        if (step.do === 'release') return good(await shop.release(id));
        if (step.do === 'reopen work order') return good(await shop.reopen(id));
        if (step.do === 'finish') return good(await shop.press('erp_work_order', 'erp_finish_work_order', id, 'production'));
        if (step.do === 'change work order') {
          if (step.quantity !== undefined) return good(await shop.call('production', 'PATCH', `/data/erp_work_order/${id}`, { quantity: step.quantity }));
          // What a purchase order holds, the app does not know yet.
          const outside = before.operations.find(({ order, service }) => order === step.order && service)!;
          if (!theirs.ok && !(Number(outside.atSupplier) > 0)) return undefined;
          return good(await shop.change(id, outside.number, { supplier: shop.idOf(step.supplier === 'OAK WORKS' ? 'Oak Works' : 'Bright Coating') }));
        }
      }
      if (step.do === 'post issue') {
        if (notSaved.has(step.issue)) return { ok: false };
        return answered(await shop.issues.post(issues.get(step.issue)!));
      }
      if (step.do === 'reverse issue') {
        if (notSaved.has(step.issue)) return { ok: false };
        const answer = answered(await shop.issues.reverse(issues.get(step.issue)!));
        if (answer.ok) issues.set(step.as, answer.id);
        return answer;
      }
      if (step.do === 'reverse report') return good(await shop.reverseReport(reports.get(step.report)![0]));
      if (step.do === 'receive' && theirs.ok) {
        const purchases = new Map(before.purchases.map(({ id, lines }) => [id, lines]));
        const made: string[] = [];
        for (const { purchase, line, good: pieces, scrapped, anyway } of step.lines) {
          // The story may name an order that was never made. That line is left out.
          const operation = purchases.get(purchase)?.find((one) => one.line === line)?.operation;
          if (!operation) continue;
          const { order, number } = operation;
          made.push(await shop.received(orders.get(order)!, pieces, scrapped, { report_anyway: anyway }, number!));
        }
        reports.set(step.id, made);
        return { ok: true };
      }
      if (step.do === 'reverse receipt' && theirs.ok) {
        for (const report of [...reports.get(step.receipt)!].reverse()) await shop.good(shop.reverseReport(report));
        return { ok: true };
      }
      return undefined;
    };

    const inApp = async () => {
      const kept: Row = {};
      for (const [order, id] of orders)
        for (const row of (await shop.operations(id)).sort((a: Row, b: Row) => a.operation_number - b.operation_number)) {
          const numbers = row.service ? { sent: Number(row.sent_quantity ?? 0), atSupplier: Number(row.at_supplier_quantity ?? 0), toSend: Number(row.to_send_quantity ?? 0), ready: Number(row.ready_quantity ?? 0) } : {};
          kept[`${order} ${row.operation_number}`] = { good: Number(row.good_quantity ?? 0), scrapped: Number(row.scrapped_quantity ?? 0), ...numbers };
        }
      for (const [item] of OUTSIDE_STOCK) kept[item] = Number((await shop.rows('erp_stock_balance', { item: shop.idOf(item), warehouse: shop.idOf('MAIN') }))[0]?.on_hand ?? 0);
      return kept;
    };
    const expected = () => {
      const kept: Row = {};
      for (const { order, number, service, good: pieces, scrapped } of outsideBooksOf(bench.model).operations) {
        const { sent, atSupplier, toSend, ready } = service ? bench.model.outside.of(order, number) : ({} as Row);
        kept[`${order} ${number}`] = { good: Number(pieces), scrapped: Number(scrapped), ...(service ? { sent: Number(sent), atSupplier: Number(atSupplier), toSend: Number(toSend), ready: Number(ready) } : {}) };
      }
      for (const [item] of OUTSIDE_STOCK) kept[item] = Number(bench.onHand(item));
      return kept;
    };

    for (const [i, step] of outsideStory({ seed }).entries()) {
      const before = outsideBooksOf(bench.model);
      const theirs = playOutside(bench.model, step);
      if (theirs === null) continue;
      const at = `step ${i} ${JSON.stringify(step)}`;
      const did = await acts(step, theirs, before);
      if (did) expect(did.ok, `${at}: the app ${did.ok ? 'accepts' : `refuses, ${did.says}`}, the second calculation says ${JSON.stringify(theirs)}`).toBe(theirs.ok);
      if (!did?.ok) continue;
      seen.add(step.do);
      expect(await inApp(), at).toEqual(expected());
    }
    expect(brokenOutside(outsideBooksOf(bench.model))).toEqual([]);
    for (const { id, batch_number } of await shop.rows('erp_batch')) shop.know(batch_number, id);
    await shop.addsUp();
    await shop.workAddsUp();
  });
  it.skipIf(process.env.STORY_SEEDS)('together do everything that this card is about', () => {
    expect([...seen]).toEqual(expect.arrayContaining(['send', 'write issue', 'post issue', 'reverse issue', 'report', 'reverse report', 'reopen work order', 'change work order']));
  });
});
