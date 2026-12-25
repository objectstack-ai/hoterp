import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { takeInspectionPlan } from '../locks.js';
import { serviceFindings } from '../outside/operations.js';
import { mayPressOn, pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { inactivePlansOf } from '../quality/workshop/plan-of-operation.js';
import { compare, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { madeRefusal, materialQuantity, nextVersion, takeItem } from './bills.js';

type OfBills = 'erp_bill_of_materials' | 'erp_bill_of_materials_line' | 'erp_bill_of_materials_operation' | 'erp_item' | 'erp_item_unit';

/** All that fits a condition, however many. */
const every = async <O extends OfBills>(ctx: Ctx, object: O, where: Record<string, unknown>): Promise<AppRecord<O>[]> => {
  const rows = rowsOf(ctx, object);
  const found: Row[] = [];
  for (let page: Row[] | undefined; !page || page.length === 1000; found.push(...page))
    page = await rows.find({ where: { ...where, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
  return found as unknown as AppRecord<O>[];
};

const withAny = async <O extends OfBills>(ctx: Ctx, object: O, field: string, ids: (string | null)[], where: Record<string, unknown> = {}): Promise<AppRecord<O>[]> => {
  const found: AppRecord<O>[] = [];
  for (const some of inChunks([...new Set(ids)], 100)) found.push(...(await every(ctx, object, { ...where, [field]: { $in: some } })));
  return found;
};

const nameOf = ({ item_code, version }: AppRecord<'erp_bill_of_materials'>) => item_code + ' · ' + version;

/** Follows the active bills from the materials down. Answers the way back to the product, or undefined. */
const circleOf = async (ctx: Ctx, product: string, materials: string[]): Promise<string[] | undefined> => {
  const madeInto = new Map(materials.map((item) => [item, product]));
  if (madeInto.has(product)) return [product, product];
  const wayTo = (item: string): string[] => (item === product ? [product] : [...wayTo(madeInto.get(item)!), item]);
  for (let level = [...madeInto.keys()]; level.length; ) {
    const active = new Map((await withAny(ctx, 'erp_bill_of_materials', 'item', level, { status: 'active' })).map((bill) => [bill.id, bill.item]));
    level = [];
    for (const line of await withAny(ctx, 'erp_bill_of_materials_line', 'bill', [...active.keys()])) {
      const parent = active.get(line.bill)!;
      if (line.item === product) return [...wayTo(parent), product];
      if (madeInto.has(line.item)) continue;
      madeInto.set(line.item, parent);
      level.push(line.item);
    }
  }
  return undefined;
};

/** Names in one text, and what is left out of a long list as '…'. */
const listed = (names: string[]) => names.slice(0, 20).join(', ') + (names.length > 20 ? ' …' : '');

/**
 * *Activate*, rule 102. What it refuses, it refuses by what it reads while it holds the bill: a line saved before that is seen here, and one saved later is refused by the hook.
 *
 * **Several** are activated one after the other, each in a transaction of its own, by item code and then by version, so that of two versions of one item the
 * higher one is active in the end. The first that is refused ends it: those before it are active, and those after it are as they were. So does the time: after
 * half of what the platform gives a button none is begun any more, and the rest of it is for the one under way. One of 200 materials takes up to 5 seconds.
 * One that is active already is passed over, and so is one that a higher ticked version has retired, because on 19.0.0 the list keeps its rows and their ticks
 * after a refusal (objectstack-ai/objectstack#45103), and Activate is pressed again with them.
 *
 * It takes the product, and no item below it. So two bills activated at the same moment can make each other's product, which the design accepts (*Order of
 * writes*). ⛔ Whatever follows bills therefore stops at an item that it has already seen.
 */
export const activateBills = async (input: Ticked, ctx: ActionContext<'erp_bill_of_materials', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_keep_bills');
  const begun = Date.now();
  const done: string[] = [];
  /** Of several ticked, the first sentence says how far it came. */
  const refuse = (found: Finding[], params: Record<string, string>) => {
    const howFar = done.length ? { reason: 'others_active', params: { count: String(done.length), bills: listed(done) } } : { reason: 'none_active' };
    refuseAll('BILL_NOT_ACTIVATED', ticked.length > 1 ? [howFar, ...found] : found, params);
  };
  /** Answers false when somebody has just changed the bill, and then nothing is written and it is read again; and 'passed' when there is nothing to do. */
  const activate = async (id: string, item: string): Promise<false | 'passed' | 'activated'> => {
    const product = await takeItem(ctx, item);
    const bill = await ctx.api.object('erp_bill_of_materials').findOne({ where: { id } });
    if (!product || !bill) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (bill.item !== item) return false; // a draft that has just got another product
    const params = { item: product.code, version: String(bill.version) };
    if (bill.status === 'active') {
      if (ticked.length === 1) throw { code: 'BILL_ALREADY_ACTIVE', params };
      return 'passed';
    }
    if (bill.status === 'retired' && ticked.length > 1) {
      const active = await ctx.api.object('erp_bill_of_materials').findOne({ where: { item, status: 'active' } });
      if (active && active.version! > bill.version! && ticked.includes(active.id)) return 'passed';
    }
    // From here on nobody changes its lines.
    if ((await ctx.api.object('erp_bill_of_materials').update({ status: bill.status }, { multi: true, where: { id, status: bill.status, item } })) !== 1) return false;

    const first = bill.status === 'draft';
    const lines = (await every(ctx, 'erp_bill_of_materials_line', { bill: id })).sort((a, b) => a.line_number! - b.line_number!);
    const operations = (await every(ctx, 'erp_bill_of_materials_operation', { bill: id })).sort((a, b) => a.operation_number - b.operation_number);
    const circle = await circleOf(ctx, item, lines.map((line) => line.item));
    const items = new Map((await withAny(ctx, 'erp_item', 'id', [item, ...lines.map((line) => line.item), ...operations.map(({ service }) => service).filter(Boolean), ...(circle ?? [])])).map((one) => [one.id, one]));
    const last = operations[operations.length - 1];
    const isReported = (operation: (typeof operations)[number]) => Boolean(operation.reported || operation.plan || (first && operation === last));
    const found: Finding[] = [];
    const unless = (holds: boolean, reason: string, own?: Record<string, string>) => holds || found.push({ reason, params: own });

    unless(product.active !== false, 'product_inactive');
    if (bill.base_unit !== product.base_unit) unless(false, 'product_unit');
    else unless(!first || !madeRefusal(product, bill.makes), 'product_quantity');
    unless(lines.length > 0, 'no_lines');
    unless(lines.length <= 200, 'too_many_lines', { lines: String(lines.length) });
    unless(operations.length <= 50, 'too_many_operations', { operations: String(operations.length) });
    const numbers = operations.map(({ operation_number }) => operation_number);
    for (const number of new Set(numbers.filter((number, i) => numbers.indexOf(number) !== i))) unless(false, 'same_number', { number: String(number) });
    // Rule 271 of docs/stages/05/design.md.
    for (const { service, operation_number, name } of operations)
      if (service) for (const { reason, params } of serviceFindings(operation_number + ' ' + name, items.get(service)!, product)) unless(false, reason, params);

    // Rule 101 once more: an item or a unit may have changed since the line was saved.
    const units = new Map<string, AppRecord<'erp_item_unit'>>();
    if (first)
      for (const unit of await withAny(ctx, 'erp_item_unit', 'item', lines.filter((line) => line.unit !== items.get(line.item)!.base_unit).map((line) => line.item)))
        units.set(unit.item + '|' + unit.unit, unit);
    const converted: ({ id: string } & AppRecordWrite<'erp_bill_of_materials_line'>)[] = [];
    for (const line of lines) {
      const material = items.get(line.item)!;
      const own = { line: String(line.line_number), material: material.code };
      unless(material.active !== false, 'material_inactive', own);
      if (line.base_unit !== material.base_unit) unless(false, 'material_unit', own);
      else if (first) {
        const { refusal, ...quantities } = materialQuantity(line, material, units.get(line.item + '|' + line.unit));
        if (refusal?.code === 'UNIT_NOT_OF_ITEM') unless(false, 'unit_gone', { ...own, unit: String(line.unit) });
        else unless(!refusal && material.kind !== 'service', 'material_quantity', own);
        converted.push({ id: line.id, ...quantities });
      }
      unless(line.how_taken !== 'when_reported' || !material.batch_tracked, 'batches', own);
      if (!line.operation) continue;
      const operation = operations.find((one) => one.id === line.operation);
      if (!operation) unless(false, 'operation_elsewhere', own);
      else unless(isReported(operation), 'operation_not_reported', { ...own, operation: operation.operation_number + ' ' + operation.name });
    }
    for (const { operation, plan } of await inactivePlansOf(operations, (id) => takeInspectionPlan(ctx, id))) unless(false, 'plan_inactive', { operation: operation.operation_number + ' ' + operation.name, plan });
    unless(!circle, 'circle', { items: circle! && circle.map((one) => items.get(one)!.code).join(', ') });
    if (found.length) refuse(found, params);

    for (const line of converted) await ctx.api.object('erp_bill_of_materials_line').update(line);
    for (const operation of operations) if (isReported(operation) && !operation.reported) await ctx.api.object('erp_bill_of_materials_operation').update({ id: operation.id, reported: true });
    for (const other of await ctx.api.object('erp_bill_of_materials').find({ where: { item, status: 'active' }, limit: 10 })) await ctx.api.object('erp_bill_of_materials').update({ id: other.id, status: 'retired', active_key: null });
    await ctx.api.object('erp_bill_of_materials').update({ id, status: 'active', active_key: item, item_code: product.code });
    return 'activated';
  };
  const chosen = await withAny(ctx, 'erp_bill_of_materials', 'id', ticked);
  if (chosen.length !== new Set(ticked).size) throw { code: 'DOCUMENT_NOT_FOUND' };
  chosen.sort((a, b) => compare(a.item_code!, b.item_code!) || a.version! - b.version!);
  for (let [i, bill] of chosen.entries()) {
    if (done.length && Date.now() - begun > 15_000)
      refuseAll('BILL_NOT_ACTIVATED', [{ reason: 'time_is_up', params: { count: String(done.length), bills: listed(done), left: String(chosen.length - i) } }]);
    let answer: Awaited<ReturnType<typeof activate>>;
    for (let tries = 1; !(answer = await ctx.api.transaction(() => activate(bill.id, bill.item), { require: true })); tries++) {
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: nameOf(bill) } };
      bill = (await ctx.api.object('erp_bill_of_materials').findOne({ where: { id: bill.id } })) ?? bill;
    }
    if (answer === 'activated') done.push(nameOf(bill));
  }
  if (!done.length) refuseAll('BILL_NOT_ACTIVATED', [{ reason: 'already_active' }]);
  return { bills: listed(done) };
};

/**
 * *New Version*, rule 103: a draft with the materials and operations of a version that was activated, and the next version number. It refuses nothing that Activate would
 * refuse, because a draft is there to be corrected: a unit that the item has lost stays on its line. The attachments stay behind, as with *Copy* of a movement;
 * because a work order shows those of its bill, the message says so when there are any.
 *
 * The lines pass their hook by, which would take 0.1 s for each, so this writes what the hook does. They keep their numbers.
 */
export const newBillVersion = async (_input: unknown, ctx: ActionContext<'erp_bill_of_materials', unknown>) => {
  pressedBy(ctx, 'erp_keep_bills');
  return ctx.api.transaction(async () => {
    // The product of an activated bill does not change, and a draft is refused below.
    const product = await takeItem(ctx, ctx.record.item);
    const bill = await ctx.api.object('erp_bill_of_materials').findOne({ where: { id: ctx.recordId } });
    if (!product || !bill) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (bill.status === 'draft') throw { code: 'BILL_IS_DRAFT', params: { item: product.code, version: String(bill.version) } };

    const { item, makes, may_exceed_percent, note, last_line_number } = bill;
    const version = await nextVersion(ctx, item);
    const { id } = await ctx.api.object('erp_bill_of_materials').insert({ item, version, makes, may_exceed_percent, note, last_line_number });
    const copies = new Map<string, string>();
    for (const operation of (await every(ctx, 'erp_bill_of_materials_operation', { bill: bill.id })).sort((a, b) => a.operation_number - b.operation_number)) {
      const { operation_number, name, work_center, setup_minutes, minutes, reported, plan, instructions, service } = operation;
      copies.set(operation.id, (await ctx.api.object('erp_bill_of_materials_operation').insert({ bill: id, operation_number, name, work_center, setup_minutes, minutes, reported, plan, instructions, service })).id);
    }
    const lines = (await every(ctx, 'erp_bill_of_materials_line', { bill: bill.id })).sort((a, b) => a.line_number! - b.line_number!)
      .map(({ line_number, item, quantity, unit, base_unit, waste_percent, how_taken, operation }) => (
        { bill: id, line_number, item, quantity, unit, base_unit, waste_percent, how_taken, operation: operation ? copies.get(operation) : null }));
    for (const some of inChunks(lines, 100)) await ctx.api.object('erp_bill_of_materials_line').insert(some);

    const attached = async (parent_object: string, ids: string[]) => ids.length > 0 && Boolean(await ctx.api.object('sys_attachment').findOne({ where: { parent_object, parent_id: { $in: ids } }, fields: ['id'] }));
    const stay = (await attached('erp_bill_of_materials', [bill.id])) || (await attached('erp_bill_of_materials_operation', [...copies.keys()]));
    return { id, version, old_version: bill.version, outcome: stay ? 'attachments_stay' : 'copied' };
  }, { require: true });
};
