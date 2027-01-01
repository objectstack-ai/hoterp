/**
 * What is missing on an order or a reorder level: rule 49 of docs/stages/02/design.md on orders, rule 128 of docs/stages/04/design.md, and
 * what rules 218 of docs/stages/06-quality/design.md and 251 of docs/stages/05/design.md add to them, written from the design alone,
 * before any code of theirs. It goes on from `requests.ts` and `making.ts`. ⛔ A card that writes posting code does not edit it.
 */
import { exactly, formatDecimal } from './decimal';
import type { Making } from './making';
import type { Person, Requests } from './requests';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import { refuse, type Asked, type Day, type ForRef, type Left, type Stock } from './stock';
import type { Trade } from './trade';

/** A sales order line or a material of a work order: who has something reserved. */
interface Holder { item: string; warehouse: string | null; reserved: bigint }
interface Needed {
  ref: ForRef;
  holder: Holder;
  /** What is open or still needed and not reserved. */
  waiting: bigint;
  /** The day it is needed on. */
  day: Day | null;
}
/** `partly`: rule 47, the drafts that cover some of it, and not all. */
type Missing = { ref: ForRef; item: string; warehouse: string; day: Day | null; quantity: bigint; partly: string[] };

const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const larger = (a: bigint, b: bigint) => (a > b ? a : b);

