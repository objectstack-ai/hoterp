import type { HookContext } from '@objectstack/spec/data';
import { fromCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';
import { billedLines, leftOf } from './billed.js';
import { rowsBy } from './reading.js';
import { inForce } from './value-rows.js';

/**
 * *Credited short*, rule 74 of docs/stages/03/design.md: all goods of a line of a supplier's bill were credited, and not all of its cost. What is left belongs to no goods. The line says how much it is, so that
 * Accounts can ask the supplier for it: a credit *price only* takes it away.
 */

/** The last day there is: whatever was posted counts. */
const EVER = '9999-12-31';
const markCreditedShort = async (ctx: Ctx, billLines: string[], organization: Organization) => {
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
    const short = left?.quantity === 0n && left.cost !== 0n ? fromCoins(left.cost, force.currency) : null;
    if (short === (credited_short == null ? null : Number(credited_short))) continue;
    await Lines.update({ credited_short: short }, { multi: true, where: { id, ...(order_line ? { order_line } : { movement_line }) } });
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
