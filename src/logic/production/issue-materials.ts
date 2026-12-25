import type { AppRecordWrite } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { goesWithSend, issuedHere } from '../outside/sending.js';
import { fromWhole, whole } from '../quantities.js';
import { byId } from '../records.js';
import { handOut, refuseAllOf } from './hand-out.js';
import { bookOf, draftsOf, itemsOf, makeDrafts, usedOfBatches } from './issuing.js';
import { listOf, pressedOn, takeWorkOrder } from './work-orders.js';

/**
 * *Issue Materials*, rule 112. The order is held, so that a second person who presses at the same moment finds the drafts of the first. What the drafts take: src/logic/production/hand-out.ts.
 */
export const issueMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx, 'erp_enter_issues');
  return ctx.api.transaction(async () => {
    const now = await takeWorkOrder(ctx, id);
    const { order, materials, operations } = now;
    const document = order.order_number;
    const byHand = materials.filter((material) => material.how_taken === 'by_hand' && issuedHere(material, operations) && whole(material.still_needed_quantity) > 0);
    const items = await itemsOf(ctx, materials);
    const toSend = goesWithSend(materials, operations, items);
    const sent = toSend.length ? [{ reason: 'sent', params: { document, items: listOf(toSend) } }] : [];
    if (!byHand.length) refuseAllOf('NOTHING_TO_ISSUE', sent.length ? sent : [{ reason: 'nothing_needed', params: { document } }], { document });
    const { made, reasons, outcome, says } = await handOut(ctx, now, byHand, items);
    if (!made.size) refuseAllOf('NOTHING_TO_ISSUE', [...reasons, ...sent], { document });
    const issues = await makeDrafts(ctx, 'issue', order, made);
    const outcomes = [...outcome, ...(toSend.length ? ['sent'] : [])].join('_and_');
    return {
      id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', '),
      ...(outcomes ? { outcome: outcomes } : {}), ...(toSend.length ? { sent: listOf(toSend) } : {}), ...says,
    };
  }, { require: true });
};

/**
 * *Return Materials*, rule 113: what was issued and has not come back, by material and batch, less what other drafts already bring back. It goes to the order's warehouse for materials.
 * An order that names none has a draft for each warehouse, and a material goes back to its own.
 */
export const returnMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx, 'erp_enter_issues');
  return ctx.api.transaction(async () => {
    const now = await takeWorkOrder(ctx, id);
    const { order, materials } = now;
    const document = order.order_number;
    const items = await itemsOf(ctx, materials);
    const used = await usedOfBatches(ctx, id);
    const drafts = await draftsOf(ctx, id, 'return', bookOf(now, items, used), items);
    const batches = await byId(ctx, 'erp_batch', [...used.keys()].map((key) => key.split('|')[1]), ['batch_number']);
    const numberOf = (batch: string | null) => (batch && batches.has(batch) ? batches.get(batch)!.batch_number : '');

    const made = new Map<string, AppRecordWrite<'erp_material_issue_line'>[]>();
    const holding = new Set<string>();
    for (const material of materials) {
      const { base_unit, batch_tracked } = items.get(material.item)!;
      const out: [batch: string | null, count: number][] = batch_tracked
        ? [...used].filter(([key, count]) => key.startsWith(material.id + '|') && count > 0).map(([key, count]) => [key.split('|')[1], count] as [string, number])
        : [[null, whole(material.issued_quantity) - whole(material.returned_quantity)]];
      for (const [batch, count] of out.sort(([a], [b]) => (numberOf(a) < numberOf(b) ? -1 : 1))) {
        const held = drafts.filter((line) => line.material === material.id && line.batch === batch && line.quantity);
        const left = count - held.reduce((sum, { quantity }) => sum + quantity, 0);
        if (count > 0) for (const line of held) holding.add(line.document);
        if (left <= 0) continue;
        const quantity = fromWhole(left);
        const warehouse = order.material_warehouse || material.warehouse;
        const line = { material: material.id, item: material.item, batch, unit: base_unit, base_unit, quantity, base_units_per_unit: 1, base_quantity: quantity };
        made.set(warehouse, [...(made.get(warehouse) || []), line]);
      }
    }
    if (!made.size)
      throw { code: 'NOTHING_TO_BRING_BACK', ...(holding.size ? { reason: 'drafts' } : {}), params: { document, ...(holding.size ? { drafts: listOf([...holding].sort()) } : {}) } };
    const issues = await makeDrafts(ctx, 'return', order, made);
    return { id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', ') };
  }, { require: true });
};
