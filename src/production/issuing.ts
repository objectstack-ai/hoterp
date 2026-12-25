import type { Release } from '../posting/reserved.js';
import type { OrderChanges } from './order-numbers.js';
import type { Material, Operation, WorkOrder } from './work-orders.js';

/**
 * What issues and returns do to the materials of a work order: rules 110 to 113 and 120 of docs/stages/04/design.md. The source text goes behind the posting
 * routine, `WORK_ORDERS`, `ORDER_NUMBERS` and `WORK_ORDER_BUTTONS`, in front of the actions of src/actions/material-issues.action.ts. ⛔ Never copy it by hand.
 *
 * Quantities are whole numbers here (src/posting/quantities.ts).
 */
export interface Issuing {
  /** The items of materials and lines, by id, in the Map `items` that is given or in a new one. */
  itemsOf(records: { item: string }[]): Promise<Map<string, Record<string, unknown>>>;
  /**
   * The materials of an order as they become while lines are put on them, one after the other. Nothing is written, and the records that are given stay as they are.
   * `usedOfBatch` is what `usedOfBatches` answers, for whatever brings goods back.
   */
  bookOf(now: { order: WorkOrder; materials: Material[]; operations: Operation[] }, items: Map<string, Record<string, unknown>>, usedOfBatch?: Map<string, number>): Book;
  /**
   * What the order has used of each batch of each material, by `batchKey`: rule 113. It counts the posted issues and returns, so the order has to be held. `except`
   * is the document that is being posted: its status has changed already.
   */
  usedOfBatches(work_order: string, except?: string): Promise<Map<string, number>>;
  batchKey(material: string, batch: string | null): string;
  /** The base quantity of a line of a draft, zero for one that posting will refuse. `units` are the other units of the items, by item and unit. */
  baseOfDraft(line: Record<string, unknown>, items: Map<string, Record<string, unknown>>, units: Map<string, Record<string, unknown>>): number;
  /**
   * The draft issues or returns of an order, by their numbers, with every line on the material that posting would put it on: rules 112 and 113. `material` is
   * undefined for a line that is for none of the order's.
   */
  draftsOf(work_order: string, kind: 'issue' | 'return', book: Book, items: Map<string, Record<string, unknown>>): Promise<DraftLine[]>;
  /**
   * Makes a draft of today for each warehouse with the lines that `lines` has for it, numbered from 1, and gives the documents. `besides` is what else each of them
   * says, from its place among them.
   */
  makeDrafts(kind: 'issue' | 'return', order: WorkOrder, lines: Map<string, Record<string, unknown>[]>, besides?: (i: number) => Record<string, unknown>): Promise<Record<string, unknown>[]>;
  /**
   * Writes records of an order that is held, each with other values. Many at once: a body that waits for one after the other loses some milliseconds at each. When
   * one is refused, the others are waited for before the transaction ends.
   */
  updateAll(object: string, records: { id: string }[]): Promise<void>;
}
export interface Book {
  materials: Material[];
  /** The material that a line of an issue goes to when it names an item only: the first that still needs something, or else the first. */
  toIssue(item: string): Material | undefined;
  /** The same for a return: the first of which at least that much of the batch was used. */
  toReturn(item: string, batch: string | null, quantity: number): Material | undefined;
  /** How much of a material, or of a batch of it, the order has used by now. */
  usedOf(material: Material, batch: string | null): number;
  /** Adds a material that nobody planned: rule 110. */
  add(item: string, warehouse: string, line_number: number): Material;
  /**
   * Puts a quantity on a material. Taking it back is a quantity below zero. What is issued in the warehouse of the material, `from`, uses up its own reservation first
   * (rule 124), and then as far as needed those of the other materials that it is issued for; in any case that is cut to what is still needed.
   */
  move(material: Material, batch: string | null, quantity: { issued?: number; returned?: number; from?: string }): void;
  /** For `postRows({ releases })`: what the materials have lost of their reservations by it, and what those that were issued may give up for each other. */
  releases(): Release[];
  /** What has changed on the materials that the order had, for `updateAll`. Read it in `check`: only then it is known what they gave up. */
  changes(): (Partial<Material> & { id: string })[];
  /** What changes on the outside operations, for `writeNumbers`: whether there is something to send follows the materials, and other numbers what was sent. */
  outside(): OrderChanges['operations'];
  /** The materials that were added, each with an `id` that is only good in here. */
  added: Material[];
}
export interface DraftLine {
  document: string;
  warehouse: string;
  item: string;
  batch: string | null;
  quantity: number;
  material: string | undefined;
}

