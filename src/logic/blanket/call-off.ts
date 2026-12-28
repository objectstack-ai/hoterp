import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { BLANKET_PURCHASE_ORDER, BLANKET_SALES_ORDER } from '../drafts.js';
import { holdDocument } from '../goods/orders.js';
import { taxOnMadeOrder, type OnOrder } from '../money/tax-on-orders.js';
import { openTheOnly } from '../only-draft.js';
import { amountOf, totalOf } from '../orders/pricing.js';
import { supplierCodes } from '../orders/supplier-codes.js';
import { mayPressOn, pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { baseQuantity, fromWhole, inDecimals, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { unitsOf } from '../requests/requests.js';
import { listed, withDrafts } from '../stock/low-levels.js';
import { partyOf, type BlanketSide } from './blanket-as-saved.js';
import { KEEPS, type Blanket, type BlanketLine } from './blanket-buttons.js';
import { agreedPrice, asksOf } from './finding.js';

/**
 * *Call Off*: rule 328 of docs/stages/07/design.md. A draft order for each blanket order, with what is left of it less what drafts already ask for.
 *
 * The blanket orders are held first, by their ids, and what is left and what drafts ask for is read only then: whoever presses second waits, and finds the draft of the first. Everything is written in the
 * same transaction. The lines pass their hook by, as those of Copy, so what it would write is written here.
 */
type Units = Awaited<ReturnType<typeof unitsOf>>;
type Item = AppRecord<'erp_item'>;
interface CallsOff extends Ticked {
  /** In the agreed unit, when one line is ticked. */
  quantity?: number | null;
}

/** What drafts ask of these lines whose link was never confirmed, as a whole number that is not below it, and the numbers of the orders. */
export const onDrafts = async (ctx: Ctx, side: BlanketSide, ids: string[], items: Map<string, Item>, units: Units) => {
  const order = side.field === 'blanket_sales_order' ? 'sales_order' : 'purchase_order';
  const naming: Row[] = [];
  for (const some of inChunks(ids, 100))
    for (let page: Row[] | undefined; !page || page.length === 1000; naming.push(...page))
      page = await rowsOf(ctx, `erp_${order}_line`).find({
        where: { blanket_order_line: { $in: some }, [order]: { status: 'draft' }, confirmed_blanket_order_line: null, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        fields: ['id', 'line_number', 'item', 'quantity', 'unit', 'confirmed', 'unit_changed', 'base_units_per_unit', 'blanket_order_line', order],
      });
  const orders = await byId(ctx, `erp_${order}`, naming.map((line) => line[order]));
  const asked = new Map<string, { exact: bigint; drafts: Set<string> }>();
  for (const line of naming) {
    const exact = asksOf(line as never, items.get(line.item)!, units);
    if (!exact) continue;
    const sum = asked.get(line.blanket_order_line) ?? { exact: 0n, drafts: new Set<string>() };
    asked.set(line.blanket_order_line, { exact: sum.exact + exact, drafts: sum.drafts.add((orders.get(line[order]) as Row).order_number) });
  }
  return asked;
};

/**
 * Rule 36: in the agreed unit if that still holds what it held and the quantity is all that is agreed or comes out exactly, else in the base unit. All that is agreed is written as
 * agreed, and what somebody types as typed: rounded to the decimals of the item, neither may be a number of units any more.
 */
const written = (line: BlanketLine, item: Item, units: Units, { count, typed }: { count: number; typed?: number }) => {
  const each = whole(line.base_units_per_unit);
  const unit = units.get(item.id + '|' + line.unit);
  const inBaseUnit = { unit: item.base_unit, quantity: fromWhole(count), holds: 1 };
  if (line.unit === item.base_unit || !unit || whole(unit.base_units_per_unit) !== each) return inBaseUnit;
  const inUnit = (quantity: number) => ({ unit: line.unit, quantity, holds: Number(line.base_units_per_unit) });
  if (typed !== undefined) return inUnit(typed);
  if (count === whole(line.agreed_quantity)) return inUnit(Number(line.quantity));
  const exact = BigInt(count) * 100000n;
  return exact % BigInt(each) === 0n ? inUnit(fromWhole(Number(exact / BigInt(each)))) : inBaseUnit;
};

/** What goes on a draft: `count` in the base unit, and `typed` in the agreed unit where somebody typed it. */
interface Goes { line: BlanketLine; item: Item; count: number; typed?: number }

/** The draft of one blanket order. Its hook gives it what an order gets that is typed today. */
const draftOf = async (ctx: Ctx, side: BlanketSide, blanket: Blanket, whose: Row, lines: Goes[], units: Units) => {
  const kind = partyOf(side);
  const field = kind === 'customer' ? 'sales_order' : 'purchase_order';
  const Order = rowsOf(ctx, `erp_${field}`);
  const { id } = (await Order.insert({ [kind]: blanket[kind], currency: blanket.currency, last_line_number: lines.length, ...(blanket.warehouse ? { warehouse: blanket.warehouse } : {}) })) as Row;
  const order = (await Order.findOne({ where: { id } })) as Row;
  const codes = kind === 'supplier' ? await supplierCodes(ctx, blanket[kind], lines.map(({ item }) => item.id)) : undefined;
  const priced = lines.map((goes, i) => {
    const { line, item } = goes;
    const { holds, ...quantity } = written(line, item, units, goes);
    const made = {
      [field]: id, line_number: i + 1, item: item.id, description: line.description, ...quantity, base_unit: item.base_unit, price: agreedPrice(line, holds), discount: Number(line.discount ?? 0),
      warehouse: item.kind === 'service' ? null : order.warehouse || null, blanket_order_line: line.id, blanket_order: blanket.id, ...(codes ? { supplier_code: codes.get(item.id) ?? null } : {}),
    };
    return { ...made, amount: amountOf(made as never, order.currency) };
  });
  const total = totalOf(priced.map(({ amount }) => amount), order.currency);
  // What the function of ../money/ writes to the order as well.
  const onOrder: OnOrder = {};
  await taxOnMadeOrder(ctx, { order: order as never, whose: whose as { tax_rate?: string | null }, priced, total, onOrder });
  for (const page of inChunks(priced, 100)) await rowsOf(ctx, `erp_${field}_line`).insert(page);
  await Order.update({ id, total, ...onOrder });
  return { id: id as string, order: order.order_number as string, party: whose.name as string, lines: String(lines.length) };
};

/** What somebody types in the agreed unit, for one line of which `rest` is left beside the drafts with these numbers. */
type Typed = (one: { line: BlanketLine; item: Item; blanket: Blanket; rest: number; numbers: Set<string> }) => { count: number; typed: number };
const typedQuantity = (quantity: number): Typed => ({ line, item, blanket, rest, numbers }) => {
  const { refusal, base_quantity } = baseQuantity({ line_number: line.line_number, quantity, unit: line.unit }, item, { base_units_per_unit: line.base_units_per_unit });
  if (refusal) throw refusal;
  const count = whole(base_quantity);
  if (count <= rest) return { count, typed: quantity };
  const inWords = (some: number) => inDecimals(some, Number(item.decimals));
  const params = { line: String(line.line_number), blanket: blanket.order_number, item: item.code, quantity: inWords(count), left: inWords(rest) };
  if (numbers.size) throw { code: 'MORE_THAN_LEFT', reason: 'drafts', params: { ...params, drafts: listed([...numbers].sort(compare)) } };
  throw { code: 'MORE_THAN_LEFT', params };
};

/** `wanted` are the ids of lines, or of the one blanket order whose lines are all called off. `typed` is only for one line, and only its button declares what it refuses. */
const callOff = async (ctx: Ctx, side: BlanketSide, wanted: { blanket: string } | { lines: string[] }, typed?: Typed) => {
  const LINES = `${side.object}_line`;
  const kind = partyOf(side);
  let ids: string[];
  if ('blanket' in wanted) ids = [wanted.blanket];
  else {
    const first = await rowsById(ctx, LINES, wanted.lines, [side.field]);
    if (first.size !== new Set(wanted.lines).size) throw { code: 'DOCUMENT_NOT_FOUND' };
    ids = [...new Set([...first.values()].map((line) => line[side.field] as string))].sort(compare);
  }
  const held = new Map<string, Blanket>();
  for (const id of ids) held.set(id, (await holdDocument(ctx, side.object, id)) as Row as Blanket);
  const lines = ('blanket' in wanted
    ? await rowsOf(ctx, LINES).find({ where: { [side.field]: wanted.blanket }, limit: 1000 })
    : [...(await rowsById(ctx, LINES, wanted.lines)).values()]) as BlanketLine[];
  const blanketOf = (line: BlanketLine) => held.get(line[side.field])!;
  lines.sort((a, b) => compare(blanketOf(a).order_number, blanketOf(b).order_number) || a.line_number - b.line_number);
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const units = await unitsOf(ctx, [...items.keys()]);
  const asked = await onDrafts(ctx, side, lines.map(({ id }) => id), items, units);
  const parties = await rowsById(ctx, `erp_${kind}`, [...held.values()].map((blanket) => blanket[kind]));
  const warehouses = await rowsById(ctx, 'erp_warehouse', [...held.values()].flatMap(({ warehouse }) => (warehouse ? [warehouse] : [])));

  const left = { not_confirmed: [] as string[], not_running: [] as string[], party_inactive: [] as string[], warehouse_inactive: [] as string[], nothing_left: [] as string[], item_inactive: [] as string[] };
  const drafts: { line: string; drafts: string[] }[] = [];
  const goes = new Map<string, Goes[]>();
  for (const blanket of [...held.values()].sort((a, b) => compare(a.order_number, b.order_number))) {
    const today = dayText(blanket.today);
    const why = blanket.status !== 'confirmed' ? 'not_confirmed' : today < dayText(blanket.valid_from) || today > dayText(blanket.valid_through) ? 'not_running'
      : parties.get(blanket[kind])!.active === false ? 'party_inactive' : blanket.warehouse && warehouses.get(blanket.warehouse)!.active === false ? 'warehouse_inactive' : undefined;
    if (why) { left[why].push(blanket.order_number); continue; }
    for (const line of lines.filter((one) => blanketOf(one) === blanket)) {
      const item = items.get(line.item)!;
      const name = blanket.order_number + ' · ' + line.line_number + ' ' + item.code;
      const { exact, drafts: numbers } = asked.get(line.id) ?? { exact: 0n, drafts: new Set<string>() };
      if (numbers.size) drafts.push({ line: name, drafts: [...numbers].sort(compare) });
      if (item.active === false) { left.item_inactive.push(name); continue; }
      // Whole pieces of what is left: rounded up, Confirm would refuse the order.
      const step = 10 ** (5 - Number(item.decimals));
      const rest = Math.floor((whole(line.left_quantity) - Number((exact + 99999n) / 100000n)) / step) * step;
      if (rest <= 0) { left.nothing_left.push(name); continue; }
      goes.set(blanket.id, [...(goes.get(blanket.id) ?? []), { line, item, ...(typed?.({ line, item, blanket, rest, numbers }) ?? { count: rest }) }]);
    }
  }
  if (!goes.size) {
    const found = (Object.keys(left) as (keyof typeof left)[]).filter((why) => left[why].length).map((why): Finding => ({ reason: why === 'party_inactive' ? kind : why, params: { items: listed(left[why]) } }));
    if (drafts.length) found.push({ reason: 'drafts', params: { items: listed(drafts.map(({ line }) => line)), drafts: listed([...new Set(drafts.flatMap((one) => one.drafts))].sort(compare)) } });
    if (!found.length) throw { code: 'NOTHING_TO_CALL_OFF' };
    refuseAll('NOTHING_TO_CALL_OFF', found, {}, null, 7); // all there are
  }
  const made = [];
  for (const [id, some] of goes) made.push(await draftOf(ctx, side, held.get(id)!, parties.get(held.get(id)![kind])!, some, units));
  const said = (some: string[]) => (some.length ? listed(some) : undefined);
  return openTheOnly(kind === 'customer' ? 'erp_sales_order' : 'erp_purchase_order', made, {
    made: made.map(({ id: _, ...order }) => order), on_drafts: withDrafts(drafts), nothing_left: said(left.nothing_left), item_inactive: said(left.item_inactive), not_confirmed: said(left.not_confirmed),
    not_running: said(left.not_running), party_inactive: said(left.party_inactive), warehouse_inactive: said(left.warehouse_inactive),
  }, 'made');
};

const allOfIt = (ctx: ActionContext<BlanketSide['object'], unknown>, side: BlanketSide) => {
  pressedBy(ctx, KEEPS[side.object]);
  return ctx.api.transaction(() => callOff(ctx, side, { blanket: ctx.recordId }), { require: true });
};
const ofLines = (input: CallsOff, ctx: ActionContext<`${BlanketSide['object']}_line`, unknown>, side: BlanketSide) => {
  const lines = tickedOf(input, ctx);
  mayPressOn(ctx, lines, KEEPS[side.object]);
  if (input.quantity != null && new Set(lines).size > 1) throw { code: 'NOTHING_TO_CALL_OFF', reason: 'several' };
  return ctx.api.transaction(() => callOff(ctx, side, { lines }, input.quantity == null ? undefined : typedQuantity(Number(input.quantity))), { require: true });
};
export const callOffBlanketSalesOrder = (_input: unknown, ctx: ActionContext<'erp_blanket_sales_order', unknown>) => allOfIt(ctx, BLANKET_SALES_ORDER);
export const callOffBlanketPurchaseOrder = (_input: unknown, ctx: ActionContext<'erp_blanket_purchase_order', unknown>) => allOfIt(ctx, BLANKET_PURCHASE_ORDER);
export const callOffBlanketSalesOrderLines = (input: CallsOff, ctx: ActionContext<'erp_blanket_sales_order_line', unknown>) => ofLines(input, ctx, BLANKET_SALES_ORDER);
export const callOffBlanketPurchaseOrderLines = (input: CallsOff, ctx: ActionContext<'erp_blanket_purchase_order_line', unknown>) => ofLines(input, ctx, BLANKET_PURCHASE_ORDER);
