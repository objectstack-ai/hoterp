import { fromWhole, whole } from '../quantities.js';
import type { PostingRow, Taken } from '../stock/posting.js';
import { placeOf } from '../stock/reserved.js';
import { dueOf, processedAt, reportedOf, usedAt } from './order-numbers.js';
import type { Material, Operation, WorkOrder } from './work-orders.js';

/**
 * Rule 116 of docs/stages/04/design.md: what a report takes by itself. For Report and for Post of a report.
 *
 * The posting routine knows how much is there: it gets each row with `up_to`, and its `check` gets how much every one took and what could have gone out at most
 * (src/logic/stock/posting.ts). A report that is refused for missing materials is refused there, with MATERIALS_MISSING and the pieces from `piecesFor`.
 */

interface Reporting {
  order: WorkOrder;
  operation: Operation;
  operations: Operation[];
  materials: Material[];
  report: Pieces;
  /** Of every material and of the product. */
  decimals: Map<string, number>;
}

export interface Pieces {
  good_quantity: number;
  scrapped_quantity: number;
}

/**
 * What the report has to take, in the order of the lines: of each material of its operation that is taken when reported, required × processed ÷ to make,
 * rounded up, less what was taken. A material without an operation belongs to the first reported one. `report` has the pieces of this report alone, and
 * `operation` those before it. Nothing for a material of which nothing is missing.
 */
export const whatReportTakes = ({ order, operation, operations, materials, report, decimals }: Reporting): { material: Material; quantity: number }[] => {
  const processed = { ...operation, good_quantity: fromWhole(processedAt(operation) + processedAt(report)), scrapped_quantity: 0 };
  const reported = reportedOf(operations).map((step) => (step.id === operation.id ? processed : step));
  return materials.filter((material) => usedAt(material, reported) === processed)
    .map((material) => ({ material, quantity: fromWhole(dueOf(material, order, reported, decimals.get(material.item)!) - whole(material.taken_quantity)) }))
    .filter(({ quantity }) => quantity > 0);
};

/**
 * Its rows for the posting routine: reason *used in making*, the report as the source, the material's line and line number, and what is reserved for it. A report
 * that is only made once its goods are held has no id yet: whoever makes it writes id and number into the `source` of each row.
 */
export const rowsOfTaken = (takes: { material: Material; quantity: number }[], { id, report_number, date }: { id?: string; report_number?: string | null; date: string }): PostingRow[] => takes.map(({ material, quantity }) => ({
  item: material.item, warehouse: material.warehouse, batch: null, quantity: -quantity, up_to: true, own: Number(material.reserved_quantity || 0), unit: material.base_unit, date, reason: 'used_in_making',
  source: { object: 'erp_production_report', record: id!, line: material.id, line_number: Number(material.line_number), document_number: report_number! },
}));

/**
 * The most pieces, good and scrapped, that this report could have with every material taken in full, for a report that asks for more than there is. `taken` has
 * what could go out of each place, and how much of it is free: materials of one item use what they have reserved together (rule 124).
 */
export const piecesFor = (now: Reporting, taken: Taken[]): number => {
  const places = new Map(taken.map((place) => [placeOf(place), { there: whole(place.there), free: whole(place.free) }]));
  const step = 10 ** (5 - now.decimals.get(now.order.product)!);
  const isThere = (steps: number) => {
    const asked = new Map<string, { sum: number; reserved: number }>();
    for (const { material, quantity } of whatReportTakes({ ...now, report: { good_quantity: fromWhole(steps * step), scrapped_quantity: 0 } })) {
      const { sum, reserved } = asked.get(placeOf(material)) || { sum: 0, reserved: 0 };
      asked.set(placeOf(material), { sum: sum + whole(quantity), reserved: reserved + whole(material.reserved_quantity || 0) });
    }
    return [...asked].every(([place, { sum, reserved }]) => sum <= Math.min(places.get(place)!.there, places.get(place)!.free + reserved));
  };
  // More pieces never take less, so half of what is left is ruled out each time.
  let [enough, tooMany] = [0, processedAt(now.report) / step];
  while (tooMany - enough > 1) {
    const middle = Math.floor((enough + tooMany) / 2);
    if (isThere(middle)) enough = middle;
    else tooMany = middle;
  }
  return fromWhole(enough * step);
};
