import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import type { Row } from '../context.js';
import { dayText } from '../days.js';
import { goesWithSend, issuedHere } from '../outside/sending.js';
import { numbersOfAside, setAsideIn, upToTen, type Aside } from '../quality/set-aside.js';
import { outWith, sumOut } from '../quality/out-with-orders.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf, byId, rowsById } from '../records.js';
import { freeIn, placeOf, usableIn, type Place } from '../stock/reserved.js';
import { baseOfDraft, bookOf, draftsOf, itemsOf, linesOfDrafts, makeDrafts, unitsOf, usedOfBatches } from './issuing.js';
import { listOf, pressedOn, takeWorkOrder } from './work-orders.js';

type DraftedLine = AppRecordWrite<'erp_material_issue_line'>;
type ReasonOfAside = 'waiting' | 'held' | 'blocked';

/**
 * *Issue Materials*, rule 112. The order is held, so that a second person who presses at the same moment finds the drafts of the first. Stock is not: Post checks it again, and on two
 * orders both can be offered the same. A material can have what is reserved for it, and of what is free what drafts for others leave: those take their own
 * reservations first, so only what they take beyond that counts. A line that *Rework* made takes nothing of either, but is on its way to its material. What waits for inspection, is held or is of a blocked batch is not free, and is named. Where there is
 * some of that, no more than is usable goes on the drafts, also when more is reserved (rule 218 of docs/stages/06-quality/design.md).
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
    if (!byHand.length) throw { code: 'NOTHING_TO_ISSUE', ...(toSend.length ? { reason: 'sent', params: { document, items: listOf(toSend) } } : { reason: 'nothing_needed', params: { document } }) };
    const warehouses = await byId(ctx, 'erp_warehouse', byHand.map(({ warehouse }) => warehouse), ['code']);

    // What drafts hold: those of this order on their materials, those of others in full. Drafts for a finished or cancelled order hold nothing.
    const drafts = await draftsOf(ctx, id, 'issue', bookOf(now, items), items);
    const others = (await allOf(ctx, 'erp_material_issue', { status: 'draft', kind: 'issue', warehouse: { $in: [...warehouses.keys()] } })).filter(({ work_order }) => work_order !== id);
    const orders = await byId(ctx, 'erp_work_order', others.map(({ work_order }) => work_order), ['status']);
    const live = new Map(others.filter(({ work_order }) => ['draft', 'released'].includes(orders.get(work_order)!.status!)).map((draft) => [draft.id, draft]));
    const wanted = new Set(byHand.map(({ item }) => item));
    const theirs = (await linesOfDrafts(ctx, [...live.values()])).filter(({ item, hold }) => wanted.has(item!) && !hold) as (AppRecord<'erp_material_issue_line'> & { item: string })[];
    const units = await unitsOf(ctx, theirs, items);
    for (const line of theirs) {
      const { issue_number, warehouse } = live.get(line.material_issue)!;
      drafts.push({ document: issue_number!, warehouse, item: line.item, batch: line.batch, quantity: baseOfDraft(line, items, units), material: line.material || undefined, hold: null });
    }
    const named = new Map<string, Place & { reserved_quantity?: number | null }>([...(await rowsById(ctx, 'erp_work_order_material', theirs.map(({ material }) => material), ['item', 'warehouse', 'reserved_quantity']) as Map<string, Row & Place>), ...materials.map((material) => [material.id, material] as const)]);
    /** What is reserved in this place for the material that a line is for. In a draft for another order, a line that names none counts in full. */
    const reservedAt = (place: Place, material: string | undefined) => {
      const one = material && named.get(material);
      return one && placeOf(one) === placeOf(place) ? whole(one.reserved_quantity || 0) : 0;
    };

    const today = dayText(order.today);
    const free = await freeIn(ctx, byHand, today, []);
    const aside = await setAsideIn(ctx, byHand);
    const usable = aside.size ? await usableIn(ctx, byHand, today) : new Map<string, number>();
    const lacking = new Map<string, Aside & { item: string; warehouse: string }>();
    const sum = (lines: { quantity: number }[]) => lines.reduce((total, { quantity }) => total + quantity, 0);
    const made = new Map<string, DraftedLine[]>();
    const given: (Place & { material?: string; quantity: number })[] = [];
    const uncovered: { item: string; warehouse: string; quantity: number }[] = [];
    const missing = new Set<string>();
    const holding = new Set<string>();
    for (const material of byHand) {
      const item = items.get(material.item)!;
      const mine = drafts.filter((line) => line.material === material.id);
      const want = Math.max(0, whole(material.still_needed_quantity) - sum(mine));
      const freeHere = Math.max(0, free.get(placeOf(material))!);
      const reserved = whole(material.reserved_quantity || 0);
      const here = drafts.filter((line) => !line.hold && placeOf(line) === placeOf(material));
      const own = sum(here.filter((line) => line.material === material.id));
      /** What these lines for other materials take beyond what is reserved for those, by material. */
      const beyond = (lines: typeof given) => {
        const taken = new Map<string | undefined, number>();
        for (const line of lines) if (placeOf(line) === placeOf(material) && line.material !== material.id) taken.set(line.material, (taken.get(line.material) || 0) + line.quantity);
        return [...taken].reduce((total, [other, count]) => total + Math.max(0, count - reservedAt(material, other)), 0);
      };
      const kept = aside.get(placeOf(material));
      const mostUsable = kept ? [(usable.get(placeOf(material)) || 0) - own - sum(given.filter((line) => placeOf(line) === placeOf(material)))] : [];
      const quantity = Math.max(0, Math.min(want, reserved + Math.max(0, freeHere - beyond([...here, ...given])) - own, ...mostUsable));
      for (const line of mine) holding.add(line.document);
      if (quantity) {
        given.push({ item: material.item, warehouse: material.warehouse, material: material.id, quantity });
        const line = { material: material.id, item: material.item, unit: item.base_unit, base_unit: item.base_unit, quantity: fromWhole(quantity), base_units_per_unit: 1, base_quantity: fromWhole(quantity) };
        made.set(material.warehouse, [...(made.get(material.warehouse) || []), line]);
      }
      if (quantity === want) continue;
      uncovered.push({ item: item.code, warehouse: warehouses.get(material.warehouse)!.code, quantity: fromWhole(want - quantity) });
      // What it could have and is on a draft is held; the rest is not in the stock, or reserved for others.
      const held = Math.min(reserved, own) + Math.min(freeHere, Math.max(0, own - reserved) + beyond(here));
      if (held) for (const line of here.filter((line) => line.quantity && (line.material === material.id || beyond([line])))) holding.add(line.document);
      if (kept) lacking.set(placeOf(material), { item: item.code, warehouse: warehouses.get(material.warehouse)!.code, ...kept });
      if (want - quantity > held + (kept ? kept.waiting + kept.held + kept.blocked : 0)) missing.add(item.code);
    }

    if (!made.size) {
      const reasons = [
        ...(missing.size ? [{ reason: 'missing', params: { document, items: listOf([...missing]) } }] : []),
        ...(toSend.length ? [{ reason: 'sent', params: { document, items: listOf(toSend) } }] : []),
        ...(holding.size ? [{ reason: 'drafts', params: { document, drafts: listOf([...holding].sort()) } }] : []),
        ...(['waiting', 'held', 'blocked'] as ReasonOfAside[]).flatMap((reason) => {
          const goods = [...lacking.values()].filter((kept) => kept[reason]);
          const all = (list: 'inspections' | 'holds' | 'batches') => upToTen(goods.flatMap((kept) => kept[list]));
          return goods.length ? [{ reason, params: { document, items: listOf([...new Set(goods.map(({ item }) => item))]), inspections: all('inspections'), holds: all('holds'), batches: all('batches') } }] : [];
        }),
      ];
      throw reasons.length === 1 ? { code: 'NOTHING_TO_ISSUE', ...reasons[0] } : { code: 'NOTHING_TO_ISSUE', reasons, params: { document } };
    }
    const issues = await makeDrafts(ctx, 'issue', order, made);
    const outcome = [...(uncovered.length ? ['partly', ...(lacking.size ? ['aside'] : [])] : []), ...(toSend.length ? ['sent'] : [])].join('_and_');
    return {
      id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', '),
      ...(outcome ? { outcome } : {}), ...(toSend.length ? { sent: listOf(toSend) } : {}),
      ...(uncovered.length ? { missing: listOf(uncovered.map(({ item, warehouse, quantity }) => item + ' ' + quantity + ' (' + warehouse + ')')) } : {}),
      ...(lacking.size ? { aside: listOf([...lacking.values()].map((kept) => kept.item + ' @ ' + kept.warehouse + ' (' + numbersOfAside(kept) + ')')) } : {}),
    };
  }, { require: true });
};