export function createMissing(stock: Stock['inside'], trade: Trade['inside'], requests: Requests['inside'], making: Making['inside']) {
  const { allow, asks, baseOf, leftAfter, itemOf, stepOf } = stock;
  const { act } = stock.undo;
  const { allLines, lineOf, openOf, free, documents, lowQuantity, named } = trade;

  const isSame = (one: ForRef | null, ref: ForRef) => one !== null && !one.isMaterial === !ref.isMaterial && one.order === ref.order && one.line === ref.line;

  /**
   * Rules 49 and 128: what live purchase orders, requests and work orders for a line will still bring, and what drafts that nobody has
   * confirmed, submitted or released ask for. Each counts only while the line is of the item that it brings (rule 126 for work orders).
   */
  const comingFor = (ref: ForRef, item: string): ({ id: string; isDraft: boolean } & Asked)[] => {
    const isFor = (one: { for: ForRef | null }) => isSame(one.for, ref);
    return [
      ...allLines('purchase').filter(({ line }) => isFor(line) && line.item === item).map(({ order, line }) => {
        const isDraft = requests.isNeverConfirmed({ order, line });
        // A line that was never confirmed has nothing open. One that names a request line counts there.
        return { id: order.id, isDraft, ...(isDraft && line.request === null ? asks(line) : { exact: exactly(openOf(order, line)) }) };
      }),
      ...requests.all().filter(({ line }) => isFor(line) && line.item === item).map((one) => ({ id: one.request.id, isDraft: one.request.status === 'draft', ...requests.comingOn(one) })),
      ...[...making.orders.values()].filter((order) => isFor(order) && order.product === item).map((order) => {
        const isDraft = making.isNeverReleased(order);
        return { id: order.id, isDraft, exact: exactly(isDraft ? order.quantity : making.openOf(order)) };
      }),
    ].filter(({ exact }) => exact > 0n);
  };
  /** Rule 218: what waits for inspection of the receipts for a line. */
  const waitsFor = (ref: ForRef, item: string) => [...documents.values()].filter(({ kind }) => kind === 'receipt').reduce((sum, { id, posted }) => (
    posted.reduce((all, one) => (
      one.item === item && isSame(lineOf({ order: one.order, line: one.orderLine }).for, ref) ? all + stock.quality.waitingFrom(id, one.line) : all
    ), sum)
  ), 0n);

  /** The lines of an order, with what they wait for. */
  const neededOn = (id: string, rule: 49 | 128): Needed[] => {
    const sales = trade.orders.get(id);
    if (sales) {
      if (sales.kind !== 'sales') throw new Error(`${id} is not a sales order`);
      if (!trade.isLive(sales)) refuse(rule, `${id} is ${sales.status === 'draft' ? 'not confirmed' : sales.status}`);
      return sales.lines.map((line) => ({ ref: { order: id, line: line.line }, holder: line, waiting: openOf(sales, line) - line.reserved, day: line.due }));
    }
    making.checkConnected();
    const order = making.orderOf(id);
    if (!making.isLive(order)) refuse(128, `${id} is ${order.status === 'draft' ? 'not released' : order.status}`);
    const steps = making.progress(order);
    return order.materials.map((material) => ({
      ref: { order: id, line: material.line, isMaterial: true }, holder: material,
      waiting: making.showMaterial(order, material, steps).stillNeeded - material.reserved, day: order.start,
    }));
  };

  /** Rules 49 and 128: what is missing of each line of an order. Those of an item that is planned are left out and named (rule 251). */
  const missingOn = (id: string, rule: 49 | 128) => {
    /** What draft deliveries and draft issues hold, and for whom. An issue line that names no material counts in full (rule 112). */
    const held = [...documents.values()].filter(({ status, kind }) => status === 'draft' && kind === 'delivery')
      .flatMap(({ warehouse, lines }) => lines.map((one): { holder?: Holder; item: string; warehouse: string | null; base: bigint } => {
        const holder = lineOf({ order: one.order, line: one.orderLine });
        return { holder, item: holder.item, warehouse: warehouse ?? null, base: baseOf(one) ?? 0n };
      }));
    held.push(...making.heldBy('issue', id).filter(({ ofHold }) => !ofHold).map(({ material, item, warehouse, base }) => ({ holder: material, item, warehouse, base })));
    /** What each line of this order takes from what is free. */
    const taken = new Map<Holder, bigint>();
    /** Rules 36 and 112: what is free is first for the drafts of others, as far as these have it not reserved, and for the lines before. */
    const heldByOthers = (own: Holder) => {
      let sum = 0n;
      const beyond = new Map<Holder, bigint>();
      for (const { holder, item, warehouse, base } of held) {
        if (holder === own || item !== own.item || warehouse !== own.warehouse) continue;
        if (holder) beyond.set(holder, (beyond.get(holder) ?? (holder.warehouse === warehouse ? -holder.reserved : 0n)) + base);
        else sum += base;
      }
      for (const [other, quantity] of taken) {
        if (other.item === own.item && other.warehouse === own.warehouse) beyond.set(other, larger(beyond.get(other) ?? 0n, quantity));
      }
      return [...beyond.values()].reduce((all, quantity) => all + notBelowZero(quantity), sum);
    };

    const missing: Missing[] = [];
    const left: Left[] = [];
    /** Those that already cover a line that would lack something. */
    const drafts = new Set<string>();
    for (const { ref, holder, waiting, day } of neededOn(id, rule)) {
      const { item, warehouse } = holder;
      // A service.
      if (warehouse === null) continue;
      const takes = smaller(waiting, notBelowZero(notBelowZero(free(item, warehouse)) - heldByOthers(holder)));
      taken.set(holder, takes);
      const coming = comingFor(ref, item);
      const quantity = leftAfter(item, waiting - takes - waitsFor(ref, item), coming);
      if (quantity <= 0n) {
        const asking = waiting > takes ? coming.filter(({ isDraft }) => isDraft) : [];
        // Rule 251: of a planned item only that is said, also when nothing of it is missing, and no draft is named.
        if (!stock.planning.isPlanned(item)) for (const { id: draft } of asking) drafts.add(draft);
        else left.push({ line: ref.line, item, warehouse, why: 'planned by need' });
        continue;
      }
      if (stock.planning.isPlanned(item)) left.push({ line: ref.line, item, warehouse, why: 'planned by need' });
      else {
        missing.push({ ref, item, warehouse, day, quantity, partly: coming.filter(({ isDraft }) => isDraft).map(({ id: draft }) => draft) });
      }
    }
    return { missing, left, drafts };
  };
  const answered = (made: string[], left: Left[], drafts: Set<string>, beside: Pick<Missing, 'partly'>[]) =>
    ({ made, ...named({ drafts, partly: new Set(beside.flatMap(({ partly }) => partly)) }), ...(left.length > 0 ? { left } : {}) });

  /** **Request What Is Missing** on a sales order or a live work order. */
  const requestMissing = (id: string, as: string, by: PermissionSet[], who: string) => {
    const isSales = trade.orders.has(id);
    allow(by, isSales ? 'write a sales order' : 'make what is missing');
    const { missing, left, drafts } = missingOn(id, 49);
    const canBeMade = isSales ? [] : missing.filter(({ item }) => making.activeBill(item)).map(({ ref, item, warehouse }) => ({ line: ref.line, item, warehouse }));
    const lines = missing.map(({ ref, item, warehouse, day, quantity }) => ({ item, warehouse, quantity: formatDecimal(quantity), neededBy: day ?? undefined, for: ref }));
    return { ...answered(requests.ask(as, lines, by, who), left, drafts, missing), ...(canBeMade.length > 0 ? { canBeMade } : {}) };
  };

  /** Rule 128: a draft for each, `as-1`, `as-2` and so on, with the materials from the warehouse that the product goes into. */
  const makeDrafts = (as: string, wanted: Omit<Missing, 'ref'>[], by: PermissionSet[], refs: ForRef[] = []) =>
    wanted.map(({ item, warehouse, day, quantity }, index) => {
      const id = `${as}-${index + 1}`;
      making.saveOrder({ id, product: item, quantity: formatDecimal(quantity), from: warehouse, to: warehouse, due: day, for: refs[index] }, by);
      return id;
    });
  /** **Make What Is Missing** on a sales order or a live work order. */
  const makeMissing = (id: string, as: string, by: PermissionSet[]) => {
    allow(by, 'make what is missing');
    making.checkConnected();
    const { missing, left, drafts } = missingOn(id, 128);
    const wanted = missing.filter(({ ref, item, warehouse }) => {
      if (making.activeBill(item)) return true;
      left.push({ line: ref.line, item, warehouse, why: 'no active bill' });
      return false;
    });
    return answered(makeDrafts(as, wanted, by, wanted.map(({ ref }) => ref)), left, drafts, missing);
  };
  /** **Make** on ticked reorder levels. */
  const makeLow = (ticked: { item: string; warehouse: string }[], as: string, by: PermissionSet[]) => {
    allow(by, 'make what is missing');
    making.checkConnected();
    const left: Left[] = [];
    const drafts = new Set<string>();
    const wanted: Omit<Missing, 'ref'>[] = [];
    const beside: Pick<Missing, 'partly'>[] = [];
    for (const { item, warehouse } of ticked) {
      const { quantity, asking } = lowQuantity({ item, warehouse });
      if (stock.planning.isPlanned(item)) left.push({ item, warehouse, why: 'planned by need' });
      else if (quantity <= 0n) {
        left.push({ item, warehouse, why: 'nothing left to make' });
        for (const draft of asking) drafts.add(draft);
      } else {
        const one = { item, warehouse, day: null, quantity, partly: asking };
        beside.push(one);
        if (making.activeBill(item)) wanted.push(one);
        else left.push({ item, warehouse, why: 'no active bill' });
      }
    }
    return answered(makeDrafts(as, wanted, by), left, drafts, beside);
  };

  return {
    /** Rule 49, with rule 128 on a work order: one draft request `as`, and a further one after 500 lines. */
    requestMissing: (order: string, as: string, person?: Person) => act(() => requestMissing(order, as, ...requests.somebody(person))),
    /** Rule 128 on reorder levels: draft work orders `as-1`, `as-2` and so on. */
    makeLow: (levels: { item: string; warehouse: string }[], as: string, by = ADMINISTRATOR) => act(() => makeLow(levels, as, by)),
    /** Rule 128 on a sales order or a live work order. */
    makeMissing: (order: string, as: string, by = ADMINISTRATOR) => act(() => makeMissing(order, as, by)),
  };
}
