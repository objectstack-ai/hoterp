import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, rowsById } from '../records.js';
import { placeOf } from '../stock/reserved.js';
import { shareFree, type Reservable } from '../stock/reserving.js';
import type { Reversed } from './correcting.js';

/** Who the goods went to: the field of the document's line that names it, and the field that says what it waits for. */
const WAITING = {
  order_line: { object: 'erp_sales_order_line', open: 'open_quantity' },
  material: { object: 'erp_work_order_material', open: 'still_needed_quantity' },
} as const;

/**
 * Rule 408: the goods are back, and whoever they were for is who waits for them. Each gets what the draft asks for, as far as the reversal made that open and free, whichever way the order reserves. Otherwise
 * the job of rule 43 would give them to whoever waits longest before the draft is posted. The reversal holds the orders and the places.
 *
 * ⛔ Not whatever else is free: goods of a batch that nobody can use any more came back, and made nothing free.
 */
export const reserveAgain = async (ctx: Ctx, { original, lines, today }: Reversed, field: keyof typeof WAITING) => {
  const { object, open } = WAITING[field];
  const batches = await byId(ctx, 'erp_batch', lines.map(({ batch }) => batch), ['expires_on', 'blocked_since']);
  const [asked, back] = [new Map<string, number>(), new Map<string, number>()];
  for (const { [field]: named, item, batch, base_quantity } of lines) {
    if (!named) continue;
    asked.set(named, (asked.get(named) ?? 0) + whole(base_quantity));
    const { expires_on, blocked_since } = batches.get(batch) ?? {};
    const place = placeOf({ item, warehouse: original.warehouse });
    if (!blocked_since && !(expires_on && dayText(expires_on) < today)) back.set(place, (back.get(place) ?? 0) + whole(base_quantity));
  }
  // A work order that is finished needs nothing.
  if (field === 'material' && (await ctx.api.object('erp_work_order').findOne({ where: { id: original.work_order }, fields: ['id', 'status'] }))?.status !== 'released') return;
  const waiting = [...(await rowsById(ctx, object, [...asked.keys()])).values()].filter(({ warehouse }) => warehouse && warehouse === original.warehouse);
  const atMost = waiting.map((one) => ({ ...one, [open]: fromWhole(Math.min(whole(one[open] ?? 0), whole(one.reserved_quantity ?? 0) + asked.get(one.id)!)) }) as Row as Row & Reservable);
  for (const { line, reserved } of await shareFree(ctx, atMost, today, [], back)) await rowsOf(ctx, object).update({ id: line.id, reserved_quantity: fromWhole(reserved) });
};
