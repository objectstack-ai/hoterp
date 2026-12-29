import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { lockedFor } from '../approvals/waiting.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { askedQuantity, fromWhole, leftBeside, whole } from '../quantities.js';
import { byId, compare, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { namedByOrders, takeRequestLines, unitsOf } from '../requests/requests.js';
import { allDrafts, listed, withDrafts } from '../stock/low-levels.js';
import { chosenSupplier, chosenWarehouse, isActive, makeOrders, type LineToOrder } from './draft-orders.js';

type RequestLine = AppRecord<'erp_purchase_request_line'>;

interface Chosen extends Ticked {
  supplier?: string | null;
  /** For the lines that have none. */
  warehouse?: string | null;
}
/**
 * *Order* on ticked lines of requests, rule 47: draft purchase orders for what is open, one for each supplier.
 *
 * The requests are taken first. So of two who order the same line the second waits and finds the draft of the first, and *Withdraw* finds the draft or is
 * found by it. What a draft holds is `askedQuantity` of its line, and what is left beside half a piece is rounded up. A line that was confirmed, also on an
 * order that was reopened, is in *ordered* already.
 *
 * The warehouse that was chosen is written on a line of a stock item that has none, when it gets onto a draft. One that an order names already stays as it is, as with *Set Item*.
 */
export const orderRequested = async (input: Chosen, ctx: ActionContext<'erp_purchase_request_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_keep_purchase_orders');
  return ctx.api.transaction(async () => {
    const { lines, requests } = await takeRequestLines(ctx, ticked);
    if (lines.size !== new Set(ticked).size) throw { code: 'DOCUMENT_NOT_FOUND' };
    const requestOf = (line: RequestLine) => requests.get(line.purchase_request)!;
    const picked = [...lines.values()].sort((a, b) => compare(requestOf(a).request_number!, requestOf(b).request_number!) || a.line_number! - b.line_number!);
    const chosen = await chosenSupplier(ctx, input.supplier, requestOf(picked[0]).organization_id);
    const place = await chosenWarehouse(ctx, input.warehouse, requestOf(picked[0]).organization_id);
    const items = await byId(ctx, 'erp_item', picked.map((line) => line.item));
    const units = await unitsOf(ctx, [...items.keys()]);
    const suppliers = chosen ? new Map([[chosen.id, chosen]]) : await byId(ctx, 'erp_supplier', [...items.values()].map((item) => item.preferred_supplier));

    const naming: AppRecord<'erp_purchase_order_line'>[] = [];
    for (const some of inChunks([...lines.keys()], 100))
      for (let page: AppRecord<'erp_purchase_order_line'>[] | undefined; !page || page.length === 1000; naming.push(...page))
        page = await ctx.api.object('erp_purchase_order_line').find({
          where: {
            purchase_request_line: { $in: some }, purchase_order: { status: 'draft' }, confirmed: { $ne: true }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}),
          },
          orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
          fields: ['id', 'line_number', 'item', 'quantity', 'unit', 'purchase_order', 'purchase_request_line'],
        });
    // A submitted request waits only for an approval that the company has built itself: rule 351 of docs/stages/07/design.md.
    const waitsFor = new Map<string, string>();
    for (const { id, status } of requests.values()) {
      const people = status === 'submitted' ? await lockedFor(ctx, 'erp_purchase_request', id) : undefined;
      if (people !== undefined) waitsFor.set(id, people);
    }
    const named = await namedByOrders(ctx, picked.filter((line) => !line.warehouse).map(({ id }) => id));
    const orders = await byId(ctx, 'erp_purchase_order', naming.map((line) => line.purchase_order));
    const held = new Map<string, { quantity: bigint; drafts: string[] }>();
    for (const line of naming) {
      // Of another item only until Confirm, which refuses it.
      const item = items.get(line.item) ?? (await byId(ctx, 'erp_item', [line.item])).get(line.item)!;
      const unit = units.get(line.item + '|' + line.unit) ?? (await unitsOf(ctx, [line.item])).get(line.item + '|' + line.unit);
      const asked = askedQuantity(line, item, unit);
      if (!asked) continue;
      const { quantity, drafts } = held.get(line.purchase_request_line!) ?? { quantity: 0n, drafts: [] };
      held.set(line.purchase_request_line!, { quantity: quantity + asked, drafts: [...drafts, orders.get(line.purchase_order)!.order_number!] });
    }

    /** Rule 36 with Submit in place of Confirm: in the unit of the line if that comes out exactly and holds what it held then, else in the base unit. */
    const inUnitOfLine = (line: RequestLine, item: AppRecord<'erp_item'>, quantity: number) => {
      const base = { quantity: fromWhole(quantity), unit: item.base_unit, base_units_per_unit: 1 };
      const each = whole(line.base_units_per_unit);
      const unit = units.get(item.id + '|' + line.unit);
      if (line.unit === item.base_unit || !unit || whole(unit.base_units_per_unit) !== each) return base;
      const asked = { unit: line.unit!, base_units_per_unit: line.base_units_per_unit! };
      if (quantity === whole(line.base_quantity)) return { ...asked, quantity: Number(line.quantity) };
      const count = BigInt(quantity) * 100000n;
      return count % BigInt(each) === 0n ? { ...asked, quantity: fromWhole(Number(count / BigInt(each))) } : base;
    };

    interface Left {
      line: string;
      drafts: string[];
    }
    const left = { not_open: [] as Left[], waits: [] as Left[], no_item: [] as Left[], drafts: [] as Left[], item_inactive: [] as Left[], no_warehouse: [] as Left[], named: [] as Left[], no_supplier: [] as Left[] };
    const partly: Left[] = [];
    const waiting: { line: string; people: string }[] = [];
    const bySupplier = new Map<string, LineToOrder[]>();
    /** Lines that get the warehouse, by their units. */
    const placed = new Map<string, string[]>();
    for (const line of picked) {
      const item = items.get(line.item!);
      const { request_number, status } = requestOf(line);
      const line_name = request_number + ' · ' + line.line_number + (item ? ' ' + item.code : '');
      const { quantity: there, drafts: numbers } = held.get(line.id) ?? { quantity: 0n, drafts: [] };
      const one = { line: line_name, drafts: [...new Set(numbers)].sort(compare) };
      const leave = (why: keyof typeof left) => left[why].push(one);
      if (status !== 'submitted') { leave('not_open'); continue; }
      if (!item || line.base_quantity == null) { leave('no_item'); continue; }
      const quantity = leftBeside(whole(line.open_quantity), there, item);
      if (quantity <= 0) { leave(one.drafts.length ? 'drafts' : 'not_open'); continue; }
      if (waitsFor.has(line.purchase_request)) { leave('waits'); waiting.push({ line: line_name, people: waitsFor.get(line.purchase_request)! }); continue; }
      if (item.active === false) { leave('item_inactive'); continue; } // made inactive after it was asked for: Confirm would refuse the draft
      const without = item.kind !== 'service' && !line.warehouse;
      if (without && named.has(line.id)) { leave('named'); continue; }
      if (without && !place) { leave('no_warehouse'); continue; }
      const supplier = chosen ? chosen.id : item.preferred_supplier;
      if (!supplier || !isActive(suppliers.get(supplier))) { leave('no_supplier'); continue; }
      if (one.drafts.length) partly.push(one);
      if (without) placed.set(line.base_unit + '|' + line.unit, [...(placed.get(line.base_unit + '|' + line.unit) ?? []), line.id]);
      bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), {
        item: item.id, warehouse: without ? place!.id : line.warehouse || null, base_unit: item.base_unit, purchase_request_line: line.id, sales_order_line: line.sales_order_line || null,
        work_order_material: line.work_order_material || null,
        ...inUnitOfLine(line, item, quantity),
      }]);
    }
    /** Left alone for another reason, and drafts ask for a part of them. */
    const besides = [...left.no_item, ...left.waits, ...left.item_inactive, ...left.no_warehouse, ...left.named, ...left.no_supplier].filter(({ drafts }) => drafts.length);
    const lineNames = (some: Left[]) => (some.length ? listed(some.map(({ line }) => line)) : undefined);
    if (!bySupplier.size) {
      const found = (Object.keys(left) as (keyof typeof left)[]).filter((why) => left[why].length)
        .map((why): Finding => ({ reason: why, params: { items: lineNames(left[why])!, ...(why === 'drafts' ? { drafts: allDrafts(left.drafts) } : {}), ...(why === 'waits' ? { people: [...new Set(waiting.map(({ people }) => people))].join(', ') } : {}) } }));
      if (besides.length) found.push({ reason: 'part_on_drafts', params: { items: lineNames(besides)!, drafts: allDrafts(besides) } });
      refuseAll('NOTHING_TO_ORDER', found, {}, null, 8); // all there are: each of them names lines or drafts that the reader has to know
    }
    // ⛔ Only lines with the same units at once: the hook of the line writes its units into what is saved, and all lines of one write get those of one of them.
    for (const ids of placed.values())
      for (const some of inChunks(ids, 100)) await ctx.api.object('erp_purchase_request_line').update({ warehouse: place!.id }, { multi: true, where: { id: { $in: some } } });
    return makeOrders(ctx, bySupplier, suppliers, {
      on_drafts: withDrafts(left.drafts),
      partly: withDrafts(partly),
      waits: waiting.length ? waiting : undefined,
      no_supplier: lineNames(left.no_supplier),
      no_warehouse: lineNames(left.no_warehouse),
      named: lineNames(left.named),
      no_item: lineNames(left.no_item),
      item_inactive: lineNames(left.item_inactive),
      not_open: lineNames(left.not_open),
      part_on_drafts: withDrafts(besides),
    });
  }, { require: true });
};
