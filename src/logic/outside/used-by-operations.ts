import type { AppFieldName, AppWhere, HookContext } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { allOf, byId, compare } from '../records.js';

/** A live work order: one that is released, or that was released and is a draft again (*Words used here* of docs/stages/04/design.md). */
const LIVE = [{ status: 'released' }, { status: 'draft', first_released_at: { $ne: null } }];

/**
 * Rule 279 of docs/stages/05/design.md: what an outside operation of a live work order names is not made inactive. An order that was never released is left alone:
 * Release says what does not fit. The answer names five orders at most.
 */
const refuseUsed = async (ctx: Ctx, field: 'supplier' | 'work_center' | 'service', id: string, name: string) => {
  const naming = { [field]: id, service: { $ne: null }, $or: LIVE.map((state) => ({ work_order: state })) } as AppWhere<'erp_work_order_operation'>;
  const operations = await allOf(ctx, 'erp_work_order_operation', naming, ['work_order'] satisfies AppFieldName<'erp_work_order_operation'>[]);
  const works = await byId(ctx, 'erp_work_order', operations.map(({ work_order }) => work_order), ['order_number']);
  const orders = [...works.values()].map(({ order_number }) => order_number!).sort(compare);
  if (orders.length) throw { code: 'USED_BY_OUTSIDE_WORK', params: { name, orders: orders.slice(0, 5).join(', ') + (orders.length > 5 ? ', …' : '') } };
};

export const supplierRests = async (ctx: HookContext<'erp_supplier', 'beforeUpdate'>) => refuseUsed(ctx, 'supplier', ctx.previous.id, ctx.previous.name);
export const workCenterRests = async (ctx: HookContext<'erp_work_center', 'beforeUpdate'>) => refuseUsed(ctx, 'work_center', ctx.previous.id, ctx.previous.code);
export const serviceRests = async (ctx: HookContext<'erp_item', 'beforeUpdate'>) => refuseUsed(ctx, 'service', ctx.previous.id, ctx.previous.code);
