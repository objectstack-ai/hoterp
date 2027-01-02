import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins, inCoins } from '../amounts.js';
import { holdForMove, takeAtMove } from '../blanket/taken.js';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { writeProgress } from '../goods/moving.js';
import { openOn, orderLines, takeOrders, type OrderLine } from '../goods/orders.js';
import { takeOpenItems, writeBilled, writeOpen } from '../money/behind.js';
import { paymentStateOf } from '../money/matching.js';
import { toBillOn } from '../money/to-bill.js';
import { takeOutside, writeOnOrder } from '../outside/ordering.js';
import { isEmpty, refuseNoneTicked, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { byId } from '../records.js';
import { requestedOfClosed, writeRequested } from '../requests/requests.js';
import { createMissingBalances, lockStock, type PostingRow } from '../stock/posting.js';
import { placesOf } from '../stock/reserving.js';
import { FAMILIES, familyOf, type Family } from './families.js';
import type { Looked, Own } from './looking.js';
import { numbersOf, openKey, rowOf } from './noting.js';

/**
 * *Rebuild from the Ledger*: rule 406 of docs/stages/07/design.md. ⛔ It writes no row of a ledger and no document.
 *
 * What is ticked of one record is put right in one transaction, with whatever else is wrong on the same row: the quantities of a balance hang together, and so do those that an open item was settled with. The transaction takes
 * what a posting takes that changes the number, in its order, works everything out anew and writes it with all that follows from it.
 */
type Difference = AppRecord<'erp_difference'>;
type Why = 'line' | 'missing' | 'wrong_source' | 'busy' | 'not_open' | 'not_yours';
const MOST_AT_ONCE = 100;
const LONGEST = 20_000;

/** Thrown out of the transaction, so that nothing of it stays. */
const not = (why: Why) => ({ notRebuilt: why });
const of = (looked: Looked[], kind: Looked['kind']) => Number(looked.find((one) => one.kind === kind)!.worked_out);

/** Of a balance: on hand, waiting and held, and *usable here* follows. */
const writeBalance = async (ctx: Ctx, looked: Looked[]) => {
  const [on_hand, waiting, held] = [of(looked, 'on_hand'), of(looked, 'waiting'), of(looked, 'held')];
  if (on_hand < 0 || waiting < 0 || held < 0 || on_hand < waiting + held) throw not('wrong_source');
  await ctx.api.object('erp_stock_balance').update({ id: looked[0].record!, on_hand: fromWhole(on_hand), waiting: fromWhole(waiting), held: fromWhole(held) });
};

/** Of a line of an order: what is delivered or received, returned and to be replaced, with *open*, what is reserved beyond that (rule 44), and all that follows from it on the order, its requests and its outside work. */
const writeOrderLine = async (ctx: Ctx, side: 'sales' | 'purchase', key: string, look: () => Promise<Looked[]>) => {
  const [object, order_object] = [`erp_${side}_order_line`, `erp_${side}_order`] as const;
  const read = async () => (await orderLines(ctx, object, [key])).get(key);
  const first = await read();
  if (!first) throw not('missing');
  const orders = await takeOrders(ctx, [{ object: order_object, ids: [first[`${side}_order`]] }]);
  const [order] = [...orders.values()];
  const held = await read();
  if (!held) throw not('missing');
  const requested = side === 'purchase' ? await requestedOfClosed(ctx, new Map([[key, held]]), orders) : null;
  const outside = held.work_order_operation ? await takeOutside(ctx, [order.id]) : null;
  // ⛔ Before stock, and whatever the status: also of a confirmed order less can have come back, and then the line takes more.
  await holdForMove(ctx, order_object, { ...order, status: 'closed' }, held);
  if (side === 'sales' && held.warehouse && whole(held.reserved_quantity ?? 0)) await lockStock(ctx, placesOf([held as never]), dayOf(ctx, new Date()));
  const looked = await look();
  const line = (await read())!;
  const change: Partial<OrderLine> = { delivered_quantity: fromWhole(of(looked, 'delivered')), returned_quantity: fromWhole(of(looked, 'returned')), to_replace_quantity: fromWhole(of(looked, 'to_replace')) };
  if ([of(looked, 'delivered'), of(looked, 'returned')].some((quantity) => quantity < 0)) throw not('wrong_source');
  const open = openOn({ ...line, ...change }, order);
  change.open_quantity = fromWhole(open);
  Object.assign(change, toBillOn({ ...line, ...change }));
  if (line.reserved_quantity !== undefined && whole(line.reserved_quantity ?? 0) > open) change.reserved_quantity = fromWhole(open);
  // Of a closed order the line takes of its blanket order what was delivered and kept (rule 325).
  const taken = await takeAtMove(ctx, order_object, orders, [{ order_line: line, change }]);
  await rowsOf(ctx, object).update({ id: key, ...change });
  await taken.write();
  if (requested) await writeRequested(ctx, requested);
  await writeProgress(ctx, order_object, [order]);
  if (outside) await writeOnOrder(ctx, outside);
  return looked;
};

/** Of a line of a blanket order, whose order is held: what is taken, and what is left while it is confirmed (rule 325). More than agreed can be right. */
const writeTaken = async (ctx: Ctx, object: 'erp_blanket_sales_order_line' | 'erp_blanket_purchase_order_line', key: string, looked: Looked[]) => {
  const taken = of(looked, 'taken');
  if (taken < 0) throw not('wrong_source');
  const line = (await rowsOf(ctx, object).findOne({ where: { id: key } }))!;
  await rowsOf(ctx, object).update({ id: key, taken_quantity: fromWhole(taken), left_quantity: line.document_status === 'confirmed' ? fromWhole(Math.max(0, whole(line.agreed_quantity ?? 0) - taken)) : 0 });
};

/** Of an open item: what is open and what the rest was settled with, and whether a bill is paid. */
const writeOpenItem = async (ctx: Ctx, object: 'erp_receivable' | 'erp_payable', key: string, looked: Looked[]) => {
  const item = (await takeOpenItems(ctx, object, [key])).get(key)!;
  const [amount, open] = [inCoins(item.amount, item.currency), BigInt(of(looked, 'open_amount'))];
  // Beyond its document: more than its amount, or on the other side of zero.
  if (amount < 0n ? open > 0n || open < amount : open < 0n || open > amount) throw not('wrong_source');
  const parts = { paid_amount: BigInt(of(looked, 'paid')), credited_amount: BigInt(of(looked, 'credited')), written_off_amount: BigInt(of(looked, 'written_off')) };
  const settled = Object.fromEntries(Object.entries(parts).map(([part, coins]) => [part, fromCoins(coins, item.currency)])) as Record<keyof typeof parts, number>;
  await writeOpen(ctx, object, item as Row, fromCoins(open, item.currency), { ...settled, payment_state: paymentStateOf(item, open, parts) });
};

/** Puts right what `some` say, which are of one record, and answers which of them are done, or why nothing was. */
const rebuildRecord = async (ctx: Ctx, own: Own, some: Difference[], note: string): Promise<Why | null> => {
  const [first] = some;
  const { kind, key, item, warehouse, batch, shelf, unit } = first;
  const object = first.object as keyof typeof FAMILIES;
  if (kind === 'document_line') return 'line';
  const family: Family = familyOf(first as never);
  const Differences = ctx.api.object('erp_difference');
  const isBalance = object === 'erp_stock_balance';
  if (!first.record && !isBalance) return 'missing';
  // As posting does: a row at zero, before the transaction. With a quantity it is one that goods come into.
  if (isBalance) {
    const { base_unit } = (await byId(ctx, 'erp_item', [item], ['base_unit'])).get(item!) ?? {};
    if (!base_unit || !warehouse) return 'missing';
    await createMissingBalances(ctx, [{ item: item!, warehouse, batch: batch ?? null, shelf: shelf ?? null, unit: unit ?? base_unit, quantity: 1 } as PostingRow]);
  }
  const currency = await companyCurrency(ctx, own.organization_id ?? null);
  const by = { rebuilt_by: ctx.user!.id!, rebuilt_at: new Date().toISOString(), note };
  await ctx.api.transaction(async () => {
    const look = async () => (await family.look(ctx, own, { $in: [family.idOf(first as never)] }, { currency })).filter((one) => one.key === key);
    let looked: Looked[];
    if (kind !== 'billed' && (object === 'erp_sales_order_line' || object === 'erp_purchase_order_line')) {
      looked = (await writeOrderLine(ctx, object === 'erp_sales_order_line' ? 'sales' : 'purchase', key, look)).filter((one) => one.kind !== 'billed');
    } else {
      if (!(await family.hold(ctx, first as never))) throw not('missing');
      looked = await look();
      if (kind === 'billed') {
        looked = looked.filter((one) => one.kind === 'billed');
        const [{ kept, worked_out }] = looked;
        if (worked_out! < 0n) throw not('wrong_source');
        await writeBilled(ctx, object as 'erp_sales_order_line', new Map([[key, fromWhole(Number(worked_out! - kept!))]]));
      } else if (isBalance) await writeBalance(ctx, looked);
      else if (object === 'erp_blanket_sales_order_line' || object === 'erp_blanket_purchase_order_line') await writeTaken(ctx, object, key, looked);
      else if (object === 'erp_item_cost') await ctx.api.object('erp_item_cost').update({ valued_through: null }, { multi: true, where: { id: key } });
      else await writeOpenItem(ctx, object as 'erp_receivable' | 'erp_payable', key, looked);
    }
    if (object === 'erp_item_cost') {
      // It stays open until the job that works out the costs has been there: `finishRebuiltCosts`.
      if (Number(await Differences.update(by, { multi: true, where: { ...own, key, object, status: 'open' } })) < some.length) throw not('not_open');
      return;
    }
    const open = new Map((await Differences.find({ where: { ...own, key, object, status: 'open' }, limit: 20 })).map((one) => [one.open_key, one]));
    if (some.some(({ open_key }) => !open.has(open_key))) throw not('not_open');
    for (const one of looked) {
      const there = open.get(openKey(one));
      if (there) await Differences.update({ ...(one.same ? {} : numbersOf(one)), ...(one.same ? { status: 'gone' as const } : { ...by, status: 'rebuilt' as const }), looked_at: by.rebuilt_at, open_key: null }, { multi: true, where: { id: there.id, status: 'open' } });
      // Nobody had seen that this one is wrong too.
      else if (!one.same) await Differences.insert({ ...(await rowOf(ctx, own.organization_id ?? null, one)), ...by, status: 'rebuilt', told: true });
    }
  }, { require: true });
  return null;
};

export const rebuild = async (input: Ticked & { note?: string }, ctx: ActionContext<'erp_difference', unknown>) => {
  const ticked = tickedOf(input, ctx);
  refuseNoneTicked(ctx, ticked);
  const may = { stock: callerMay(ctx, 'erp_rebuild_stock'), money: callerMay(ctx, 'erp_rebuild_money') };
  if (!may.stock && !may.money) throw { code: 'NOT_ALLOWED' };
  if (isEmpty(input.note)) throw { code: 'REBUILD_NOTE_MISSING' };
  const began = Date.now();
  const not_rebuilt: { where: string; number: string; why: string }[] = [];
  const say = async ({ record_name, kind }: Difference, why: Why) => { not_rebuilt.push({ where: record_name, number: await ctx.text(`number_${kind}`), why: await ctx.text(why) }); };
  // What belongs to one record is put right together, by who may: *billed* of a line of an order is money and the rest of it stock.
  const records = new Map<string, Difference[]>();
  for (const one of (await byId(ctx, 'erp_difference', ticked)).values()) {
    if (one.status !== 'open') await say(one, 'not_open');
    else if (!may[one.whose as 'stock' | 'money']) await say(one, 'not_yours');
    else {
      const record = `${one.object}|${one.key}|${one.whose}|${one.kind === 'document_line'}`;
      records.set(record, [...(records.get(record) ?? []), one]);
    }
  }
  let [rebuilt, costs, left, done] = [0, 0, 0, 0];
  for (const some of records.values()) {
    if (done >= MOST_AT_ONCE || Date.now() - began > LONGEST) {
      left += some.length;
      continue;
    }
    done++;
    const own: Own = some[0].organization_id ? { organization_id: some[0].organization_id } : {};
    const why = await rebuildRecord(ctx, own, some, input.note!.trim()).catch((error: any): Why => {
      if (error?.notRebuilt) return error.notRebuilt;
      if (/_BUSY$/.test(error?.code ?? '')) return 'busy';
      // The row refuses what its ledger gives, as an open item of which more would be taken than is open.
      if (error?.code === 'VALIDATION_FAILED') return 'wrong_source';
      throw error;
    });
    if (why) for (const one of some) await say(one, why);
    else if (some[0].object === 'erp_item_cost') costs += some.length;
    else rebuilt += some.length;
  }
  return { rebuilt, ...(costs ? { costs } : {}), ...(left ? { left } : {}), ...(not_rebuilt.length ? { not_rebuilt } : {}) };
};
