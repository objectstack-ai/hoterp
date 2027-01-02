import { rowsOf, type Ctx, type Row } from '../context.js';
import { showsLines } from './lines-shown.js';
import { approvalAtPress, type Press } from './approve.js';
import { coversMovement, versionOfMovement, type Line, type MovementVersion, type Version } from './versions.js';

/** *Post* of an issue or a transfer asks for an approval as its last check: rules 341 to 350 of docs/stages/07/design.md. Whoever writes one may see no cost, so it has no amount. */
export const STOCK_MOVEMENT = { object: 'erp_stock_movement', number: 'movement_number' } as const;

/** What of a movement is asked about. */
const HEAD = ['movement_type', 'reason', 'customer', 'supplier', 'from_warehouse', 'to_warehouse'] as const;
const LINE = ['line_number', 'item', 'quantity', 'unit'] as const;
const asText = (movement: Row, lines: Line[]) => JSON.stringify([HEAD.map((field) => movement[field] ?? null), lines.map((line) => LINE.map((field) => line[field] ?? null))]);

/** `lines` with the base quantities that are posted. Answers what goes on the movement. A receipt needs no approval, and neither does a transfer that stays in its warehouse, from shelf to shelf (rule 341). */
export const approvalOfMovement = async (ctx: Ctx, press: Press, movement: Row, lines: { line: Line; base_quantity: number }[]): Promise<Record<string, unknown>> => {
  const { movement_type: type } = movement;
  if (type === 'receipt' || (type === 'transfer' && movement.from_warehouse === movement.to_warehouse)) return movement.to_go_on ? { to_go_on: false } : {};
  const version = versionOfMovement(
    { type, reason: movement.reason ?? null, customer: movement.customer ?? null, supplier: movement.supplier ?? null, from: movement.from_warehouse ?? null, to: movement.to_warehouse ?? null },
    lines.map(({ line, base_quantity }) => ({ item: line.item, base_quantity })),
  );
  const { went_on_version: _, ...writes } = await approvalAtPress(ctx, press, {
    kind: type, of: STOCK_MOVEMENT, document: movement, version,
    covers: (before: Version) => coversMovement(before as MovementVersion, version),
    shows: showsLines(ctx, STOCK_MOVEMENT.object, movement.id, lines.length),
    as_read: asText(movement, lines.map(({ line }) => line)),
    read: async () => asText(
      (await rowsOf(ctx, 'erp_stock_movement').findOne({ where: { id: movement.id } }))!,
      await rowsOf(ctx, 'erp_stock_movement_line').find({ where: { stock_movement: movement.id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 }),
    ),
  });
  // A posted movement never comes back, so what went on is not kept. What is there already is not written again: that write would start the hook once more.
  return Object.fromEntries(Object.entries(writes).filter(([field, value]) => (value || null) !== (movement[field] || null)));
};
