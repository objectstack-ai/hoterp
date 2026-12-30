import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import { numbersOfAside, setAsideIn, upToTen, type Aside } from '../quality/set-aside.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf, byId, rowsById } from '../records.js';
import type { Finding } from '../refusals.js';
import { freeIn, placeOf, usableIn, type Place } from '../stock/reserved.js';
import { baseOfDraft, bookOf, draftsOf, linesOfDrafts, unitsOf } from './issuing.js';
import { listOf, type Item, type Material, type takeWorkOrder } from './work-orders.js';

type ReasonOfAside = 'waiting' | 'held' | 'blocked';

/**
 * What the drafts of rule 112 of docs/stages/04/design.md take of the materials `byHand` of an order that is held: for *Issue Materials*, and for *Send* on an outside operation (rule 274 of
 * docs/stages/05/design.md). `items` are the items of all materials of the order.
 *
 * Stock is not held: Post checks it again, and on two orders both can be offered the same. A material can have what is reserved for it, and of what is free what drafts for others leave:
 * those take their own reservations first, so only what they take beyond that counts. A line that *Rework* made takes nothing of either, but is on its way to its material. What waits
 * for inspection, is held or is of a blocked batch is not free, and is named. Where there is some of that, no more than is usable goes on the drafts, also when more is reserved
 * (rule 218 of docs/stages/06-quality/design.md).
 *
 * Answers the lines for `makeDrafts`; the drafts that hold what is there; why something is missing, as `reasons` of a refusal; and for the answer of the button its `outcome` and `says`.
 */
