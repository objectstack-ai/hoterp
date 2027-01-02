import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { baseQuantity, fromWhole, whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';
import type { Release } from '../stock/reserved.js';
import { sumOut, type OutOfHold } from '../quality/out-with-orders.js';
import { numbersOf, type OrderChanges } from './order-numbers.js';
import type { Item, Material, Operation, WorkOrder } from './work-orders.js';
import { usualOnLines } from '../shelves/shelf-on-line.js';

/**
 * What issues and returns do to the materials of a work order: rules 110 to 113 and 120 of docs/stages/04/design.md. For the actions
 * of src/actions/material-issues.action.ts.
 *
 * Quantities are whole numbers here (src/logic/quantities.ts).
 */

interface Book {
  materials: Material[];
  /** The material that a line of an issue goes to when it names an item only: the first that still needs something, or else the first. */
  toIssue(item: string): Material | undefined;
  /** The same for a return: the first from which that much of the batch can come back, to the hold when there is one. */
  toReturn(item: string, batch: string | null, quantity: number, hold?: string | null): Material | undefined;
  /** How much of a material, or of a batch of it, the order has used by now. */
  usedOf(material: Material, batch: string | null): number;
  /** Rule 214 of docs/stages/06-quality/design.md: what holds have out with a material, or with a batch of it, by now. */
  outOf(material: Material, batch: string | null): OutOfHold[];
  /** What can come back of it to a hold, or without one: then only what is used beyond what holds have out. Below zero where goods came back before a return could name a hold. */
  mayReturn(material: Material, batch: string | null, hold?: string | null): number;
  /** Adds a material that nobody planned: rule 110. */
  add(item: string, warehouse: string, line_number: number): Material;
  /**
   * Puts a quantity on a material. Taking it back is a quantity below zero. What is issued in the warehouse of the material, `from`, uses up its own reservation first
   * (rule 124), and then as far as needed those of the other materials that it is issued for; in any case that is cut to what is still needed. Without
   * `from` it is only cut. What is returned to a `hold` is no longer out from it.
   */
  move(material: Material, batch: string | null, quantity: { issued?: number; returned?: number; from?: string; hold?: string | null }): void;
  /** For `postRows({ releases })`: what the materials have lost of their reservations by it, and what those that were issued may give up for each other. */
  releases(): Release[];
  /** What has changed on the materials that the order had, for `updateAll`. Read it in `check`: only then it is known what they gave up. */
  changes(): (Partial<Material> & { id: string })[];
  /** What changes on the outside operations, for `writeNumbers`: whether there is something to send follows the materials, and other numbers what was sent. */
  outside(): OrderChanges['operations'];
  /** The materials that were added, each with an `id` that is only good in here. */
  added: Material[];
}

type Line = AppRecord<'erp_material_issue_line'>;

export interface DraftLine {
  document: string;
  warehouse: string;
  item: string;
  batch: string | null;
  quantity: number;
  material: string | undefined;
  /** The hold it comes from or goes back to. From one, it covers what the material needs, and takes nothing of what is usable (rule 214 of docs/stages/06-quality/design.md). */
  hold: string | null;
}

/** The items of materials and lines, by id, in the Map `items` that is given or in a new one. */
export const itemsOf = (ctx: Ctx, records: { item: string }[]): Promise<Map<string, Item>> => byId(ctx, 'erp_item', records.map(({ item }) => item));

const batchKey = (material: string, batch: string | null): string => material + '|' + (batch || '-');

/**
 * Writes records of an order that is held, each with other values. Many at once: a body that waits for one after the other loses some milliseconds at each. When
 * one is refused, the others are waited for before the transaction ends.
 */
export const updateAll = async (ctx: Ctx, object: string, records: { id: string }[]): Promise<void> => {
  for (const some of inChunks(records, 100)) {
    const refused = (await Promise.allSettled(some.map((record) => rowsOf(ctx, object).update(record)))).find(({ status }) => status === 'rejected');
    if (refused) throw (refused as PromiseRejectedResult).reason;
  }
};

/**
 * Makes a draft of today for each warehouse with the lines that `made` has for it, numbered from 1, and gives the documents. `besides` is what else each of them says, from its place
 * among them.
 */
export const makeDrafts = async (
  ctx: Ctx, kind: 'issue' | 'return', order: WorkOrder, made: Map<string, AppRecordWrite<'erp_material_issue_line'>[]>, besides: (i: number) => AppRecordWrite<'erp_material_issue'> = () => ({}),
): Promise<AppRecord<'erp_material_issue'>[]> => {
  const issues: AppRecord<'erp_material_issue'>[] = [];
  for (const [warehouse, lines] of made) {
    const issue = await ctx.api.object('erp_material_issue').insert({ ...besides(issues.length), kind, work_order: order.id, base_unit: order.base_unit, warehouse, issue_date: dayText(order.today), last_line_number: lines.length });
    // What is brought back is put on its usual shelf (rule 386 of docs/stages/07/design.md).
    const placed = kind === 'return' ? await usualOnLines(ctx, lines, warehouse) : [];
    const numbered = lines.map((line, i) => ({ ...line, ...placed[i], material_issue: issue.id, line_number: i + 1 }));
    for (const some of inChunks(numbered, 100)) await ctx.api.object('erp_material_issue_line').insert(some);
    issues.push(issue);
  }
  return issues;
};

/**
 * The materials of an order as they become while lines are put on them, one after the other. Nothing is written, and the records that are given stay as they are.
 * `usedOfBatch` is what `usedOfBatches` answers and `out` what `outWith` does, for whatever brings goods back.
 */
export const bookOf = ({ order, materials: before, operations }: { order: WorkOrder; materials: Material[]; operations: Operation[] }, items: Map<string, Item>, usedOfBatch: Map<string, number> = new Map(), out: OutOfHold[] = []): Book => {
  const materials = before.map((material) => ({ ...material }));
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  const changed = new Map<string, Partial<Material> & { id: string }>();
  const added: Material[] = [];
  const batches = new Map(usedOfBatch);
  const issuedFor = new Set<string>();
  const shared: Release[] = [];
  const fromHolds = out.map((one) => ({ ...one }));
  const usedOf = (material: Material, batch: string | null) => (batch ? batches.get(batchKey(material.id, batch)) || 0 : whole(material.used_quantity || 0));
  const outOf = (material: Material, batch: string | null) => fromHolds.filter((one) => one.material === material.id && one.batch === (batch || null));
  const mayReturn = (material: Material, batch: string | null, hold?: string | null) =>
    (hold ? sumOut(outOf(material, batch).filter((one) => one.hold === hold)) : usedOf(material, batch) - sumOut(outOf(material, batch)));
  return {
    materials, added, usedOf, outOf, mayReturn,
    toIssue: (item) => materials.find((one) => one.item === item && whole(one.still_needed_quantity || 0) > 0) || materials.find((one) => one.item === item),
    toReturn: (item, batch, quantity, hold) => materials.find((one) => one.item === item && usedOf(one, batch) >= quantity && mayReturn(one, batch, hold) >= quantity),
    add: (item, warehouse, line_number) => {
      const { base_unit, decimals: places } = items.get(item)!;
      decimals.set(item, Number(places));
      const none = Object.fromEntries(['base', 'planned', 'required', 'issued', 'returned', 'taken', 'used', 'owed', 'still_needed', 'reserved', 'more_than_planned'].map((name) => [name + '_quantity', 0]));
      const material = { id: 'added ' + line_number, line_number, item, warehouse, base_unit, waste_percent: 0, how_taken: 'by_hand', operation: null, released: true, ...none } as unknown as Material;
      materials.push(material);
      added.push(material);
      return material;
    },
    move: (material, batch, { issued = 0, returned = 0, from, hold }) => {
      const now: Partial<Material> = {};
      if (issued) now.issued_quantity = fromWhole(whole(material.issued_quantity || 0) + issued);
      if (returned) now.returned_quantity = fromWhole(whole(material.returned_quantity || 0) + returned);
      const reserved = whole(material.reserved_quantity || 0);
      if (issued > 0 && reserved && from === material.warehouse) {
        now.reserved_quantity = fromWhole(Math.max(0, reserved - issued));
        issuedFor.add(material.id);
      }
      Object.assign(material, now);
      const [{ id: _, ...follows } = {} as Partial<Material> & { id: string }] = numbersOf({ order, operations, materials: [material], decimals }).materials;
      Object.assign(material, follows);
      const back = hold && fromHolds.find((one) => one.material === material.id && one.hold === hold);
      if (back) back.count -= returned;
      if (batch) batches.set(batchKey(material.id, batch), usedOf(material, batch) + issued - returned);
      changed.set(material.id, { ...changed.get(material.id), ...now, ...follows, id: material.id });
    },
    outside: () => (operations.some(({ service }) => service) ? numbersOf({ order, operations, materials, decimals }).operations : []),
    releases: () => {
      const used = before.flatMap(({ id, item, warehouse, reserved_quantity }) => {
        const left = whole(materials.find((one) => one.id === id)!.reserved_quantity || 0);
        if (left && issuedFor.has(id)) shared.push({ item, warehouse, order_line: id, quantity: left, if_needed: true });
        const quantity = whole(reserved_quantity || 0) - left;
        return quantity > 0 ? [{ item, warehouse, order_line: id, quantity }] : [];
      });
      return [...used, ...shared];
    },
    changes: () => {
      for (const { order_line: id, quantity } of shared)
        if (quantity) changed.set(id, { ...changed.get(id), reserved_quantity: fromWhole(whole(materials.find((one) => one.id === id)!.reserved_quantity) - quantity), id });
      return [...changed.values()].filter(({ id }) => !added.some((one) => one.id === id));
    },
  };
};

/**
 * What the order has used of each batch of each material, by `batchKey`: rule 113. It counts the posted issues and returns, so the order has to be held. `except`
 * is the document that is being posted: its status has changed already.
 */
export const usedOfBatches = async (ctx: Ctx, work_order: string, except?: string): Promise<Map<string, number>> => {
  const used = new Map<string, number>();
  const posted = (await allOf(ctx, 'erp_material_issue', { work_order, status: 'posted' })).filter((one) => one.id !== except);
  for (const [kind, sign] of [['issue', 1], ['return', -1]] as const)
    for (const some of inChunks(posted.filter((one) => one.kind === kind), 100)) {
      const sums = await ctx.api.object('erp_material_issue_line').aggregate({
        where: { material_issue: { $in: some.map(({ id }) => id) }, batch: { $ne: null } },
        groupBy: ['material', 'batch', 'base_unit'], // the platform adds no quantities without the unit
        aggregations: [{ function: 'sum', field: 'base_quantity', alias: 'sum' }],
      });
      for (const { material, batch, sum } of sums) used.set(batchKey(material, batch), (used.get(batchKey(material, batch)) || 0) + sign * whole(sum));
    }
  return used;
};

export type Units = Map<string, AppRecord<'erp_item_unit'>>;
/** The other units of the items of these lines, by item and unit. */
export const unitsOf = async (ctx: Ctx, lines: Pick<Line, 'item' | 'unit'>[], items: Map<string, Item>): Promise<Units> => {
  const units: Units = new Map();
  const others = [...new Set(lines.filter((line) => line.unit !== items.get(line.item!)!.base_unit).map((line) => line.item))];
  for (const some of inChunks(others, 100)) for (const unit of await allOf(ctx, 'erp_item_unit', { item: { $in: some } })) units.set(unit.item + '|' + unit.unit, unit);
  return units;
};

/** The base quantity of a line of a draft, zero for one that posting will refuse. `units` are the other units of the items, by item and unit. */
export const baseOfDraft = (line: Pick<Line, 'line_number' | 'item' | 'unit' | 'quantity'>, items: Map<string, Item>, units: Units): number => {
  const { refusal, base_quantity } = baseQuantity(line, items.get(line.item!)!, units.get(line.item + '|' + line.unit));
  return refusal ? 0 : whole(base_quantity);
};

/** The lines of these documents, those of the first document first. */
export const linesOfDrafts = async (ctx: Ctx, drafts: { id: string }[]) => {
  const lines: Line[] = [];
  for (const some of inChunks(drafts, 100)) lines.push(...(await allOf(ctx, 'erp_material_issue_line', { material_issue: { $in: some.map(({ id }) => id) } })));
  const place = new Map(drafts.map((draft, i) => [draft.id, i]));
  return lines.sort((a, b) => place.get(a.material_issue)! - place.get(b.material_issue)! || a.line_number! - b.line_number!);
};

/**
 * The draft issues or returns of an order, by their numbers, with every line on the material that posting would put it on: rules 112 and 113. `material` is
 * undefined for a line that is for none of the order's.
 */
export const draftsOf = async (ctx: Ctx, work_order: string, kind: 'issue' | 'return', book: Book, items: Map<string, Item>): Promise<DraftLine[]> => {
  const drafts = (await allOf(ctx, 'erp_material_issue', { work_order, status: 'draft', kind })).sort((a, b) => (a.issue_number! < b.issue_number! ? -1 : 1));
  const documents = new Map(drafts.map((draft) => [draft.id, draft]));
  const lines = await linesOfDrafts(ctx, drafts);
  for (const [id, item] of await itemsOf(ctx, lines.filter((line) => !items.has(line.item!)) as { item: string }[])) items.set(id, item);
  const units = await unitsOf(ctx, lines, items);
  return lines.map((line) => {
    const { issue_number, warehouse } = documents.get(line.material_issue)!;
    const [item, batch, quantity] = [line.item!, line.batch || null, baseOfDraft(line, items, units)] as const;
    let material = line.material ? book.materials.find((one) => one.id === line.material && one.item === item) : undefined;
    // As posting does it, but that a line which posting would refuse is for no material. So is one that brings back more than was used beyond what holds have out: rule 214.
    if (!line.material) material = kind === 'issue' ? book.toIssue(item) || book.add(item, warehouse, book.materials.length + 1) : book.toReturn(item, batch, quantity, line.hold);
    if (material && quantity) book.move(material, batch, kind === 'issue' ? { issued: quantity } : { returned: quantity, hold: line.hold });
    return { document: issue_number!, warehouse, item, batch, quantity, material: material ? material.id : undefined, hold: line.hold || null };
  });
};