export const ISSUING = `
const Issue = ctx.api.object('erp_material_issue');
const IssueLine = ctx.api.object('erp_material_issue_line');
const itemsOf = (records) => byId('erp_item', records.map(({ item }) => item));
const batchKey = (material, batch) => material + '|' + (batch || '-');
const updateAll = async (object, records) => {
  for (const some of inChunks(records, 100)) {
    const refused = (await Promise.allSettled(some.map((record) => ctx.api.object(object).update(record)))).find(({ status }) => status === 'rejected');
    if (refused) throw refused.reason;
  }
};
const makeDrafts = async (kind, order, made, besides = () => ({})) => {
  const issues = [];
  for (const [warehouse, lines] of made) {
    const issue = await Issue.insert({ ...besides(issues.length), kind, work_order: order.id, base_unit: order.base_unit, warehouse, issue_date: dayOnly(order.today), last_line_number: lines.length });
    const numbered = lines.map((line, i) => ({ ...line, material_issue: issue.id, line_number: i + 1 }));
    for (const some of inChunks(numbered, 100)) await IssueLine.insert(some);
    issues.push(issue);
  }
  return issues;
};
/** Every record, read page by page. */
const every = async (object, where) => {
  const found = [];
  for (let page; !page || page.length === 1000; found.push(...page))
    page = await ctx.api.object(object).find({ where: page ? { $and: [where, { id: { $gt: page[page.length - 1].id } }] } : where, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
  return found;
};

const bookOf = ({ order, materials: before, operations }, items, usedOfBatch = new Map()) => {
  const materials = before.map((material) => ({ ...material }));
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  const changed = new Map();
  const added = [];
  const batches = new Map(usedOfBatch);
  const issuedFor = new Set();
  const shared = [];
  const usedOf = (material, batch) => (batch ? batches.get(batchKey(material.id, batch)) || 0 : whole(material.used_quantity || 0));
  return {
    materials, added, usedOf,
    toIssue: (item) => materials.find((one) => one.item === item && whole(one.still_needed_quantity || 0) > 0) || materials.find((one) => one.item === item),
    toReturn: (item, batch, quantity) => materials.find((one) => one.item === item && usedOf(one, batch) >= quantity),
    add: (item, warehouse, line_number) => {
      const { base_unit, decimals: places } = items.get(item);
      decimals.set(item, Number(places));
      const none = Object.fromEntries(['base', 'planned', 'required', 'issued', 'returned', 'taken', 'used', 'owed', 'still_needed', 'reserved', 'more_than_planned'].map((name) => [name + '_quantity', 0]));
      const material = { id: 'added ' + line_number, line_number, item, warehouse, base_unit, waste_percent: 0, how_taken: 'by_hand', operation: null, released: true, ...none };
      materials.push(material);
      added.push(material);
      return material;
    },
    move: (material, batch, { issued = 0, returned = 0, from }) => {
      const now = {};
      if (issued) now.issued_quantity = fromWhole(whole(material.issued_quantity || 0) + issued);
      if (returned) now.returned_quantity = fromWhole(whole(material.returned_quantity || 0) + returned);
      const reserved = whole(material.reserved_quantity || 0);
      if (issued > 0 && reserved && from === material.warehouse) {
        now.reserved_quantity = fromWhole(Math.max(0, reserved - issued));
        issuedFor.add(material.id);
      }
      Object.assign(material, now);
      const [{ id, ...follows } = {}] = numbersOf({ order, operations, materials: [material], decimals }).materials;
      Object.assign(material, follows);
      if (batch) batches.set(batchKey(material.id, batch), usedOf(material, batch) + issued - returned);
      changed.set(material.id, { ...changed.get(material.id), ...now, ...follows, id: material.id });
    },
    outside: () => (operations.some(({ service }) => service) ? numbersOf({ order, operations, materials, decimals }).operations : []),
    releases: () => {
      const used = before.flatMap(({ id, item, warehouse, reserved_quantity }) => {
        const left = whole(materials.find((one) => one.id === id).reserved_quantity || 0);
        if (left && issuedFor.has(id)) shared.push({ item, warehouse, order_line: id, quantity: left, if_needed: true });
        const quantity = whole(reserved_quantity || 0) - left;
        return quantity > 0 ? [{ item, warehouse, order_line: id, quantity }] : [];
      });
      return [...used, ...shared];
    },
    changes: () => {
      for (const { order_line: id, quantity } of shared)
        if (quantity) changed.set(id, { ...changed.get(id), reserved_quantity: fromWhole(whole(materials.find((one) => one.id === id).reserved_quantity) - quantity) });
      return [...changed.values()].filter(({ id }) => !added.some((one) => one.id === id));
    },
  };
};

const usedOfBatches = async (work_order, except) => {
  const used = new Map();
  const posted = (await every('erp_material_issue', { work_order, status: 'posted' })).filter((one) => one.id !== except);
  for (const [kind, sign] of [['issue', 1], ['return', -1]])
    for (const some of inChunks(posted.filter((one) => one.kind === kind), 100)) {
      const sums = await IssueLine.aggregate({
        where: { material_issue: { $in: some.map(({ id }) => id) }, batch: { $ne: null } },
        groupBy: ['material', 'batch', 'base_unit'], // the platform adds no quantities without the unit
        aggregations: [{ function: 'sum', field: 'base_quantity', alias: 'sum' }],
      });
      for (const { material, batch, sum } of sums) used.set(batchKey(material, batch), (used.get(batchKey(material, batch)) || 0) + sign * whole(sum));
    }
  return used;
};

const unitsOf = async (lines, items) => {
  const units = new Map();
  const others = [...new Set(lines.filter((line) => line.unit !== items.get(line.item).base_unit).map((line) => line.item))];
  for (const some of inChunks(others, 100)) for (const unit of await every('erp_item_unit', { item: { $in: some } })) units.set(unit.item + '|' + unit.unit, unit);
  return units;
};
const baseOfDraft = (line, items, units) => {
  const { refusal, base_quantity } = baseQuantity(line, items.get(line.item), units.get(line.item + '|' + line.unit));
  return refusal ? 0 : whole(base_quantity);
};
/** The lines of these documents, those of the first document first. */
const linesOfDrafts = async (drafts) => {
  const lines = [];
  for (const some of inChunks(drafts, 100)) lines.push(...(await every('erp_material_issue_line', { material_issue: { $in: some.map(({ id }) => id) } })));
  const place = new Map(drafts.map((draft, i) => [draft.id, i]));
  return lines.sort((a, b) => place.get(a.material_issue) - place.get(b.material_issue) || a.line_number - b.line_number);
};
const draftsOf = async (work_order, kind, book, items) => {
  const drafts = (await every('erp_material_issue', { work_order, status: 'draft', kind })).sort((a, b) => (a.issue_number < b.issue_number ? -1 : 1));
  const documents = new Map(drafts.map((draft) => [draft.id, draft]));
  const lines = await linesOfDrafts(drafts);
  for (const [id, item] of await itemsOf(lines.filter((line) => !items.has(line.item)))) items.set(id, item);
  const units = await unitsOf(lines, items);
  return lines.map((line) => {
    const { issue_number: document, warehouse } = documents.get(line.material_issue);
    const [item, batch, quantity] = [line.item, line.batch || null, baseOfDraft(line, items, units)];
    let material = line.material && book.materials.find((one) => one.id === line.material && one.item === item);
    // As posting does it, but that a line which posting would refuse is for no material.
    if (!line.material) material = kind === 'issue' ? book.toIssue(item) || book.add(item, warehouse, book.materials.length + 1) : book.toReturn(item, batch, quantity);
    if (material && quantity) book.move(material, batch, kind === 'issue' ? { issued: quantity } : { returned: quantity });
    return { document, warehouse, item, batch, quantity, material: material ? material.id : undefined };
  });
};
`;
