import type { HookContext } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { fromCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';
import { billedLines, leftOf } from './billed.js';
import { grouped, rowsBy } from './reading.js';
import { inForce } from './value-rows.js';

/**
 * *Credited short*, rule 74 of docs/stages/03/design.md: all goods of a line of a supplier's bill were credited, and not all of its cost. What is left belongs to no goods. The line says how much it is, so that
 * Accounts can ask the supplier for it: a credit *price only* takes it away. It says 0 when nothing is left, and is empty as long as nobody has worked it out.
 */

/** The last day there is: whatever was posted counts. */
const EVER = '9999-12-31';
/** `fillIn`: only lines that are still empty, whatever comes out. */
const markCreditedShort = async (ctx: Ctx, billLines: string[], organization: Organization, fillIn = false) => {
  const force = billLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const Lines = ctx.api.object('erp_purchase_bill_line');
  const lines = await rowsBy(ctx, 'erp_purchase_bill_line', 'id', billLines, ['order_line', 'movement_line', 'item', 'credited_short']);
  const services = new Set((await rowsBy(ctx, 'erp_item', 'id', lines.flatMap(({ item }) => item ?? []), [], { kind: 'service' })).map(({ id }) => id));
  const billed = await billedLines(ctx, 'id', lines.map(({ id }) => id), force.currency);
  for (const { id, order_line, movement_line, item, credited_short } of lines) {
    const [bill] = billed.get(id) ?? [];
    const goods = (order_line ?? movement_line) && item && !services.has(item);
    const left = goods && bill && !bill.reversed ? leftOf(bill, EVER) : null;
    const short = left?.quantity === 0n ? fromCoins(left.cost, force.currency) : 0;
    // A line that was never credited stays empty: reversing its bill changes nothing.
    if (!fillIn && (credited_short == null ? short === 0 && !bill?.credits.length : short === Number(credited_short))) continue;
    await Lines.update({ credited_short: short }, { multi: true, where: { id, ...(order_line ? { order_line } : { movement_line: movement_line ?? null }), ...(fillIn && { credited_short: null }) } });
  }
};

const linesOf = (ctx: Ctx, bill: string) => rowsBy(ctx, 'erp_purchase_bill_line', 'purchase_bill', [bill], ['credited_line']);

/** A credit was posted. In its transaction, which holds the bill. */
export const creditPosted = async (ctx: HookContext<'erp_purchase_bill', 'afterUpdate'>) => {
  const { id, organization_id } = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.previous!.id }, fields: ['id', 'organization_id'] }))!;
  await markCreditedShort(ctx, (await linesOf(ctx, id)).flatMap(({ credited_line }) => credited_line ?? []), organization_id);
};
/** A bill or a credit was reversed: nothing of the bill counts any more, or not that credit. */
export const billOrCreditReversed = async (ctx: HookContext<'erp_purchase_bill', 'afterInsert'>) => {
  const { reverses, organization_id } = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.result!.id }, fields: ['id', 'reverses', 'organization_id'] }))!;
  await markCreditedShort(ctx, (await linesOf(ctx, reverses!)).map(({ id, credited_line }) => credited_line ?? id), organization_id);
};

/**
 * After an update: what was credited before there was *Credited Short*. The job that fills in what is to bill calls it (src/logic/money/fill-in-to-bill.ts). From the second run on it finds nothing and only asks. It takes no locks: it writes a line on condition that it is still
 * empty, so what somebody who credits meanwhile has written stays.
 */
export const fillInCreditedShort = async (ctx: JobContext, until: number) => {
  for (let last = ''; Date.now() <= until;) {
    const credits = await ctx.api.object('erp_purchase_bill_line').find({
      where: { id: { $gt: last }, purchase_bill: { kind: 'credit', status: { $in: ['posted', 'reversed'] } }, credited_line: { credited_short: null } }, fields: ['id', 'credited_line', 'organization_id'],
      orderBy: [{ field: 'id', order: 'asc' }], limit: 500,
    });
    for (const some of grouped(credits, ({ organization_id }) => organization_id ?? '').values()) await markCreditedShort(ctx, some.flatMap(({ credited_line }) => credited_line ?? []), some[0].organization_id, true);
    if (credits.length < 500) return;
    last = credits.at(-1)!.id;
  }
};