/**
 * *Return Materials*, rule 113: what was issued and has not come back, by material and batch, less what other drafts already bring back. It goes to the order's warehouse for materials.
 * An order that names none has a draft for each warehouse, and a material goes back to its own.
 *
 * What came from a hold has a line of its own for each hold, on a draft for the warehouse of the hold, and is held again when that is posted: rule 214 of docs/stages/06-quality/design.md.
 * It stands first, and what reports took counts for it: it was used all the same.
 */
export const returnMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx, 'erp_enter_issues');
  return ctx.api.transaction(async () => {
    const now = await takeWorkOrder(ctx, id);
    const { order, materials } = now;
    const document = order.order_number;
    const items = await itemsOf(ctx, materials);
    const used = await usedOfBatches(ctx, id);
    const { out: fromHolds } = await outWith(ctx, id);
    const book = bookOf(now, items, used, fromHolds);
    const drafts = await draftsOf(ctx, id, 'return', bookOf(now, items, used, fromHolds), items);
    const batches = await byId(ctx, 'erp_batch', [...used.keys()].map((key) => key.split('|')[1]), ['batch_number']);
    const numberOf = (batch: string | null) => (batch && batches.has(batch) ? batches.get(batch)!.batch_number : '');

    const made = new Map<string, DraftedLine[]>();
    const holding = new Set<string>();
    for (const material of materials) {
      const { base_unit, batch_tracked } = items.get(material.item)!;
      const out: [batch: string | null, count: number][] = batch_tracked
        ? [...used].filter(([key, count]) => key.startsWith(material.id + '|') && count > 0).map(([key, count]) => [key.split('|')[1], count] as [string, number])
        : [[null, whole(material.issued_quantity) - whole(material.returned_quantity)]];
      for (const [batch, count] of out.sort(([a], [b]) => (numberOf(a) < numberOf(b) ? -1 : 1))) {
        const held = drafts.filter((line) => line.material === material.id && line.batch === batch && line.quantity);
        const onDrafts = (hold: string | null) => held.reduce((sum, line) => sum + (line.hold === hold ? line.quantity : 0), 0);
        const add = (warehouse: string, left: number, more: DraftedLine = {}) => {
          if (left <= 0) return;
          const quantity = fromWhole(left);
          made.set(warehouse, [...(made.get(warehouse) || []), { material: material.id, item: material.item, batch, unit: base_unit, base_unit, quantity, base_units_per_unit: 1, base_quantity: quantity, ...more }]);
        };
        const out = book.outOf(material, batch);
        const others = count - sumOut(out);
        for (const line of held) if (line.hold ? sumOut(out.filter(({ hold }) => hold === line.hold)) > 0 : others > 0) holding.add(line.document);
        // Goods that came back before a return could name a hold are used no more, although nothing says that they are back on it.
        let used = book.usedOf(material, batch) - out.reduce((sum, { hold }) => sum + onDrafts(hold), 0);
        for (const { hold, warehouse, count: some } of out) {
          const left = Math.min(some - onDrafts(hold), used);
          add(warehouse, left, { hold, taken_off: [] });
          used -= Math.max(0, left);
        }
        add(order.material_warehouse || material.warehouse, others - onDrafts(null));
      }
    }
    if (!made.size)
      throw { code: 'NOTHING_TO_BRING_BACK', ...(holding.size ? { reason: 'drafts' } : {}), params: { document, ...(holding.size ? { drafts: listOf([...holding].sort()) } : {}) } };
    const issues = await makeDrafts(ctx, 'return', order, made);
    return { id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', ') };
  }, { require: true });
};