export const handOut = async (ctx: Ctx, { order, materials, operations }: Awaited<ReturnType<typeof takeWorkOrder>>, byHand: Material[], items: Map<string, Item>) => {
  const document = order.order_number;
  const warehouses = await byId(ctx, 'erp_warehouse', byHand.map(({ warehouse }) => warehouse), ['code']);

  // What drafts hold: those of this order on their materials, those of others in full. Drafts for a finished or cancelled order hold nothing.
  const ofThisOrder = await draftsOf(ctx, order.id, 'issue', bookOf({ order, materials, operations }, items), items);
  const drafts = [...ofThisOrder];
  const others = (await allOf(ctx, 'erp_material_issue', { status: 'draft', kind: 'issue', warehouse: { $in: [...warehouses.keys()] } })).filter(({ work_order }) => work_order !== order.id);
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
  const made = new Map<string, AppRecordWrite<'erp_material_issue_line'>[]>();
  const given: (Place & { material?: string; quantity: number })[] = [];
  const uncovered: (Place & { quantity: number })[] = [];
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
    // Whichever material of this order the lines name: two materials can be of one item. Drafts for other orders do not count here, who posts first is served.
    const taken = [...ofThisOrder.filter((line) => !line.hold), ...given].filter((line) => placeOf(line) === placeOf(material));
    const mostUsable = kept ? [(usable.get(placeOf(material)) || 0) - sum(taken)] : [];
    const quantity = Math.max(0, Math.min(want, reserved + Math.max(0, freeHere - beyond([...here, ...given])) - own, ...mostUsable));
    for (const line of mine) holding.add(line.document);
    if (quantity) {
      given.push({ item: material.item, warehouse: material.warehouse, material: material.id, quantity });
      const line = { material: material.id, item: material.item, unit: item.base_unit, base_unit: item.base_unit, quantity: fromWhole(quantity), base_units_per_unit: 1, base_quantity: fromWhole(quantity) };
      made.set(material.warehouse, [...(made.get(material.warehouse) || []), line]);
    }
    if (quantity === want) continue;
    uncovered.push({ item: material.item, warehouse: material.warehouse, quantity: want - quantity });
    // What it could have and is on a draft is held; the rest is not in the stock, or reserved for others.
    const held = Math.min(reserved, own) + Math.min(freeHere, Math.max(0, own - reserved) + beyond(here));
    if (held) for (const line of here.filter((line) => line.quantity && (line.material === material.id || beyond([line])))) holding.add(line.document);
    if (kept) lacking.set(placeOf(material), { item: item.code, warehouse: warehouses.get(material.warehouse)!.code, ...kept });
  }

  /** What drafts leave out, less what is set aside there and what somebody can take back from a draft that has more than its material needs. Materials of one item and warehouse are looked at together. */
  const missing: { item: string; warehouse: string; quantity: number }[] = [];
  for (const place of new Set(uncovered.map(placeOf))) {
    const isHere = (one: Place) => placeOf(one) === place;
    const [first, ...others] = uncovered.filter(isHere);
    const here = drafts.filter((line) => !line.hold && isHere(line));
    let [kept, tooMuch, ofOrder] = [0, 0, 0]; // on drafts for these materials: what they need, and what is beyond that; and their reservations
    for (const material of byHand.filter(isHere)) {
      const own = drafts.filter((line) => line.material === material.id);
      const onDrafts = sum(own.filter((line) => !line.hold && isHere(line)));
      const needed = Math.min(onDrafts, Math.max(0, whole(material.still_needed_quantity) - (sum(own) - onDrafts)));
      const reserved = whole(material.reserved_quantity || 0);
      // What is reserved for a material that takes it from a draft elsewhere is not missing: that draft is named.
      const stillOpen = Math.max(0, whole(material.still_needed_quantity) - sum(own));
      kept += needed;
      tooMuch += onDrafts - needed + Math.max(0, reserved - needed - stillOpen);
      ofOrder += reserved;
    }
    const ours = new Set(byHand.map(({ id }) => id));
    const byMaterial = new Map<string | undefined, number>();
    for (const line of here) if (!ours.has(line.material!)) byMaterial.set(line.material, (byMaterial.get(line.material) || 0) + line.quantity);
    for (const [material, quantity] of byMaterial) tooMuch += Math.max(0, quantity - reservedAt(first, material));
    const left = free.get(place)! + ofOrder - kept - sum(given.filter(isHere));
    const onDrafts = Math.max(0, Math.min(left, tooMuch));
    const { waiting = 0, held = 0, blocked = 0 } = aside.get(place) || {};
    // What is set aside helps only as far as others have not reserved it and the drafts of this order do not count on it already.
    const setAside = Math.max(0, waiting + held + blocked + Math.min(0, left));
    const quantity = sum([first, ...others]) - onDrafts - setAside;
    if (quantity > 0) missing.push({ ...first, quantity });
  }

  const listed = (goods: typeof missing) => listOf(goods.map(({ item, warehouse, quantity }) => items.get(item)!.code + ' ' + fromWhole(quantity) + ' (' + warehouses.get(warehouse)!.code + ')'));
  const reasons: Required<Finding>[] = [
    ...(missing.length ? [{ reason: 'missing', params: { document, items: listed(missing) } }] : []),
    ...(holding.size ? [{ reason: 'drafts', params: { document, drafts: listOf([...holding].sort()) } }] : []),
    ...(['waiting', 'held', 'blocked'] as ReasonOfAside[]).flatMap((reason) => {
      const goods = [...lacking.values()].filter((kept) => kept[reason]);
      const all = (list: 'inspections' | 'holds' | 'batches') => upToTen(goods.flatMap((kept) => kept[list]));
      return goods.length ? [{ reason, params: { document, items: listOf([...new Set(goods.map(({ item }) => item))]), inspections: all('inspections'), holds: all('holds'), batches: all('batches') } }] : [];
    }),
  ];
  return {
    made, holding, reasons, outcome: uncovered.length ? ['partly', ...(lacking.size ? ['aside'] : [])] : [],
    says: {
      ...(uncovered.length ? { missing: listed(uncovered) } : {}),
      ...(lacking.size ? { aside: listOf([...lacking.values()].map((kept) => kept.item + ' @ ' + kept.warehouse + ' (' + numbersOfAside(kept) + ')')) } : {}),
    },
  };
};

/** What was found, as one reason or as all of them. */
export const refuseAllOf = (code: string, reasons: Finding[], params: Record<string, string>): never => {
  throw reasons.length === 1 ? { code, ...reasons[0] } : { code, reasons, params };
};
