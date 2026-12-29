/**
 * Making: rules 101 to 123 of docs/stages/04/design.md, its part 4A, and on the side of the work order the rules 271 to 279 of
 * docs/stages/05/design.md about work done outside, written from the designs alone. It goes on from the stock rules in `stock.ts`. Of
 * part 4B it has rules 124 to 126, once `install` has been called: what materials reserve, and what work orders are made for. The queue
 * in which they wait together with sales order lines is in `trade.ts`.
 * ⛔ A card that writes posting code does not edit it.
 *
 * What an order has issued, taken, made and scrapped is added up from the documents in force when it is asked for. Only what the last
 * Release set is kept, *to make* and *required*, and *reserved*.
 */
import { exactly, formatDecimal, parseDecimal, PLACES } from './decimal';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import {
  compare, keyOf, onShelf, placeKey, refuse, type Again, type Batch, type Broken, type Change, type Day, type Decimal, type Done, type ForRef, type ReceivedBy, type ReceivedWork, type Releases, type Reserver,
  type Stock, type Waiting,
} from './stock';

export interface WorkCenter {
  code: string; hourlyRate?: Decimal; active?: boolean;
  /** Stage 5: the supplier that an outside operation there gets by default. */
  supplier?: string;
}

export type How = 'when reported' | 'by hand';
export interface Operation {
  /** Which operation it is, given by the system, as the number of a line is: its own number can change. Without one it is new. */
  line?: number;
  number: number;
  name?: string;
  workCenter?: string;
  setup?: Decimal;
  /** For the quantity the bill makes. */
  minutes?: Decimal;
  reported?: boolean;
  /** The inspection plan of stage 6 for its good pieces. */
  plan?: string;
  /** Rule 271: the item that is bought for each piece when a supplier does the operation. */
  service?: string;
  /** Of a work order only. Left out, it is that of the work center when the service or the work center is new here, else it stays. */
  supplier?: string | null;
}
export interface BillLine {
  line?: number;
  item: string;
  quantity: Decimal;
  unit?: string;
  /** In percent. */
  waste?: Decimal;
  /** Left out: *by hand* for an item with batches, else *when reported*. */
  how?: How;
  /** The number of the operation that uses it. */
  operation?: number;
}
export interface Bill {
  id: string;
  item: string;
  makes: Decimal;
  /** *May make more by*, in percent. */
  mayExceed?: Decimal;
  lines: BillLine[];
  operations?: Operation[];
}

/** `quantity` is for what the bill makes, in the base unit. */
export interface Material extends Omit<BillLine, 'unit'> {
  /** The order's warehouse for materials when left out. `null`: not known yet. */
  warehouse?: string | null;
}
export interface WorkOrder {
  id: string;
  /** Of its six digits. The next one when left out; a test of the app gives the app's, because batches are named after it. */
  number?: number;
  product: string;
  /** Left out, a new order takes the active bill, if there is one. `null`: no bill. */
  bill?: string | null;
  quantity: Decimal;
  mayExceed?: Decimal;
  /** The warehouse for materials: where they come from, unless their line says otherwise. `null`: every line has to say it. */
  from: string | null;
  /** Where the product goes. */
  to: string;
  start?: Day | null;
  due?: Day | null;
  /** Both only for an order without a bill or one that is saved again. Left out, they stay as they are. */
  materials?: Material[];
  operations?: Operation[];
  /** Part 4B. *When released* on a new order when left out. */
  reserve?: 'when released' | 'by hand';
  /** Part 4B: the sales order line or the material of another order that it is made for. `null` empties it. */
  for?: ForRef | null;
}

export interface IssueLine {
  line?: number;
  /** The number of the material line. Without it, posting looks for one of the item. */
  material?: number;
  /** That material's when left out. */
  item?: string;
  batch?: string;
  /** Rule 383. */
  shelf?: string | null;
  quantity: Decimal;
  unit?: string;
}
export interface MaterialIssue {
  id: string;
  kind: 'issue' | 'return';
  order: string;
  warehouse: string;
  date?: Day;
  lines: IssueLine[];
  /** Rule 274: the number of the outside operation it is for, and the pieces that go along or come back. */
  operation?: number;
  pieces?: Decimal;
}
export const SCRAP_REASONS = ['material', 'machine', 'work', 'other'];
export interface Report {
  id: string;
  order: string;
  /** Its number. */
  operation: number;
  date?: Day;
  good?: Decimal;
  scrapped?: Decimal;
  reason?: string;
  /** Left out: the time since Start, or zero without one. */
  minutes?: number;
  /** The batch it makes. The work order's number when left out or blank. */
  batch?: string;
  /** *Report anyway*. */
  anyway?: boolean;
}

export interface OfMaterial { line: number; item: string; warehouse: string; quantity: string }
export interface Amount { item: string; batch: string | null; quantity: string }
/** What an answer of this stage may say besides `made` and `drafts`. */
export interface MakingAnswer {
  /** Release: what is short. Issue: what no draft covers. */
  missing?: OfMaterial[];
  /** Release: the order has no materials at all. */
  withoutMaterials?: true;
  /** Finish: the pieces that wait at an operation and will not be made. */
  waiting?: { operation: number; pieces: string }[];
  /** Finish: what reports have taken beyond what the pieces need. */
  beyond?: OfMaterial[];
  /** Finish and Cancel: the purchase order lines that still have something open for the order (rule 278). */
  ordered?: { order: string; line: number; open: string }[];
  /** *Order Outside Work*: what was ticked and is no outside operation of a released order. */
  notReleased?: { order: string; operation: number }[];
  /** A report: the expiry of its batch that posting has replaced (rule 118). */
  replacedExpiry?: Day;
}
export interface MakingRefusal {
  /** Rule 116: how many pieces the stock allows. */
  allows?: string;
  /** Rule 108: materials that are owed, with the operation that takes them, and those of which nothing was used. */
  unsettled?: (Omit<OfMaterial, 'quantity'> & { owed?: string; operation?: number })[];
  /** Rule 113: the first day through which more would have come back than had left, the last return in force up to it, and both quantities. */
  cameBack?: { item: string; batch: string | null; day: Day; last: string; left: string; back: string };
}
/** One work order on the trail of a batch, or a conversion with its date (rule 367). */
export interface Stop { level: number; order: string; converted?: Day; used: Amount[]; made: Amount[] }
/** A stock movement on it. */
export interface Movement { document: string; reason: string; date: Day; item: string; batch: string; quantity: string }

interface StoredOperation { line: number; number: number; name: string; workCenter: string | null; setup: bigint; minutes: bigint; reported: boolean; released: boolean; service: string | null; plan: string | null;
  supplier: string | null;
  /** Rule 271: as it was when the supplier was written or the order released. */
  supplierName: string | null;
}
interface StoredBillLine {
  line: number; item: string; quantity: string; unit: string; waste: bigint; how: How; operation: number | null;
  /** Rule 102: from the first Activate on. */
  base: bigint | null;
}
interface StoredBill {
  id: string; item: string; version: number; makes: bigint; mayExceed: bigint; status: 'draft' | 'active' | 'retired';
  lines: StoredBillLine[]; lastLine: number; operations: StoredOperation[]; lastOperation: number;
}
interface StoredMaterial {
  line: number; item: string; quantity: bigint; waste: bigint; how: How; warehouse: string | null;
  /** The `line` of an operation. */
  operation: number | null;
  planned: bigint;
  required: bigint;
  released: boolean;
  /** Part 4B. */
  reserved: bigint;
}
interface StoredOrder {
  id: string; number: number; entered: Day; product: string; bill: string | null; makes: bigint; quantity: bigint; mayExceed: bigint; from: string | null; to: string;
  start: Day | null; due: Day | null; finishedOn: Day | null; status: 'draft' | 'released' | 'finished' | 'cancelled'; revision: number; toMake: bigint;
  materials: StoredMaterial[]; lastLine: number; operations: StoredOperation[]; lastOperation: number;
  /** Whether something that rule 115 depends on was changed since the last Release, also if it was put back. */
  changed: boolean;
  /** The operations that were reported at the last Release. */
  reported: number[];
  /** While it is reopened: what was left to do at each reported operation, by its `line` (rule 278). */
  leftWhenReopened: Map<number, bigint> | null;
  firstReleasedAt: number | null;
  /** How often it was finished. */
  finishes: number;
  /** The Finishes that a Reopen has undone: each stood from its day until the day of the Reopen. */
  undone: { from: Day; until: Day }[];
  /** Part 4B. */
  reserve: 'when released' | 'by hand';
  for: ForRef | null;
}
/** What a document in force took for an order of one item and batch, or brought back. */
interface Flow { item: string; batch: string | null; document: string; place: number; date: Day; at: number; left: bigint; back: bigint }
type Status = 'draft' | 'posted' | 'reversed' | 'reversal';
interface StoredIssueLine extends IssueLine { line: number; item: string; hold?: string }
interface PostedIssueLine { line: number; material: number; item: string; batch: string | null; shelf?: string; base: bigint; /** What its unit held. */ perUnit?: bigint; hold?: string }
interface StoredIssue extends Omit<MaterialIssue, 'lines' | 'date' | 'pieces'> {
  /** Its place among the issues, returns and reports that were posted. The `operation` is the `line` of one. */
  at?: number; pieces: bigint;
  date: Day; status: Status; reverses?: string; lines: StoredIssueLine[]; lastLine: number; posted: PostedIssueLine[];
  /** Rule 274, of one for an outside operation: whom the goods go to and the numbers of the purchase orders. */
  sentTo: { supplier: string; address: string | null; orders: number[] } | null;
}
interface StoredReport {
  id: string; order: string; operation: number; date: Day; good: Decimal; scrapped: Decimal; reason?: string; minutes?: number; batch?: string; anyway: boolean;
  /** Rule 119: a draft that Start made has both. */
  startedAt: number | null; person: string | null;
  status: Status; reverses?: string;
  at?: number;
  /** Rule 276: a receipt made it, which brings the product into its own warehouse. */
  received?: ReceivedBy;
  /** Once it is posted: the pieces in whole hundred-thousandths, the hourly rate of that moment (rule 129) and what it took of each material line. */
  posted: { good: bigint; scrapped: bigint; minutes: number; rate: bigint; takes: { material: number; quantity: bigint }[]; into: string | null } | null;
}

const ONE = 10n ** BigInt(PLACES);
const HUNDRED = 100n * ONE;
const MOST_MATERIALS = 200;
const MOST_OPERATIONS = 50;
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
/** `value ÷ divisor` rounded up to a multiple of `step`, for a value that is not below zero. */
const roundUp = (value: bigint, divisor: bigint, step: bigint) => ((value + divisor * step - 1n) / (divisor * step)) * step;
const addDays = (day: Day, days: number): Day => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

export type Making = ReturnType<typeof createMaking>;

export function createMaking(stock: Stock['inside'], workOrderReservations = false) {
  const { now, dayOf, allow, known, limitDecimals, stepOf, itemOf, warehouseOf, convert, baseOf, batches } = stock;

  const centers = new Map<string, WorkCenter>();
  const bills = new Map<string, StoredBill>();
  const orders = new Map<string, StoredOrder>();
  const issues = new Map<string, StoredIssue>();
  const reports = new Map<string, StoredReport>();
  let lastNumber = 0;
  const { set, put, act, onRefusal } = stock.undo;
  /** Whether part 4B is installed. */
  let connected = workOrderReservations;
  /** Counts what is posted, for rule 274. */
  let lastPosted = 0;
  let isBeforeRule113 = false;

  // ---- Looking things up ----

  const billOf = (id: string) => known(bills.get(id), `bill ${id}`);
  const orderOf = (id: string) => known(orders.get(id), `work order ${id}`);
  const issueOf = (id: string) => known(issues.get(id), `material issue ${id}`);
  const reportOf = (id: string) => known(reports.get(id), `production report ${id}`);
  const centerOf = (code: string) => known(centers.get(code), `work center ${code}`);
  const notTaken = (id: string) => {
    if ([orders, issues, reports, stock.movements, stock.counts].some((taken) => taken.has(id))) throw new Error(`${id} is taken`);
  };
  const activeBill = (item: string) => [...bills.values()].find((bill) => bill.item === item && bill.status === 'active');
  const issuesOf = (order: StoredOrder) => [...issues.values()].filter((issue) => issue.order === order.id);
  const reportsOf = (order: StoredOrder) => [...reports.values()].filter((report) => report.order === order.id);
  /** Live: released, or released once and back in draft. */
  const isLive = ({ status, revision }: StoredOrder) => status === 'released' || (status === 'draft' && revision > 0);
  const isNeverReleased = ({ status, revision }: StoredOrder) => status === 'draft' && revision === 0;
  /** By number. The last one always is reported, and so is one that is inspected (rule 210). */
  const reportedOf = <T extends { number: number; reported: boolean; plan: string | null }>(operations: T[]) =>
    [...operations].sort((a, b) => a.number - b.number).filter(({ reported, plan }, index, all) => reported || plan !== null || index === all.length - 1);

  // ---- The words of the design ----

  /** What the reports in force have done at an operation. */
  const doneAt = (order: StoredOrder, { line }: Pick<StoredOperation, 'line'>) => {
    const sum = { good: 0n, scrapped: 0n, minutes: 0 };
    for (const { status, operation, posted } of reportsOf(order)) {
      if (status !== 'posted' || operation !== line) continue;
      sum.good += posted!.good;
      sum.scrapped += posted!.scrapped;
      sum.minutes += posted!.minutes;
    }
    // Rule 213: a decision may have scrapped some of the good ones. Rule 210: the others that wait or are held are not passed on.
    const { toInspect, held, scrapped } = stock.quality.pieces(order.id, line);
    const good = sum.good - scrapped;
    return { ...sum, good, scrapped: sum.scrapped + scrapped, processed: sum.good + sum.scrapped, toInspect, held, passedOn: good - toInspect - held };
  };
  const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
  /** The reported operations with what was done, what later ones have scrapped, and what lies in front of each. */
  const progress = (order: StoredOrder) => {
    const steps = reportedOf(order.operations).map((operation) => ({ operation, ...doneAt(order, operation) }));
    return steps.map((step, index) => {
      const scrappedLater = sum(steps.slice(index + 1).map(({ scrapped }) => scrapped));
      const leftToDo = notBelowZero(order.toMake + scrappedLater - step.good);
      return { ...step, scrappedLater, leftToDo, ready: index === 0 ? leftToDo : steps[index - 1].passedOn - step.processed };
    });
  };
  const madeOf = (order: StoredOrder) => progress(order).at(-1)?.passedOn ?? 0n;
  const openOf = (order: StoredOrder) => (isLive(order) ? notBelowZero(order.toMake - madeOf(order)) : 0n);

  // ---- Work done outside ----

  const showPieces = (value: bigint) => formatDecimal(value);
  const byLine = (order: StoredOrder, line: number) => known(order.operations.find((one) => one.line === line), `operation ${line} of ${order.id}`);
  /** Rule 274: *sent*, and how much of it has not come back in any way. */
  const sentFor = (order: StoredOrder, { line }: Pick<StoredOperation, 'line'>) => {
    const documents = [
      ...issuesOf(order).filter(({ status, operation }) => status === 'posted' && operation === line).map(({ at, kind, pieces }) => ({ at: at!, taken: kind === 'issue' ? pieces : -pieces, processed: 0n })),
      ...reportsOf(order).filter(({ status, operation }) => status === 'posted' && operation === line).map(({ at, posted }) => ({ at: at!, taken: 0n, processed: posted!.good + posted!.scrapped })),
    ].sort((a, b) => a.at - b.at);
    let [taken, processed, withoutIssue] = [0n, 0n, 0n];
    for (const document of documents) {
      taken += document.taken;
      processed += document.processed;
      if (processed - taken > withoutIssue) withoutIssue = processed - taken;
    }
    const sent = taken + withoutIssue;
    return { sent, atSupplier: sent - processed };
  };
  /** Rule 274: no more is sent than the operation before has passed on. The first one is given nothing that could be sent. */
  const checkSent = (order: StoredOrder) => {
    const steps = progress(order);
    steps.forEach(({ operation }, index) => {
      if (index === 0 || operation.service === null) return;
      const { sent } = sentFor(order, operation);
      if (sent > steps[index - 1].passedOn) refuse(274, `${showPieces(sent)} pieces are sent for operation ${operation.number}, which was given ${showPieces(steps[index - 1].passedOn)}`);
    });
  };
  /** Rule 271: whether the services fit the product. */
  const checkServices = (product: string, operations: StoredOperation[]) => {
    for (const { number, service } of operations) {
      if (service === null) continue;
      const { kind, active, unit, decimals } = itemOf(service);
      const made = itemOf(product);
      if (kind !== 'service' || active === false || unit !== made.unit || decimals < made.decimals) refuse(271, `${service} cannot be bought for operation ${number} on ${product}`);
    }
  };
  /** Rule 279: an operation that a purchase order line, an issue or a return names is not deleted. */
  const checkNotNamed = (order: StoredOrder, gone: StoredOperation[]) => {
    for (const { line, number } of gone) {
      const ordered = stock.outside.lines(order.id, line)[0]?.order ?? issuesOf(order).find((issue) => issue.operation === line)?.id;
      if (ordered !== undefined) refuse(279, `${ordered} names operation ${number} of ${order.id}`);
    }
  };
  /** Rule 271: when service and supplier of an operation can be changed, and rule 279. */
  const checkOutside = (before: StoredOrder, after: StoredOrder) => {
    const pairs = before.operations.map((old) => ({ old, now: after.operations.find(({ line }) => line === old.line) }));
    checkNotNamed(before, pairs.filter(({ now }) => !now).map(({ old }) => old));
    for (const { old, now } of pairs) {
      if (!now || (now.service === old.service && now.supplier === old.supplier)) continue;
      const claim = stock.outside.lines(before.id, old.line).find(({ open, canBeConfirmed }) => open > 0n || canBeConfirmed);
      if (claim) refuse(271, `${claim.order} is for operation ${old.number}`);
      const { atSupplier } = sentFor(before, old);
      if (old.service !== null && atSupplier > 0n) refuse(271, `${showPieces(atSupplier)} pieces of operation ${old.number} are at ${old.supplier}`);
    }
  };
  /** Rule 278: what Finish and Cancel name. */
  const stillOrdered = (order: StoredOrder) => {
    const ordered = order.operations.flatMap(({ line }) => stock.outside.lines(order.id, line)).filter(({ open }) => open > 0n).map(({ order: id, line, open }) => ({ order: id, line, open: formatDecimal(open) }));
    return ordered.length > 0 ? { ordered } : {};
  };

  /** What issues, returns and reports in force have moved of a material, and by batch what is left of it in use. */
  const moved = (order: StoredOrder, { line }: Pick<StoredMaterial, 'line'>) => {
    const total = { issued: 0n, returned: 0n, taken: 0n };
    const byBatch = new Map<string | null, { issued: bigint; returned: bigint; used: bigint }>();
    const add = (what: keyof typeof total, batch: string | null, quantity: bigint) => {
      total[what] += quantity;
      const one = byBatch.get(batch) ?? { issued: 0n, returned: 0n, used: 0n };
      if (what !== 'taken') one[what] += quantity;
      one.used += what === 'returned' ? -quantity : quantity;
      byBatch.set(batch, one);
    };
    for (const { status, kind, posted } of issuesOf(order)) {
      if (status !== 'posted') continue;
      for (const { material, batch, base } of posted) if (material === line) add(kind === 'issue' ? 'issued' : 'returned', batch, base);
    }
    for (const { status, posted } of reportsOf(order)) {
      if (status !== 'posted') continue;
      for (const { material, quantity } of posted!.takes) if (material === line) add('taken', null, quantity);
    }
    return { ...total, used: total.issued + total.taken - total.returned, byBatch };
  };

  /**
   * Rule 214: what holds have out with a material, in the order in which they first gave something. Where the order has the item on two
   * lines of materials, each is counted by itself.
   */
  const outWith = (order: StoredOrder, { line }: Pick<StoredMaterial, 'line'>) => {
    const byHold = new Map<string, { hold: string; batch: string | null; warehouse: string; out: bigint }>();
    for (const { status, kind, warehouse, posted } of issuesOf(order)) {
      if (status !== 'posted') continue;
      for (const { material, batch, base, hold } of posted) {
        if (hold === undefined || material !== line) continue;
        const one = byHold.get(hold) ?? { hold, batch, warehouse, out: 0n };
        byHold.set(hold, { ...one, out: one.out + (kind === 'issue' ? base : -base) });
      }
    }
    return [...byHold.values()];
  };
  const outOf = (order: StoredOrder, material: Pick<StoredMaterial, 'line'>, hold: string) => outWith(order, material).find((one) => one.hold === hold)?.out ?? 0n;

  /** Where in the order a material is used: at the first reported operation when it names none. */
  const placeOf = (steps: ReturnType<typeof progress>, { operation }: StoredMaterial) =>
    operation === null ? 0 : steps.findIndex((step) => step.operation.line === operation);
  /** Rule 116: what should have been taken once the operation has processed so many pieces. */
  const dueFor = ({ toMake }: StoredOrder, { item, required }: StoredMaterial, processed: bigint) =>
    toMake === 0n ? 0n : roundUp(required * processed, toMake, stepOf(itemOf(item)));
  const showMaterial = (order: StoredOrder, material: StoredMaterial, steps = progress(order)) => {
    const { byBatch: _, ...quantities } = moved(order, material);
    const { issued, returned, taken, used } = quantities;
    const place = placeOf(steps, material);
    // Pieces scrapped here or later are made again.
    const needed = dueFor(order, material, order.toMake + sum(steps.slice(Math.max(0, place)).map(({ scrapped }) => scrapped)));
    const whenReported = material.how === 'when reported';
    const due = whenReported ? dueFor(order, material, steps[place]?.processed ?? 0n) : 0n;
    const live = isLive(order);
    const beyond = notBelowZero(taken - due);
    const more = notBelowZero(used - material.required);
    return {
      ...quantities,
      owed: live ? notBelowZero(due - taken) : 0n,
      stillNeeded: live ? notBelowZero(whenReported ? needed - taken : needed - issued + returned) : 0n,
      beyond,
      moreThanPlanned: more > beyond ? more : beyond,
    };
  };
  /** Rule 278: whether a material that is issued by hand for this operation is still needed. */
  const isToHandOut = (order: StoredOrder, operation: StoredOperation) => {
    const steps = progress(order);
    return order.materials.some((one) => one.how === 'by hand' && steps[placeOf(steps, one)]?.operation === operation && showMaterial(order, one, steps).stillNeeded > 0n);
  };
  const free = (item: string, warehouse: string) => stock.usable(item, warehouse) - stock.orders.reserved(item, warehouse);
  /** Hands out what is free, material by material: those of one item and warehouse share it in the order of their lines. */
  const sharing = (thereOf: (item: string, warehouse: string) => bigint) => {
    const left = new Map<string, bigint>();
    return ({ item, warehouse }: Pick<StoredMaterial, 'item' | 'warehouse'>, wanted: bigint) => {
      if (warehouse === null) return 0n;
      const key = keyOf(item, warehouse);
      const there = left.get(key) ?? thereOf(item, warehouse);
      const given = smaller(wanted, notBelowZero(there));
      left.set(key, there - given);
      return given;
    };
  };
  /** Release lets no material pass without one. */
  const placeOfGoods = ({ item, warehouse }: StoredMaterial) => known(warehouse ?? undefined, `the warehouse of ${item}`);
  const ofMaterial = (material: StoredMaterial, quantity: bigint): OfMaterial => (
    { line: material.line, item: material.item, warehouse: placeOfGoods(material), quantity: formatDecimal(quantity) }
  );

  // ---- Part 4B: reserving ----

  type OfOrder = { order: StoredOrder; material: StoredMaterial };
  const allMaterials = (): OfOrder[] => [...orders.values()].flatMap((order) => order.materials.map((material) => ({ order, material })));
  const stillNeeded = ({ order, material }: OfOrder) => showMaterial(order, material).stillNeeded;
  /** Rules 41 and 124: what is still needed and not yet reserved, as far as stock is free, and no more than `most`. */
  const reserveFree = (one: OfOrder, most?: bigint) => {
    const { item, warehouse, reserved } = one.material;
    if (warehouse === null) return;
    const possible = smaller(stillNeeded(one) - reserved, free(item, warehouse));
    const more = most === undefined ? possible : smaller(possible, most);
    if (more > 0n) set(one.material, { reserved: reserved + more });
  };
  /**
   * Rule 408: asked before the issue `id` is reversed. What it gives reserves again what the draft in its place asks for, as far as it is still
   * needed and the reversal made it free in the material's warehouse, whichever way the order reserves.
   */
  const reserveAgain = (id: string) => {
    const { kind, posted, order: number } = issueOf(id);
    const order = orderOf(number);
    if (!connected || kind !== 'issue') return () => {};
    const placesOf = () => new Map(order.materials.flatMap(({ item, warehouse }) => (warehouse === null ? [] : [[keyOf(item, warehouse), free(item, warehouse)] as const])));
    const before = placesOf();
    return (draft: string) => {
      if (order.status !== 'released') return;
      const made = new Map([...placesOf()].map(([key, now]) => [key, now - before.get(key)!]));
      const asked = new Map<number, bigint>();
      for (const line of issueOf(draft).lines) {
        // A line that names no material asks for the one that the issue was posted on.
        const material = line.material ?? posted.find((one) => one.line === line.line)!.material;
        asked.set(material, (asked.get(material) ?? 0n) + (baseOf(line) ?? 0n));
      }
      for (const material of order.materials) {
        if (material.warehouse === null) continue;
        const key = keyOf(material.item, material.warehouse);
        const had = material.reserved;
        reserveFree({ order, material }, smaller(asked.get(material.line) ?? 0n, made.get(key)!));
        made.set(key, made.get(key)! - (material.reserved - had));
      }
    };
  };
  /**
   * Rules 44 and 124, before what a posting has done to an order goes into the ledger. What it takes of a material out of that
   * material's warehouse uses the material's reservation first, and what then is more than still needed is cut. Gives what this released.
   */
  const settle = (order: StoredOrder, takes: { material: number; quantity: bigint }[] = []): Releases['own'] => {
    const own: Releases['own'] = new Map();
    for (const material of order.materials) {
      const { line, item, warehouse, reserved } = material;
      if (reserved === 0n) continue;
      const taken = sum(takes.filter((one) => one.material === line).map(({ quantity }) => quantity));
      const left = smaller(notBelowZero(reserved - taken), stillNeeded({ order, material }));
      set(material, { reserved: left });
      const key = keyOf(item, warehouse);
      own.set(key, (own.get(key) ?? 0n) + reserved - left);
    }
    return own;
  };
  /**
   * Rules 42 and 124: a posting takes what is free and what it releases. Where that is not enough, all lines that it takes an item for
   * give what they have reserved in that warehouse, in the order of their lines. Those that it does not take for keep theirs.
   */
  const together = (order: StoredOrder, takes: { material: number; quantity: bigint }[]): Releases['cameFor'] => {
    if (!connected) return [];
    return order.materials.filter(({ line }) => takes.some(({ material, quantity }) => material === line && quantity > 0n))
      .map(({ line, item, reserved }) => ({ ref: { order: order.id, line, isMaterial: true }, item, quantity: reserved }));
  };
  /** Rule 266: whether its day has come near enough for the program to reserve it. */
  const isNear = ({ start, due, product }: StoredOrder) => {
    const [day, through] = [start ?? (due && addDays(due, -stock.planning.daysToGet(product))), stock.planning.reserveThrough()];
    return day === null || through === null || day <= through;
  };
  const freeMaterials = (order: StoredOrder, lines = order.materials.map(({ line }) => line)) => {
    for (const material of order.materials) if (lines.includes(material.line)) set(material, { reserved: 0n });
  };
  const waitingOf = ({ order, material }: OfOrder): Waiting => ({
    order: order.id, isSales: false, number: order.number, line: material.line, day: order.start, since: order.firstReleasedAt!, reserveFree: () => reserveFree({ order, material }),
  });
  const checkConnected = () => {
    if (!connected) throw new Error('Part 4B is not installed');
  };
  /** **Reserve**, as rule 41 has it for sales orders. */
  const reserve = (id: string, by: PermissionSet[]) => {
    checkConnected();
    allow(by, 'reserve for a work order');
    const order = orderOf(id);
    if (order.status !== 'released') refuse(124, `${id} is ${order.status}`);
    set(order, { reserve: 'when released' });
    for (const material of order.materials) reserveFree({ order, material });
  };
  /** **Free Materials**, of the whole order or of ticked lines. */
  const releaseMaterials = (id: string, lines: number[] | undefined, by: PermissionSet[]) => {
    checkConnected();
    allow(by, 'reserve for a work order');
    const order = orderOf(id);
    if (!isLive(order)) refuse(124, `${id} is ${order.revision === 0 ? 'not released' : order.status}`);
    set(order, { reserve: 'by hand' });
    freeMaterials(order, lines);
  };

  /** Rule 126: what an order can be made for. It is of the product, and does not itself wait for this order, directly or over others. */
  const checkFor = ({ id, product, for: ref }: Pick<StoredOrder, 'id' | 'product' | 'for'>) => {
    if (ref === null) return;
    checkConnected();
    const item = stock.orders.itemFor(ref);
    if (item !== product) refuse(126, `${id} makes ${product}, and what it is for is ${item}`);
    for (let next: ForRef | null = ref; next?.isMaterial; next = orderOf(next.order).for) {
      if (next.order === id) refuse(126, `${id} would be made for a material of its own`);
    }
  };
  /** Rule 107: what was for materials that are gone stays without the link. */
  const unlinkGone = (id: string, gone: StoredMaterial[]) => {
    const isGone = (ref: ForRef) => ref.isMaterial === true && ref.order === id && gone.some(({ line }) => line === ref.line);
    unlink(isGone);
    stock.orders.unlink(isGone);
  };
  const unlink = (isGone: (ref: ForRef) => boolean) => {
    for (const order of orders.values()) if (order.for && isGone(order.for)) set(order, { for: null });
  };
  /** Rule 126: what a report brings into stock is reserved for whom the order is made for. */
  const reserveMade = (order: StoredOrder, rows: Change[]) => {
    for (const { item, warehouse, batch, quantity } of rows) if (order.for && quantity > 0n) stock.orders.reserveFor(order.for, { item, warehouse, batch, quantity });
  };

  /** Check Materials: what is still needed of each material, what is there for it, and what is short. */
  const checkMaterials = (order: StoredOrder) => {
    const steps = progress(order);
    const give = sharing(free);
    return order.materials.map((material) => {
      const { stillNeeded } = showMaterial(order, material, steps);
      const own = smaller(material.reserved, stillNeeded);
      const there = own + give(material, stillNeeded - own);
      return { material, stillNeeded, there, short: stillNeeded - there };
    });
  };

  // ---- Bills ----

  const isStocked = (item: string) => itemOf(item).kind !== 'service';
  const checkStocked = (item: string, rule: Broken) => {
    if (!isStocked(item)) refuse(rule, `${item} is a service`);
  };
  const percentage = (value: Decimal, rule: Broken) => {
    const percent = limitDecimals(value, rule, 'The percentage');
    if (percent < 0n || percent > HUNDRED || percent % 1000n !== 0n) refuse(rule, `Not a percentage with at most 2 decimals: ${value}`);
    return percent;
  };
  /** Rule 101, for a material of an outside operation as stage 5 has it. */
  const usualHow = (item: string, operations: { number: number; reported?: boolean; service?: string | null; plan?: string | null }[], number: number | undefined): How => {
    const steps = reportedOf(operations.map((one) => ({ ...one, reported: Boolean(one.reported || one.service), plan: one.plan ?? null })));
    const place = number === undefined ? steps[0] : steps.find((one) => one.number === number);
    return itemOf(item).batches || place?.service ? 'by hand' : 'when reported';
  };
  const storedOperations = (given: Operation[], before?: { operations: StoredOperation[]; lastOperation: number }, onOrder = false) => {
    const { lines, lastLine } = stock.numbered(given, before && { lines: before.operations, lastLine: before.lastOperation });
    const operations = lines.map(({ line, number, name = '', workCenter, setup = 0, minutes = 0, reported = false, service, supplier, plan }): StoredOperation => {
      if (workCenter !== undefined) centerOf(workCenter);
      if (service !== undefined) itemOf(service);
      const [first, rest] = [setup, minutes].map((value) => limitDecimals(value, 101, 'The minutes'));
      if (first < 0n || rest < 0n) refuse(101, 'Minutes are not below zero');
      const old = before?.operations.find((one) => one.line === line);
      // One that has it already keeps it, until Activate or Release looks.
      if (plan !== undefined && plan !== old?.plan) stock.quality.checkPlan(plan);
      const released = old?.released ?? false;
      const stored = { line, number, name, workCenter: workCenter ?? null, setup: first, minutes: rest, reported, released, service: null, supplier: null, supplierName: null, plan: plan ?? null };
      if (service === undefined) return stored;
      // Rule 271.
      const isAsBefore = old?.service === service && old.workCenter === stored.workCenter;
      const usual = isAsBefore ? old.supplier : supplierAt(stored.workCenter);
      const by = onOrder ? supplier ?? usual : null;
      return { ...stored, setup: 0n, minutes: 0n, reported: true, service, supplier: by, supplierName: old !== undefined && old.supplier === by ? old.supplierName : nameOf(by) };
    });
    return { operations, lastOperation: lastLine };
  };

  /** Rule 101 for a line, with rules 1 and 2. Gives what it is in the base unit: 0 in a unit that the item has lost. */
  const checkBillLine = (product: string, { item, quantity, unit }: Pick<BillLine, 'item' | 'quantity' | 'unit'>) => {
    checkStocked(item, 101);
    if (item === product) refuse(101, `${item} is not made from itself`);
    const isLost = unit !== undefined && unit !== itemOf(item).unit && !itemOf(item).units.has(unit);
    // Without what the unit held, only the quantity itself can be checked.
    if (isLost && limitDecimals(quantity, 1, 'The quantity') <= 0n) refuse(1, `The quantity is not above zero: ${quantity}`);
    return isLost ? 0n : convert({ item, quantity, unit }).base;
  };
  const nameOf = (supplier: string | null) => (supplier === null ? null : stock.outside.supplier(supplier).name);
  const supplierAt = (workCenter: string | null) => (workCenter === null ? null : centerOf(workCenter).supplier ?? null);
  const suppliedAt = ({ service, workCenter }: Pick<StoredOperation, 'service' | 'workCenter'>) => {
    const supplier = service === null ? null : supplierAt(workCenter);
    return { supplier, supplierName: nameOf(supplier) };
  };
  /** Rule 274: the operations that this save makes outside ones, by their `line`. */
  const madeOutside = (before: { operations: StoredOperation[] }, after: { operations: StoredOperation[] }) =>
    after.operations.filter(({ line, service }) => service !== null && !before.operations.some((old) => old.line === line && old.service !== null)).map(({ line }) => line);
  /** The first reported operation, to which a material without one belongs (rule 116). */
  const firstOf = (operations: StoredOperation[]) => reportedOf(operations)[0]?.line;
  const saveBill = ({ id, item, makes, mayExceed = 0, lines, operations = [] }: Bill, by: PermissionSet[]) => {
    allow(by, 'write a bill');
    const before = bills.get(id);
    if (before && before.status !== 'draft') refuse(103, `${id} is ${before.status}`);
    checkStocked(item, 101);
    const quantity = limitDecimals(makes, 101, 'What the bill makes');
    if (quantity <= 0n || quantity % stepOf(itemOf(item)) !== 0n) refuse(101, `Not a quantity of ${item}: ${makes}`);
    const { lines: numbered, lastLine } = stock.numbered(lines, before);
    stock.checkUnits(numbered, before?.lines);
    const stored = numbered.map((line): StoredBillLine => {
      checkBillLine(item, line);
      return {
        line: line.line, item: line.item, quantity: String(line.quantity), unit: line.unit ?? itemOf(line.item).unit,
        waste: percentage(line.waste ?? 0, 101), how: line.how ?? usualHow(line.item, operations, line.operation), operation: line.operation ?? null, base: null,
      };
    });
    const versions = [...bills.values()].filter((bill) => bill.item === item).map(({ version }) => version);
    const steps = storedOperations(operations, before);
    // Rule 274, whoever saves it, a person or an import, and whatever this save says of the materials: they are marked afterwards.
    const outside = madeOutside(before ?? { operations: [] }, steps);
    for (const line of stored) {
      const place = line.operation === null ? firstOf(steps.operations) : steps.operations.find(({ number }) => number === line.operation)?.line;
      if (place !== undefined && outside.includes(place)) line.how = 'by hand';
    }
    bills.set(id, {
      id, item, version: before?.item === item ? before.version : Math.max(0, ...versions) + 1, makes: quantity, mayExceed: percentage(mayExceed, 101), status: 'draft',
      lines: stored, lastLine, ...steps,
    });
  };

  /** Rule 102: whether the active bills behind an item lead to the product. */
  const comesBackTo = (product: string, items: string[], seen = new Set<string>()): boolean => items.some((item) => {
    if (item === product) return true;
    if (seen.has(item)) return false;
    seen.add(item);
    return comesBackTo(product, activeBill(item)?.lines.map((line) => line.item) ?? [], seen);
  });
  const checkOperations = (operations: StoredOperation[], rule: Broken) => {
    if (operations.length > MOST_OPERATIONS) refuse(rule, `At most ${MOST_OPERATIONS} operations, not ${operations.length}`);
    if (new Set(operations.map(({ number }) => number)).size < operations.length) refuse(rule, 'Two operations have one number');
    for (const { plan } of operations) if (plan !== null) stock.quality.checkPlan(plan);
  };
  const activate = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a bill');
    const bill = billOf(id);
    const { item: product, status, lines, operations } = bill;
    if (status === 'active') refuse(102, `${id} is active already`);
    if (lines.length < 1 || lines.length > MOST_MATERIALS) refuse(102, `A bill has 1 to ${MOST_MATERIALS} lines, not ${lines.length}`);
    checkOperations(operations, 102);
    const reported = reportedOf(operations).map(({ number }) => number);
    for (const code of [product, ...lines.map(({ item }) => item)]) if (itemOf(code).active === false) refuse(102, `${code} is inactive`);
    for (const { item, how, operation } of lines) {
      if (operation !== null && !reported.includes(operation)) refuse(102, `Operation ${operation} of ${item} is not a reported one`);
      if (itemOf(item).batches && how === 'when reported') refuse(102, `${item} has batches and is taken by hand`);
    }
    checkServices(product, operations);
    if (comesBackTo(product, lines.map(({ item }) => item))) refuse(102, `${product} would be made from itself`);
    // That the base units are still the stored ones needs no look: once 2A is there, rule 50 holds them as soon as a bill names the item.
    if (status === 'draft') {
      const converted = lines.map((line) => ({ ...line, base: checkBillLine(product, line) }));
      for (const { item, unit, base } of converted) if (base === 0n) refuse(102, `${item} is no longer handled in ${unit}`);
      set(bill, {
        lines: converted,
        operations: operations.map((operation) => ({ ...operation, reported: reported.includes(operation.number) })),
      });
    }
    const old = activeBill(product);
    if (old) set(old, { status: 'retired' });
    set(bill, { status: 'active' });
  };
  /** A line's quantity and unit are copied, so the first Activate converts again. */
  const newVersion = (id: string, as: string, by: PermissionSet[]) => {
    allow(by, 'write a bill');
    const bill = billOf(id);
    if (bills.has(as)) throw new Error(`${as} is taken`);
    if (bill.status === 'draft') refuse(103, `${id} is a draft and can be edited`);
    const versions = [...bills.values()].filter(({ item }) => item === bill.item).map(({ version }) => version);
    bills.set(as, { ...structuredClone(bill), id: as, version: Math.max(...versions) + 1, status: 'draft', lines: bill.lines.map((line) => ({ ...line, base: null })) });
  };

  // ---- Work orders ----

  /** Rule 105, worked out whenever an order is saved. */
  const plan = (order: Pick<StoredOrder, 'quantity' | 'makes'>, { item, quantity, waste }: Pick<StoredMaterial, 'item' | 'quantity' | 'waste'>) =>
    roundUp(quantity * notBelowZero(order.quantity) * (HUNDRED + waste), order.makes * HUNDRED, stepOf(itemOf(item)));

  /** Rule 104: the bill's lines and operations as those of an order, each numbered 1, 2, 3. */
  const copyBill = (bill: StoredBill, order: Pick<StoredOrder, 'quantity' | 'from'>) => {
    const operations = [...bill.operations].sort((a, b) => a.number - b.number).map((one, index) => ({
      ...one, line: index + 1, released: false, ...suppliedAt(one),
    }));
    const materials = bill.lines.map(({ item, base, waste, how, operation }, index): StoredMaterial => ({
      line: index + 1, item, quantity: known(base ?? undefined, `the base quantity of ${item}`), waste, how, warehouse: order.from,
      operation: operation === null ? null : operations.find(({ number }) => number === operation)!.line,
      planned: plan({ quantity: order.quantity, makes: bill.makes }, { item, quantity: base!, waste }), required: 0n, released: false, reserved: 0n,
    }));
    return { makes: bill.makes, mayExceed: bill.mayExceed, materials, lastLine: materials.length, operations, lastOperation: operations.length };
  };
  const storedMaterials = (given: Material[], order: Pick<StoredOrder, 'quantity' | 'makes' | 'from' | 'operations'>, before?: StoredOrder) => {
    const { lines, lastLine } = stock.numbered(given, before && { lines: before.materials, lastLine: before.lastLine });
    const materials = lines.map(({ line, item, quantity: entered, waste: percent = 0, warehouse = order.from, operation, how = usualHow(item, order.operations, operation) }): StoredMaterial => {
      const quantity = limitDecimals(entered, 1, 'The quantity');
      if (quantity < 0n) refuse(1, `The quantity is below zero: ${entered}`);
      if (quantity % stepOf(itemOf(item)) !== 0n) refuse(2, `${entered} has more decimals than ${item}`);
      if (warehouse !== null) warehouseOf(warehouse);
      const old = before?.materials.find((one) => one.line === line);
      const waste = percentage(percent, 101);
      return {
        line, item, quantity, waste, how, warehouse,
        operation: operation === undefined ? null : known(order.operations.find(({ number }) => number === operation), `operation ${operation}`).line,
        planned: plan(order, { item, quantity, waste }), required: old?.required ?? 0n, released: old?.released ?? false, reserved: old?.reserved ?? 0n,
      };
    });
    return { materials, lastLine };
  };

  /** Rule 107: an operation that a report names, whatever its state, stays, and goes on being reported if it was `once`. */
  const checkStillReported = ({ id, operations }: StoredOrder, once: number[]) => {
    const now = reportedOf(operations).map(({ line }) => line);
    for (const report of reports.values()) {
      if (report.order !== id || now.includes(report.operation)) continue;
      if (once.includes(report.operation) || !operations.some(({ line }) => line === report.operation)) refuse(107, `The operation of ${report.id} is gone or no longer reported`);
    }
  };
  /** Rule 106: on a reopened order, what is inactive is refused as it is entered. */
  const checkEntered = (before: StoredOrder, after: StoredOrder) => {
    const wasOn = <T extends { line: number }>(lines: T[], { line }: { line: number }) => lines.find((one) => one.line === line);
    const entered = [
      ...(after.from === before.from ? [] : [after.from]), ...(after.to === before.to ? [] : [after.to]),
      ...after.materials.filter((one) => wasOn(before.materials, one)?.warehouse !== one.warehouse).map(({ warehouse }) => warehouse),
    ];
    for (const code of entered) if (code !== null && !warehouseOf(code).active) refuse(106, `Warehouse ${code} is inactive`);
    for (const one of after.operations) {
      if (one.workCenter !== null && wasOn(before.operations, one)?.workCenter !== one.workCenter && centerOf(one.workCenter).active === false) {
        refuse(106, `Work center ${one.workCenter} is inactive`);
      }
    }
  };
  /** What rule 115 depends on. */
  const limitsOf = ({ quantity, mayExceed, operations }: StoredOrder) =>
    JSON.stringify([quantity, mayExceed, ...operations.flatMap(({ line, number, reported }) => [line, number, reported])].map(String));
  /** The materials that a document or a ledger row names. */
  const namedOf = (order: StoredOrder) => new Set([
    ...issuesOf(order).flatMap(({ lines, posted }) => [...lines, ...posted].map(({ material }) => material)),
    ...reportsOf(order).flatMap(({ posted }) => (posted?.takes ?? []).map(({ material }) => material)),
  ]);
  /** Rule 107: what a change of an order that was released once may not do. */
  const checkKept = (before: StoredOrder, after: StoredOrder) => {
    const itsReports = reportsOf(before);
    const onIssues = namedOf(before);
    for (const old of before.materials) {
      const line = after.materials.find((one) => one.line === old.line);
      const named = onIssues.has(old.line);
      if (named && (!line || line.how !== old.how)) refuse(107, `Documents name line ${old.line}, ${old.item}`);
      if (line && old.released && (line.item !== old.item || line.warehouse !== old.warehouse)) refuse(107, `Line ${old.line} was released with ${old.item} from ${old.warehouse}`);
    }
    const wereReported = [...before.reported, ...reportedOf(before.operations).map(({ line }) => line)];
    checkStillReported(after, wereReported);
    // Rule 211: it would have passed on none.
    for (const { line, number, plan } of after.operations) {
      if (plan === null || wereReported.includes(line)) continue;
      const later = after.operations.find((one) => one.number > number && doneAt(after, one).processed > 0n);
      if (later) refuse(211, `Operation ${later.number} has processed pieces already, and ${number} would have passed on none`);
    }
    if (itsReports.some(({ status }) => status === 'posted')) {
      const [last, now] = [before, after].map(({ operations }) => reportedOf(operations).at(-1)!);
      const beside = after.operations.filter(({ number }) => number === now?.number).length;
      if (now?.line !== last.line || now.number !== last.number || beside > 1) refuse(107, `Operation ${last.number} stays the last one`);
    }
  };

  const saveOrder = (given: WorkOrder, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const { id, product, from, to } = given;
    const before = orders.get(id);
    if (!before) notTaken(id);
    else if (before.status !== 'draft') refuse(107, `${id} is ${before.status}`);
    itemOf(product);
    for (const warehouse of [from, to]) if (warehouse !== null) warehouseOf(warehouse);
    const quantity = limitDecimals(given.quantity, 106, 'The quantity');

    if (before && product !== before.product) refuse(104, `${id} makes ${before.product}`);
    if (before && isLive(before) && given.bill !== undefined && given.bill !== before.bill) refuse(104, `${id} was released with ${before.bill ?? 'no bill'}`);
    const chosen = given.bill === undefined ? before?.bill ?? (before ? null : activeBill(product)?.id ?? null) : given.bill;
    const bill = chosen === null ? null : billOf(chosen);
    if (bill && bill.item !== product) refuse(104, `${bill.id} is a bill of ${bill.item}`);
    if (bill?.status === 'draft') refuse(104, `${bill.id} was never activated`);
    if (!before && bill && (given.materials || given.operations)) throw new Error(`${id} takes its materials and operations from ${bill.id}`);

    const old = before ?? {
      status: 'draft' as const, finishes: 0, undone: [], revision: 0, toMake: 0n, finishedOn: null, start: null, due: null, changed: false, reported: [], number: given.number ?? lastNumber + 1, entered: dayOf(now()),
      leftWhenReopened: null, firstReleasedAt: null, reserve: 'when released' as const, for: null,
      ...(bill ? copyBill(bill, { quantity, from }) : { makes: ONE, mayExceed: 0n, materials: [], lastLine: 0, operations: [], lastOperation: 0 }),
    };
    const order: StoredOrder = {
      ...old, id, product, bill: chosen, quantity, from, to,
      mayExceed: given.mayExceed === undefined ? old.mayExceed : percentage(given.mayExceed, 101),
      start: given.start === undefined ? old.start : given.start,
      due: given.due === undefined ? old.due : given.due,
      reserve: given.reserve ?? old.reserve,
      for: given.for === undefined ? old.for : given.for,
    };
    if (given.reserve) checkConnected();
    if (given.for) checkFor(order);
    if (given.operations) Object.assign(order, storedOperations(given.operations, before, true));
    if (given.materials) Object.assign(order, storedMaterials(given.materials, order, before));
    else order.materials = order.materials.map((material) => ({ ...material, planned: plan(order, material) }));
    if (before) {
      checkOutside(before, order);
      // Rule 274, not in the first save.
      const outside = madeOutside(before, order);
      const named = namedOf(before);
      order.materials = order.materials.map((one) => (
        !named.has(one.line) && outside.includes(one.operation ?? firstOf(order.operations)) ? { ...one, how: 'by hand' } : one
      ));
    }
    if (before && isLive(before)) {
      checkKept(before, order);
      checkEntered(before, order);
      order.changed ||= limitsOf(order) !== limitsOf(before);
    }
    if (before) unlinkGone(id, before.materials.filter(({ line }) => !order.materials.some((one) => one.line === line)));
    orders.set(id, order);
    lastNumber = Math.max(lastNumber, order.number);
  };

  const loadBill = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    if (order.status !== 'draft' || order.revision > 0) refuse(104, `${id} was released`);
    if (order.bill === null) return refuse(104, `${id} has no bill`);
    checkNotNamed(order, order.operations);
    unlinkGone(id, order.materials);
    set(order, copyBill(billOf(order.bill), order));
  };

  const checkDates = (start: Day | null, due: Day | null, rule: Broken) => {
    if (start !== null && due !== null && due < start) refuse(rule, `Due ${due}, before the start ${start}`);
  };
  /** Rule 115: how many good pieces are wanted, without those made again for later scrap. */
  const mostOf = ({ toMake, mayExceed, product }: StoredOrder) => {
    const step = stepOf(itemOf(product));
    return (toMake * (HUNDRED + mayExceed)) / HUNDRED / step * step;
  };
  const checkPassedOn = (order: StoredOrder) => {
    const steps = progress(order);
    steps.forEach(({ operation, processed }, index) => {
      if (index > 0 && processed > steps[index - 1].passedOn) {
        refuse(115, `Operation ${operation.number} was given ${formatDecimal(steps[index - 1].passedOn)} and would have processed ${formatDecimal(processed)}`);
      }
    });
  };
  const checkWanted = (order: StoredOrder, { operation, good, scrappedLater }: ReturnType<typeof progress>[number]) => {
    const most = mostOf(order) + scrappedLater;
    if (good > most) refuse(115, `Operation ${operation.number} passes on at most ${formatDecimal(most)}, not ${formatDecimal(good)}`);
  };

  const release = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    const { status, product, quantity, from, to, revision, materials, start, due } = order;
    if (status !== 'draft') refuse(106, `${id} is ${status}`);
    if (quantity <= 0n || quantity % stepOf(itemOf(product)) !== 0n) refuse(106, `Not a quantity of ${product}: ${formatDecimal(quantity)}`);
    if (materials.length > MOST_MATERIALS) refuse(106, `At most ${MOST_MATERIALS} materials, not ${materials.length}`);
    checkOperations(order.operations, 106);
    checkDates(start, due, 106);

    if (order.operations.length === 0) {
      const line = order.lastOperation + 1;
      const make: StoredOperation = { line, number: 10, name: 'Make', workCenter: null, setup: 0n, minutes: 0n, reported: true, released: false, service: null, supplier: null, supplierName: null, plan: null };
      set(order, { operations: [make], lastOperation: line });
    }
    const reported = reportedOf(order.operations).map(({ line }) => line);
    // The rest of rule 107 is checked by every save. A draft can be written after the last one.
    checkStillReported(order, order.reported);
    const newLines = materials.filter((material) => !material.released);
    const items = [...(revision === 0 ? [product] : []), ...newLines.map(({ item }) => item)];
    for (const item of items) {
      checkStocked(item, 106);
      if (itemOf(item).active === false) refuse(106, `${item} is inactive`);
    }
    for (const { item, warehouse } of newLines) if (warehouse === null) refuse(106, `${item} has no warehouse`);
    for (const code of [...(revision === 0 && from !== null ? [from] : []), to, ...newLines.map(placeOfGoods)]) {
      if (!warehouseOf(code).active) refuse(106, `Warehouse ${code} is inactive`);
    }
    for (const { released, workCenter } of order.operations) {
      if (!released && workCenter !== null && centerOf(workCenter).active === false) refuse(106, `Work center ${workCenter} is inactive`);
    }
    checkServices(product, order.operations);
    for (const { number, service, supplier } of order.operations) {
      if (service !== null && (supplier === null || !stock.making.isActive(supplier))) refuse(271, `Operation ${number} has no active supplier`);
    }
    for (const { item, how, operation } of materials) {
      if (operation !== null && !reported.includes(operation)) refuse(106, `The operation of ${item} is not a reported one`);
      if (how === 'when reported' && itemOf(item).batches) refuse(106, `${item} has batches and is issued by hand`);
      if (how === 'when reported' && item === product) refuse(106, `${item} is the product itself and is issued by hand`);
    }

    set(order, {
      status: 'released', revision: revision + 1, toMake: quantity, finishedOn: null, leftWhenReopened: null, firstReleasedAt: order.firstReleasedAt ?? now(),
      materials: materials.map((material) => ({ ...material, required: material.planned, released: true })),
      operations: order.operations.map((operation) => ({ ...operation, reported: reported.includes(operation.line), released: true, supplierName: nameOf(operation.supplier) })),
    });
    checkPassedOn(order);
    checkSent(order);
    if (order.changed) for (const step of progress(order)) checkWanted(order, step);
    set(order, { changed: false, reported });
    checkFor(order);
    settle(order);
    if (connected && order.reserve === 'when released' && isNear(order)) for (const material of order.materials) reserveFree({ order, material });
    const missing = checkMaterials(order).filter(({ short }) => short > 0n).map(({ material, short }) => ofMaterial(material, short));
    return { ...(missing.length > 0 ? { missing } : {}), ...(materials.length === 0 ? { withoutMaterials: true as const } : {}) };
  };

  const reopen = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    if (order.status !== 'released' && order.status !== 'finished') refuse(107, `${id} is ${order.status}`);
    set(order, { status: 'draft', undone: order.status === 'finished' ? [...order.undone, { from: order.finishedOn!, until: dayOf(now()) }] : order.undone, finishedOn: null, leftWhenReopened: new Map(progress(order).map(({ operation, leftToDo }) => [operation.line, leftToDo])) });
  };
  /** Rule 107: left out, a date stays; `null` empties it. */
  const changeDates = (id: string, { start, due }: Pick<WorkOrder, 'start' | 'due'>, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    if (order.status !== 'released') refuse(107, `${id} is ${order.status}`);
    const dates = { start: start === undefined ? order.start : start, due: due === undefined ? order.due : due };
    checkDates(dates.start, dates.due, 107);
    set(order, dates);
  };

  const deleteStarted = (order: StoredOrder) => {
    for (const { id, status, startedAt } of reportsOf(order)) if (status === 'draft' && startedAt !== null) reports.delete(id);
  };
  const finish = (id: string, anyway: boolean, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    if (!isLive(order)) refuse(108, `${id} is ${order.status}`);
    const steps = progress(order);
    // Rule 211.
    const keptBy = steps.flatMap(({ operation: { line } }) => stock.quality.pieces(id, line).keptBy);
    if (keptBy.length > 0) refuse(211, `Pieces wait or are held: ${keptBy.join(', ')}`, { keptBy });
    const shown = order.materials.map((material) => ({ material, ...showMaterial(order, material, steps) }));
    const made = madeOf(order);
    const unsettled = shown.flatMap(({ material, owed, used }) => {
      const { line, item, how, required } = material;
      if (owed === 0n && !(made > 0n && how === 'by hand' && required > 0n && used === 0n)) return [];
      const one = { line, item, warehouse: placeOfGoods(material) };
      return [owed === 0n ? one : { ...one, owed: formatDecimal(owed), operation: steps[placeOf(steps, material)].operation.number }];
    });
    if (unsettled.length > 0 && !anyway) refuse(108, `Not settled: ${unsettled.map(({ item }) => item).join(', ')}`, { unsettled });
    set(order, { status: 'finished', finishedOn: dayOf(now()), finishes: order.finishes + 1 });
    freeMaterials(order);
    deleteStarted(order);
    const waiting = steps.slice(1).filter(({ ready }) => ready > 0n).map(({ operation, ready }) => ({ operation: operation.number, pieces: formatDecimal(ready) }));
    const beyond = shown.filter((one) => one.beyond > 0n).map((one) => ofMaterial(one.material, one.beyond));
    const drafts = [...issuesOf(order), ...reportsOf(order)].filter(({ status }) => status === 'draft').map((draft) => draft.id);
    return { ...(waiting.length > 0 ? { waiting } : {}), ...(beyond.length > 0 ? { beyond } : {}), ...(drafts.length > 0 ? { drafts } : {}), ...stillOrdered(order) };
  };
  const cancel = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    if (order.status !== 'draft' && order.status !== 'released') refuse(108, `${id} is ${order.status}`);
    const inForce = [...issuesOf(order), ...reportsOf(order)].find(({ status }) => status === 'posted');
    if (inForce) refuse(108, `${inForce.id} is posted for ${id}`);
    set(order, { status: 'cancelled' });
    freeMaterials(order);
    deleteStarted(order);
    return stillOrdered(order);
  };
  const deleteOrder = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    const order = orderOf(id);
    const { status, revision, operations, materials } = order;
    if (status !== 'draft' || revision > 0) refuse(107, `${id} ${revision > 0 ? 'was released' : `is ${status}`}`);
    checkNotNamed(order, operations);
    unlinkGone(id, materials);
    orders.delete(id);
  };
  /** Its lines and operations are numbered anew. Materials at zero are left out, such as those that nobody planned. */
  const copyOrder = (id: string, as: string, by: PermissionSet[]) => {
    allow(by, 'write a work order');
    notTaken(as);
    const { product, bill, makes, quantity, mayExceed, from, to, materials, operations } = orderOf(id);
    const steps = operations.map((operation, index) => ({
      ...operation, line: index + 1, released: false, ...suppliedAt(operation),
    }));
    const lines = materials.filter((material) => material.quantity > 0n).map((material, index) => ({
      ...material, line: index + 1, planned: plan({ quantity, makes }, material), required: 0n, released: false, reserved: 0n,
      operation: material.operation === null ? null : operations.findIndex(({ line }) => line === material.operation) + 1,
    }));
    orders.set(as, {
      id: as, number: ++lastNumber, entered: dayOf(now()), product, bill, makes, quantity, mayExceed, from, to, start: null, due: null, finishedOn: null, status: 'draft', finishes: 0, undone: [], revision: 0,
      toMake: 0n, materials: lines, lastLine: lines.length, operations: steps, lastOperation: steps.length, changed: false, reported: [],
      leftWhenReopened: null, firstReleasedAt: null, reserve: 'when released', for: null,
    });
  };

  // ---- Issues and returns ----

  /** Documents are posted, returned and reversed for released orders only. */
  const releasedOrder = (id: string) => {
    const order = orderOf(id);
    if (order.status !== 'released') refuse(107, `${id} is ${order.status}`);
    return order;
  };
  /** Rule 110: a draft too is only for an order that was released once and is not cancelled. */
  const onceReleased = (id: string) => {
    const { revision, status } = orderOf(id);
    if (revision === 0 || status === 'cancelled') refuse(110, `${id} ${revision === 0 ? 'was never released' : 'is cancelled'}`);
  };

  /** Rule 274: written when the draft is saved and again when it is posted. */
  const sentTo = (order: StoredOrder, { line, supplier }: StoredOperation) => {
    if (supplier === null) return null;
    const { name, address } = stock.outside.supplier(supplier);
    const numbers = stock.outside.lines(order.id, line).filter(({ open, canBeConfirmed }) => open > 0n && !canBeConfirmed).map(({ number }) => number);
    return { supplier: name, address, orders: [...new Set(numbers)].sort((a, b) => a - b) };
  };
  /** `holds`: of a new draft that a button makes, the hold that each line takes goods from or gives them back to (rules 213 and 214). */
  const saveIssue = ({ lines, date, operation: number, pieces: given = 0, ...rest }: MaterialIssue, by: PermissionSet[], holds?: (string | undefined)[]) => {
    allow(by, 'write a material issue');
    const before = issues.get(rest.id);
    if (!before) notTaken(rest.id);
    else if (before.status !== 'draft') refuse(8, `${rest.id} is already ${before.status}`);
    onceReleased(rest.order);
    warehouseOf(rest.warehouse);
    const order = orderOf(rest.order);
    const { materials } = order;
    const operation = number === undefined ? undefined : operationOf(order, number);
    if (operation && operation.service === null) refuse(274, `Operation ${operation.number} is not done outside`);
    const pieces = limitDecimals(given, 1, 'The pieces');
    if (pieces < 0n || pieces % stepOf(itemOf(order.product)) !== 0n || (pieces > 0n && !operation)) refuse(274, `Not pieces for an outside operation: ${given}`);
    const named = lines.map((line) => {
      if (line.material === undefined) {
        const item = known(line.item, 'the item of a line');
        checkStocked(item, 110);
        return { ...line, item };
      }
      const { item } = known(materials.find((one) => one.line === line.material), `material ${line.material} of ${rest.order}`);
      if (line.item !== undefined && line.item !== item) refuse(110, `Material ${line.material} is ${item}, not ${line.item}`);
      return { ...line, item };
    });
    stock.checkUnits(named, before?.lines);
    const { lines: numbered, lastLine } = stock.numbered<Omit<StoredIssueLine, 'line'> & { line?: number }>(named, before);
    const head = { now: [rest.kind, rest.order, rest.warehouse], was: [before?.kind, before?.order, before?.warehouse] };
    const kept = holds === undefined ? stock.keepHolds(numbered, before?.lines, head) : numbered.map((line, index) => (holds[index] === undefined ? line : { ...line, hold: holds[index] }));
    const placed = stock.placeLines(kept, before?.lines, { field: 'shelf', warehouse: rest.warehouse, was: before?.warehouse, comesIn: rest.kind === 'return' });
    put(issues, rest.id, { ...rest, lines: placed, lastLine, operation: operation?.line, pieces, date: date ?? dayOf(now()), status: 'draft', posted: [], sentTo: operation ? sentTo(order, operation) : null });
  };

  type Placed = Omit<PostedIssueLine, 'line'>;
  /** Rule 110: the material that a line without one goes on, after the lines in `placed`. What goes back to a hold goes on one with so much out from it. */
  const placeFor = (order: StoredOrder, kind: MaterialIssue['kind'], { item, batch, base, hold }: Omit<Placed, 'material'>, placed: Placed[]) => {
    const steps = progress(order);
    const mine = order.materials.filter((material) => material.item === item);
    if (kind === 'issue') {
      // What is issued of a material that is taken when reported leaves it as much needed as before.
      const already = ({ line, how }: StoredMaterial) => (how === 'by hand' ? sum(placed.filter(({ material }) => material === line).map((one) => one.base)) : 0n);
      return mine.find((material) => showMaterial(order, material, steps).stillNeeded > already(material)) ?? mine[0];
    }
    if (hold !== undefined) {
      return mine.find((material) => outOf(order, material, hold) - sum(placed.filter((one) => one.material === material.line && one.hold === hold).map((one) => one.base)) >= base);
    }
    const already = ({ line }: StoredMaterial) => sum(placed.filter((one) => one.material === line && one.batch === batch && one.hold === undefined).map((one) => one.base));
    // Without a hold: beyond what holds have out with it (rule 214).
    const outFromHolds = (material: StoredMaterial) => sum(outWith(order, material).filter((one) => one.batch === batch).map(({ out }) => out));
    return mine.find((material) => (moved(order, material).byBatch.get(batch)?.used ?? 0n) - outFromHolds(material) - already(material) >= base);
  };
  /** Rule 113: no material, and no batch of it, is used less than zero, nor by rule 214 less than holds have out with it. */
  const checkUsed = (order: StoredOrder) => {
    for (const material of order.materials) {
      const { byBatch } = moved(order, material);
      const nameOf = (batch: string | null) => `${material.item}${batch === null ? '' : ` ${batch}`}`;
      for (const [batch, { used }] of byBatch) if (used < 0n) refuse(113, `More ${nameOf(batch)} would come back than ${order.id} has used`);
      const out = outWith(order, material);
      for (const one of out) if (one.out < 0n) refuse(214, `More would come back to ${one.hold} than it has out with ${order.id}`);
      for (const [batch, { used }] of byBatch) {
        const from = out.filter((one) => one.batch === batch && one.out > 0n);
        if (used >= sum(from.map((one) => one.out))) continue;
        const outFrom = from.map(({ hold }) => hold);
        refuse(214, `${order.id} would have used ${formatDecimal(used)} ${nameOf(batch)}, less than is out from ${outFrom.join(', ')}: *Return* makes the line for them`, { outFrom });
      }
    }
  };

  /** What left for an order and came back, issues, returns and reports in force, by item and batch. */
  const flowsOf = (order: StoredOrder) => {
    const flows = new Map<string, Flow[]>();
    const add = (item: string, batch: string | null, flow: Flow) => void flows.set(keyOf(item, batch), [...(flows.get(keyOf(item, batch)) ?? []), flow]);
    for (const { id, status, kind, date, at, posted } of issuesOf(order)) {
      if (status !== 'posted') continue;
      for (const [place, { item, batch, base }] of posted.entries()) add(item, batch, { item, batch, document: id, place, date, at: at!, left: kind === 'issue' ? base : 0n, back: kind === 'issue' ? 0n : base });
    }
    for (const { id, status, date, at, posted } of reportsOf(order)) {
      if (status !== 'posted') continue;
      for (const [place, { material, quantity }] of posted!.takes.entries()) {
        const { item } = order.materials.find(({ line }) => line === material)!;
        add(item, null, { item, batch: null, document: id, place, date, at: at!, left: quantity, back: 0n });
      }
    }
    return flows;
  };
  const throughDay = (flows: Flow[], day: Day) => {
    const until = flows.filter(({ date }) => date <= day);
    return { left: sum(until.map(({ left }) => left)), back: sum(until.map(({ back }) => back)) };
  };
  /** Rule 113: through no day has more come back than had left, unless it was so before and by no less. Of several goods the first line of `document` is named. */
  const checkBackAfterLeft = (order: StoredOrder, before: Map<string, Flow[]>, document: string) => {
    if (isBeforeRule113) return;
    const now = flowsOf(order);
    const moved = [now, before].flatMap((all) => [...all].flatMap(([key, flows]) => flows.filter((one) => one.document === document).map(({ place }) => ({ key, place }))));
    for (const { key } of moved.sort((a, b) => a.place - b.place)) {
      const flows = now.get(key) ?? [];
      const was = before.get(key) ?? [];
      const beyond = (some: Flow[], day: Day) => {
        const { left, back } = throughDay(some, day);
        return back - left;
      };
      const day = [...new Set([...flows, ...was].map(({ date }) => date))].sort().find((one) => beyond(flows, one) > 0n && beyond(flows, one) > beyond(was, one));
      if (day === undefined) continue;
      const { left, back } = throughDay(flows, day);
      const last = flows.filter((one) => one.back > 0n && one.date <= day).sort((a, b) => compare(a.date, b.date) || a.at - b.at).at(-1)!;
      const name = `${last.item}${last.batch === null ? '' : ` ${last.batch}`}`;
      refuse(113, `${formatDecimal(left)} ${name} had left for ${order.id} up to ${day}, and ${formatDecimal(back)} would have come back, the last with ${last.document}`, {
        cameBack: { item: last.item, batch: last.batch, day, last: last.document, left: formatDecimal(left), back: formatDecimal(back) },
      });
    }
  };

  /** Rule 274: a return, or the reversal of an issue, takes back at most what is there. */
  const checkAtSupplier = (order: StoredOrder, { operation, pieces }: StoredIssue) => {
    if (pieces === 0n) return;
    const { atSupplier } = sentFor(order, { line: operation! });
    if (pieces > atSupplier) refuse(274, `${showPieces(atSupplier)} pieces are at the supplier, not ${showPieces(pieces)}`);
  };
  const postIssue = (id: string, by: PermissionSet[]) => {
    allow(by, 'post a material issue');
    const issue = issueOf(id);
    const { kind, warehouse, date, lines, operation, pieces } = issue;
    if (issue.status !== 'draft') refuse(8, `${id} is already ${issue.status}`);
    const order = releasedOrder(issue.order);
    stock.checking.checkHeld(id, lines);
    if (pieces === 0n || lines.length > 0) stock.checkLineCount(lines);
    stock.checkDate(date);
    stock.checkWarehouse(warehouse);

    if (pieces > 0n) {
      const { service, number } = byLine(order, operation!);
      if (service === null) refuse(274, `Operation ${number} is not done outside`);
      if (progress(order)[0].operation.line === operation) refuse(274, `Operation ${number} is the first one: there are no pieces yet`);
      if (kind === 'return') checkAtSupplier(order, issue);
    }

    const reason = kind === 'issue' ? 'used in making' : 'brought back';
    const posted: PostedIssueLine[] = [];
    for (const line of lines) {
      // Rule 117: an item that was made inactive is returned all the same.
      checkStocked(line.item, 110);
      // Rule 107 lets a material that was not released yet become another item while a draft names it.
      const named = order.materials.find((one) => one.line === line.material);
      if (named && named.item !== line.item) refuse(110, `Material ${named.line} is ${named.item}, not ${line.item}`);
      stock.checkBatchOn(line, { type: kind === 'issue' ? 'issue' : 'receipt', reason, date }, by);
      const goods = { item: line.item, batch: line.batch ?? null, ...convert(line), ...(line.hold === undefined ? {} : { hold: line.hold }) };
      let material = line.material ?? placeFor(order, kind, goods, posted)?.line;
      if (material === undefined) {
        if (kind === 'return' && line.hold !== undefined) return refuse(214, `${line.hold} has less than that out with ${order.id}`);
        if (kind === 'return') {
          const outFrom = [...new Set(order.materials.filter(({ item }) => item === line.item).flatMap((one) => outWith(order, one)).filter((one) => one.batch === goods.batch && one.out > 0n).map(({ hold }) => hold))];
          if (outFrom.length > 0) refuse(214, `No line of ${order.id} used so much ${line.item} beyond what is out from ${outFrom.join(', ')}: *Return* makes the line for them`, { outFrom });
          return refuse(110, `${order.id} has no line that used so much ${line.item}`);
        }
        if (order.materials.length >= MOST_MATERIALS) refuse(110, `${order.id} has ${MOST_MATERIALS} materials already`);
        material = order.lastLine + 1;
        const added: StoredMaterial = {
          line: material, item: line.item, quantity: 0n, waste: 0n, how: 'by hand', warehouse, operation: null, planned: 0n, required: 0n, released: true, reserved: 0n,
        };
        set(order, { materials: [...order.materials, added], lastLine: material });
      }
      posted.push({ line: line.line, material, ...goods, ...onShelf(stock.shelfOf(line, 'shelf', warehouse, kind === 'return')) });
    }
    const before = flowsOf(order);
    set(issue, { status: 'posted', posted, at: ++lastPosted, ...(operation === undefined ? {} : { sentTo: sentTo(order, byLine(order, operation)) }) });
    checkUsed(order);
    checkBackAfterLeft(order, before, id);
    checkSent(order);
    const changes = posted.map(({ line, item, batch, shelf, base }): Change => (
      { date, item, warehouse, batch, shelf, quantity: kind === 'issue' ? -base : base, reason, line, reverses: null }
    ));
    const step = stock.quality.posting({ document: id, reason, warehouse, lines: posted });
    // Rule 214: what comes from a hold was never reserved, so it uses up nothing that is.
    const takes = posted.filter(({ hold, material }) => kind === 'issue' && hold === undefined && order.materials.find((one) => one.line === material)!.warehouse === warehouse)
      .map(({ material, base }) => ({ material, quantity: base }));
    const own = settle(order, takes);
    const postedAt = stock.write(id, changes, (moved) => stock.orders.protect(moved, { own, cameFor: together(order, takes) }), step.kept);
    return stock.told(stock.markLate(changes, postedAt, date), step.done());
  };

  /**
   * What drafts hold, line by line, by their numbers: that is the order in which they were saved first. `material` is the one that a line
   * for the order `id` would be posted on, as if the drafts before it were posted, and of a line for another order the one that it names.
   */
  const heldBy = (kind: MaterialIssue['kind'], id: string) => {
    const placed: Placed[] = [];
    const drafts = [...issues.values()].filter((issue) => issue.status === 'draft' && issue.kind === kind && isLive(orderOf(issue.order)));
    return drafts.flatMap((issue) => issue.lines.map((line) => {
      const goods = { item: line.item, batch: line.batch ?? null, base: baseOf(line) ?? 0n, ...(line.hold === undefined ? {} : { hold: line.hold }) };
      const order = orderOf(issue.order);
      const material = line.material !== undefined ? order.materials.find((one) => one.line === line.material && one.item === line.item)
        : issue.order === id ? placeFor(order, kind, goods, placed) : undefined;
      if (material && issue.order === id) placed.push({ material: material.line, ...goods });
      return { id: issue.id, warehouse: issue.warehouse, material, ofHold: line.hold !== undefined, ...goods };
    }));
  };

  /** Rule 112. The drafts are named `as-1`, `as-2` and so on. With an operation it is **Send**, rule 274. */
  const proposeIssue = (id: string, as: string, by: PermissionSet[], number?: number) => {
    allow(by, 'write a material issue');
    const order = releasedOrder(id);
    const steps = progress(order);
    const held = heldBy('issue', id);
    const operation = number === undefined ? undefined : operationOf(order, number);
    if (operation && operation.service === null) refuse(274, `Operation ${number} is not done outside`);
    const place = steps.findIndex((step) => step.operation === operation);

    const missing: OfMaterial[] = [];
    // Rule 274: the materials of outside operations are left to **Send**.
    const toSend = operation ? [] : steps.map((step) => step.operation).filter((one) => one.service !== null && isToHandOut(order, one)).map((one) => one.number);
    const drafts = new Set<string>();
    const keepers = new Set<string>();
    const blocked = new Map<string, { item: string; batch: string }>();
    const made = new Map<string, IssueLine[]>();
    /** What this press puts on its drafts. */
    const given: { material: StoredMaterial; base: bigint }[] = [];
    /** Rule 112: what drafts for other materials take in the warehouse of this one, beyond what those have reserved there. */
    const heldBeyond = (material: StoredMaterial, others: { material?: StoredMaterial; base: bigint }[]) => {
      const byMaterial = new Map<StoredMaterial, bigint>();
      let beyond = 0n;
      for (const { material: other, base } of others) {
        if (other) byMaterial.set(other, (byMaterial.get(other) ?? 0n) + base);
        else beyond += base;
      }
      for (const [other, base] of byMaterial) beyond += notBelowZero(base - (other.warehouse === material.warehouse ? other.reserved : 0n));
      return beyond;
    };
    for (const material of order.materials) {
      const { line, item, how, reserved } = material;
      const step = steps[placeOf(steps, material)]?.operation;
      if (how !== 'by hand' || (operation ? step !== operation : step?.service)) continue;
      const warehouse = placeOfGoods(material);
      const own = held.filter((one) => one.material === material);
      // A line that names a hold takes nothing of what is free (rule 214).
      const others = held.filter((one) => one.material !== material && one.item === item && one.warehouse === warehouse && !one.ofHold);
      const takenHere = sum(own.filter((one) => one.warehouse === warehouse && !one.ofHold).map(({ base }) => base));
      const { stillNeeded } = showMaterial(order, material, steps);
      const wanted = stillNeeded - sum(own.map(({ base }) => base));
      if (stillNeeded > 0n) for (const one of own) drafts.add(one.id);
      if (wanted <= 0n) continue;
      const givenHere = given.filter((one) => one.material.item === item && one.material.warehouse === warehouse);
      const freeForIt = notBelowZero(free(item, warehouse) - heldBeyond(material, [...others, ...givenHere]));
      let quantity = smaller(wanted, notBelowZero(reserved + freeForIt - takenHere));
      // Rule 218: no more than is usable less what drafts for this order hold there, also when more is reserved. Where nothing waits, is held or is blocked, all stays as it was.
      if (stock.isKeptBack(item, warehouse)) quantity = smaller(quantity, notBelowZero(stock.usable(item, warehouse) - takenHere - sum(others.map(({ base }) => base)) - sum(givenHere.map(({ base }) => base))));
      if (quantity < wanted) {
        missing.push(ofMaterial(material, wanted - quantity));
        for (const one of others) drafts.add(one.id);
        // Rule 218.
        for (const one of stock.quality.keepers()) if (one.item === item && one.warehouse === warehouse) keepers.add(one.document);
        for (const batch of stock.blockedIn(item, warehouse)) blocked.set(keyOf(item, batch), { item, batch });
      }
      if (quantity === 0n) continue;
      given.push({ material, base: quantity });
      made.set(warehouse, [...(made.get(warehouse) ?? []), { material: line, quantity: formatDecimal(quantity) }]);
    }
    let pieces = 0n;
    if (operation && place > 0) {
      const others = issuesOf(order).filter((one) => one.status === 'draft' && one.kind === 'issue' && one.operation === operation.line && one.pieces > 0n);
      const ready = steps[place].ready - sentFor(order, operation).atSupplier;
      pieces = notBelowZero(ready - sum(others.map((one) => one.pieces)));
      if (ready > 0n) for (const one of others) drafts.add(one.id);
      if (pieces > 0n && made.size === 0) made.set(order.from ?? order.to, []);
    }
    const ids = [...made].map(([warehouse, lines], index) => {
      saveIssue({ id: `${as}-${index + 1}`, kind: 'issue', order: id, warehouse, lines, operation: number, pieces: index === 0 ? formatDecimal(pieces) : 0 }, by);
      return `${as}-${index + 1}`;
    });
    return {
      made: ids, ...(missing.length > 0 ? { missing } : {}), ...(ids.length === 0 && drafts.size > 0 ? { drafts: [...drafts] } : {}),
      ...(toSend.length > 0 ? { send: toSend } : {}),
      ...(keepers.size > 0 ? { keptBy: [...keepers] } : {}), ...(blocked.size > 0 ? { blocked: [...blocked.values()] } : {}),
    };
  };
  /**
   * Rule 113: everything that was issued, has not come back and is on no other draft. One draft `as` for the order's warehouse for
   * materials, or without one a draft for each warehouse that its materials name: `as-1`, `as-2` and so on. What holds have out stands on
   * lines of its own, on a draft for the warehouse of the hold (rule 214); where that makes a second draft, they are numbered too.
   */
  const proposeReturn = (id: string, as: string, by: PermissionSet[]) => {
    allow(by, 'write a material issue');
    const order = releasedOrder(id);
    const held = heldBy('return', id);
    const drafts = new Set<string>();
    const back = new Map<string, (IssueLine & { hold?: string })[]>();
    for (const material of order.materials) {
      const out = outWith(order, material);
      const offer = (warehouse: string, batch: string | null, quantity: bigint, hold?: string) => {
        if (quantity <= 0n) return;
        const others = held.filter((one) => one.material === material && one.batch === batch && one.hold === hold);
        for (const one of others) drafts.add(one.id);
        const left = quantity - sum(others.map(({ base }) => base));
        if (left > 0n) back.set(warehouse, [...(back.get(warehouse) ?? []), { material: material.line, batch: batch ?? undefined, quantity: formatDecimal(left), hold }]);
      };
      for (const [batch, { issued, returned }] of [...moved(order, material).byBatch].sort(([a], [b]) => compare(a ?? '', b ?? ''))) {
        const its = out.filter((one) => one.batch === batch).sort((a, b) => compare(a.hold, b.hold));
        for (const one of its) offer(one.warehouse, batch, one.out, one.hold);
        offer(order.from ?? placeOfGoods(material), batch, issued - returned - sum(its.map((one) => one.out)));
      }
    }
    const made = [...back].map(([warehouse, lines], index) => {
      const name = order.from === null || back.size > 1 ? `${as}-${index + 1}` : as;
      saveIssue({ id: name, kind: 'return', order: id, warehouse, lines: lines.map(({ hold: _, ...line }) => line) }, by, lines.map(({ hold }) => hold));
      return name;
    });
    return { made, ...(made.length === 0 && drafts.size > 0 ? { drafts: [...drafts] } : {}) };
  };
  const fillBatches = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a material issue');
    const issue = issueOf(id);
    if (issue.status !== 'draft') refuse(8, `${id} is already ${issue.status}`);
    if (issue.kind !== 'issue') refuse(17, 'Batches are filled in on an issue');
    stock.fillIn(issue, issue.warehouse);
  };

  // ---- Reports ----

  const operationOf = (order: StoredOrder, number: number) => known(order.operations.find((one) => one.number === number), `operation ${number} of ${order.id}`);
  const saveReport = ({ id, order, operation, date, good = 0, scrapped = 0, reason, minutes, batch, anyway = false }: Report, by: PermissionSet[]) => {
    allow(by, 'write a report');
    const before = reports.get(id);
    if (!before) notTaken(id);
    else if (before.status !== 'draft') refuse(8, `${id} is already ${before.status}`);
    onceReleased(order);
    const { line, service } = operationOf(orderOf(order), operation);
    if (service !== null) refuse(277, `Operation ${operation} is reported by the receipt of its purchase order`);
    reports.set(id, {
      id, order, operation: line, date: date ?? dayOf(now()), good, scrapped, reason, minutes, batch, anyway,
      startedAt: before?.startedAt ?? null, person: before?.person ?? null, status: 'draft', posted: null,
    });
  };

  /** The hourly rate of an operation's work center now, zero without one. */
  const rateOf = ({ workCenter }: Pick<StoredOperation, 'workCenter'>) => parseDecimal((workCenter === null ? undefined : centers.get(workCenter)?.hourlyRate) ?? 0) ?? 0n;
  /** Rule 105: in whole minutes. */
  const plannedMinutes = ({ makes, quantity }: Pick<StoredOrder, 'makes' | 'quantity'>, { setup, minutes }: StoredOperation) =>
    Number(roundUp(setup * makes + minutes * notBelowZero(quantity), makes, ONE) / ONE);
  /** Rule 119: in whole minutes, a half rounded up. */
  const minutesOf = ({ minutes, startedAt }: StoredReport) => {
    if (minutes !== undefined) {
      if (!Number.isInteger(minutes) || minutes < 0) refuse(114, `Not whole minutes: ${minutes}`);
      return minutes;
    }
    const since = startedAt === null ? 0 : Math.floor((now() - startedAt + 30_000) / 60_000);
    if (since > 720) refuse(119, `${since} minutes since Start: type the minutes`);
    return since;
  };

  /** Rule 116: what the report takes of the materials of its operation, now that its pieces count. */
  const takeFor = (order: StoredOrder, report: StoredReport, step: ReturnType<typeof progress>[number], isFirst: boolean, pieces: bigint) => {
    const materials = order.materials
      .filter(({ how, operation }) => how === 'when reported' && (operation === null ? isFirst : operation === step.operation.line))
      .map((material) => ({ material: { ...material, warehouse: placeOfGoods(material) }, taken: moved(order, material).taken }));
    /** What brings *taken* up to so many pieces of this report. */
    const wantedFor = (more: bigint) => materials.map(({ material, taken }) => (
      { material, wanted: notBelowZero(dueFor(order, material, step.processed - pieces + more) - taken) }
    ));
    /**
     * Hands out what is there. The lines that want one item from one warehouse may take what is free and what they have reserved together:
     * each from its own reservation first, and then in the order of their lines.
     */
    const handOut = (wants: ReturnType<typeof wantedFor>) => {
      const left = new Map<string, { canLeave: bigint; pool: bigint }>();
      const all = wants.filter(({ wanted }) => wanted > 0n).map((one) => ({ ...one, given: 0n }));
      for (const { material: { item, warehouse, reserved } } of all) {
        const key = keyOf(item, warehouse);
        const there = left.get(key) ?? { canLeave: notBelowZero(smaller(stock.canLeave({ item, warehouse, batch: null, date: report.date }), stock.usable(item, warehouse))), pool: notBelowZero(free(item, warehouse)) };
        left.set(key, { ...there, pool: there.pool + reserved });
      }
      for (const isOwn of [true, false]) {
        for (const one of all) {
          const there = left.get(keyOf(one.material.item, one.material.warehouse))!;
          const wanted = isOwn ? smaller(one.wanted, one.material.reserved) : one.wanted - one.given;
          const given = smaller(wanted, smaller(there.canLeave, there.pool));
          one.given += given;
          there.canLeave -= given;
          there.pool -= given;
        }
      }
      return all;
    };
    const shortFor = (more: bigint) => {
      const asked = new Map<string, { item: string; warehouse: string; wanted: bigint; there: bigint }>();
      for (const { material: { item, warehouse }, wanted, given } of handOut(wantedFor(more))) {
        const before = asked.get(keyOf(item, warehouse)) ?? { wanted: 0n, there: 0n };
        asked.set(keyOf(item, warehouse), { item, warehouse, wanted: before.wanted + wanted, there: before.there + given });
      }
      return [...asked.values()].filter(({ wanted, there }) => wanted > there);
    };

    const short = shortFor(pieces);
    if (short.length > 0 && !report.anyway && pieces > 0n) {
      const unit = stepOf(itemOf(order.product));
      let [fits, tooMany] = [0n, pieces / unit];
      while (tooMany - fits > 1n) {
        const middle = (fits + tooMany) / 2n;
        if (shortFor(middle * unit).length === 0) fits = middle;
        else tooMany = middle;
      }
      const allows = formatDecimal(fits * unit);
      refuse(116, `Missing ${short.map(({ item }) => item).join(', ')}: the stock allows ${allows} pieces`, {
        allows, short: short.map(({ item, warehouse, wanted, there }) => ({ item, warehouse, batch: null, asked: formatDecimal(wanted), onHand: formatDecimal(there) })),
      });
    }
    return handOut(wantedFor(pieces)).map(({ material, given }) => ({ material, quantity: given })).filter(({ quantity }) => quantity > 0n);
  };

  /** Rule 387: what a report takes, from what is not on a shelf first and then in walking order, up to what is usable on each. */
  const fromShelves = (takes: { material: StoredMaterial & { warehouse: string }; quantity: bigint }[]) => {
    const taken = new Map<string, bigint>();
    return takes.flatMap(({ material: { line, item, warehouse }, quantity }) => {
      let open = quantity;
      return [undefined, ...stock.shelves.inOrder(warehouse)].flatMap((shelf) => {
        const place = { item, warehouse, batch: null, ...onShelf(shelf) };
        const key = placeKey(place);
        const given = smaller(open, notBelowZero(stock.usableHere(place) - (taken.get(key) ?? 0n)));
        if (given === 0n) return [];
        open -= given;
        taken.set(key, (taken.get(key) ?? 0n) + given);
        return [{ line, ...place, quantity: given }];
      });
    });
  };

  /** Rule 118: a number of blanks counts as none. */
  const typedBatch = ({ batch }: StoredReport) => (batch?.trim() ? batch : undefined);
  /** Rule 118: whether a ledger row counts for a batch. */
  const isKnownBatch = (item: string, number: string, but?: string) => {
    const takenBack = new Set(stock.ledger.flatMap(({ reverses }) => (reverses === null ? [] : [reverses])));
    // Rule 211: a batch that a report in force names counts as one with a row, also while its pieces wait.
    const isNamed = [...reports.values()].some((one) => one.id !== but && one.status === 'posted' && one.posted!.into === number && orderOf(one.order).product === item);
    return isNamed || stock.ledger.some((row, index) => row.item === item && row.batch === number && row.reverses === null && !takenBack.has(index + 1));
  };
  /** Rule 118: the batch that a report of a product with batches makes, with its dates if it is new or no ledger row counts for it. */
  const batchFor = (order: StoredOrder, report: StoredReport): { number: string; dated: Batch | null; replaced?: Day } | null => {
    const { code, batches: tracked, shelfLife } = itemOf(order.product);
    if (!tracked) return null;
    const number = typedBatch(report) ?? String(order.number).padStart(6, '0');
    const old = batches.get(keyOf(code, number))?.expires;
    if (isKnownBatch(code, number, report.id)) return { number, dated: null };
    const { date } = report;
    const expires = shelfLife === undefined ? old : addDays(date, shelfLife);
    return { number, dated: { item: code, number, made: date, ...(expires === undefined ? {} : { expires }) }, ...(old === expires ? {} : { replaced: old }) };
  };

  const postReport = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a report');
    const { status, order, operation } = reportOf(id);
    if (status === 'draft' && byLine(orderOf(order), operation).service !== null) refuse(277, `${id} is for an operation that a supplier does`);
    return putReport(id);
  };
  const putReport = (id: string) => {
    const report = reportOf(id);
    if (report.status !== 'draft') refuse(8, `${id} is already ${report.status}`);
    const { date, reason } = report;
    const order = releasedOrder(report.order);
    if (!reportedOf(order.operations).some(({ line }) => line === report.operation)) refuse(114, 'This operation is not reported');
    stock.checkDate(date);
    const step = stepOf(itemOf(order.product));
    const [good, scrapped] = [report.good, report.scrapped].map((value) => {
      const pieces = limitDecimals(value, 114, 'The pieces');
      if (pieces < 0n || pieces % step !== 0n) refuse(114, `Not a quantity of ${order.product}: ${value}`);
      return pieces;
    });
    if (scrapped > 0n && !SCRAP_REASONS.includes(reason ?? '')) refuse(114, 'Scrap needs a reason');
    const minutes = minutesOf(report);
    const rate = rateOf(byLine(order, report.operation));

    // Rule 119: a reason without anything scrapped is taken off.
    set(report, { status: 'posted', reason: scrapped > 0n ? reason : undefined, posted: { good, scrapped, minutes, rate, takes: [], into: null }, at: ++lastPosted });
    checkPassedOn(order);
    const steps = progress(order);
    const place = steps.findIndex(({ operation }) => operation.line === report.operation);
    if (good > 0n) checkWanted(order, steps[place]);
    const takes = takeFor(order, report, steps[place], place === 0, good + scrapped);
    if (good + scrapped === 0n && minutes === 0 && takes.length === 0) refuse(114, 'A report has pieces or minutes');

    const isLast = place === steps.length - 1;
    if (typedBatch(report) !== undefined && !itemOf(order.product).batches) refuse(15, `${order.product} takes no batch`);
    if (typedBatch(report) !== undefined && !isLast) refuse(118, 'Only the last operation makes a batch');
    const isMade = isLast && good > 0n;
    const into = report.received?.warehouse ?? order.to;
    const batch = isMade ? batchFor(order, report) : null;
    // Rules 202 and 211: with a plan, the good pieces stay at their operation until they pass.
    const plan = good > 0n ? steps[place].operation.plan ?? (isLast ? stock.quality.whenMade(order.product) : null) : null;
    const changes: Change[] = [
      ...fromShelves(takes).map(({ line, item, warehouse, shelf, quantity }) => (
        { date, item, warehouse, batch: null, shelf, quantity: -quantity, reason: 'used in making', line, reverses: null }
      )),
      // Rule 117: despite rule 11, also when the product is inactive.
      ...(isMade && plan === null ? [{ date, item: order.product, warehouse: into, batch: batch?.number ?? null, shelf: stock.shelves.usual(order.product, into), quantity: good, reason: 'made', line: 0, reverses: null }] : []),
    ];
    for (const { warehouse } of changes) stock.checkWarehouse(warehouse);
    set(report, {
      posted: { good, scrapped, minutes, rate, takes: takes.map(({ material, quantity }) => ({ material: material.line, quantity })), into: batch?.number ?? null },
    });
    const own = settle(order, report.posted!.takes);
    const postedAt = stock.write(id, changes, (moved) => stock.orders.protect(moved, { own, cameFor: together(order, report.posted!.takes) }));
    if (batch?.dated) put(batches, keyOf(order.product, batch.number), batch.dated);
    reserveMade(order, changes);
    const pieces = { report: id, order: order.id, operation: report.operation, item: order.product, batch: batch?.number ?? null, quantity: good, supplier: report.received?.supplier ?? null };
    const inspections = plan === null ? [] : [stock.quality.inspectPieces({ ...pieces, plan })];
    return { ...stock.told(stock.markLate(changes, postedAt, date), inspections), ...(batch?.replaced === undefined ? {} : { replacedExpiry: batch.replaced }) };
  };

  const startedBy = (order: string, number: number, person: string) => {
    const { line } = operationOf(orderOf(order), number);
    return [...reports.values()].find((one) => one.order === order && one.operation === line && one.person === person && one.status === 'draft');
  };
  /** A second Start changes nothing: the answer names the draft that is there. */
  const startWork = (order: string, number: number, person: string, as: string, by: PermissionSet[]) => {
    allow(by, 'write a report');
    const { operations } = releasedOrder(order);
    if (operationOf(orderOf(order), number).service !== null) refuse(277, `Operation ${number} is done outside`);
    if (!reportedOf(operations).some((one) => one.number === number)) refuse(114, `Operation ${number} is not reported`);
    const there = startedBy(order, number, person);
    if (there) return { made: [], drafts: [there.id] };
    saveReport({ id: as, order, operation: number }, by);
    set(reportOf(as), { startedAt: now(), person });
    return { made: [as] };
  };
  /** Posts the person's started draft, or a new report `as`, dated today. */
  const reportWork = (given: Omit<Report, 'id' | 'date'>, person: string, as: string, by: PermissionSet[]) => {
    const started = startedBy(given.order, given.operation, person);
    const id = started?.id ?? as;
    if (started) set(started, { good: 0, scrapped: 0, ...given, operation: started.operation, date: dayOf(now()), anyway: given.anyway ?? false });
    else saveReport({ ...given, id }, by);
    try {
      return { made: [id], ...postReport(id, by) };
    } catch (error) {
      if (!started) reports.delete(id);
      throw error;
    }
  };
  /** Of one's own draft, or of somebody else's. */
  const stopWork = (order: string, number: number, person: string, by: PermissionSet[], own: boolean) => {
    allow(by, own ? 'write a report' : "stop somebody else's work");
    reports.delete(known(startedBy(order, number, person), `work that ${person} has started`).id);
  };

  // ---- Reversing ----

  /** Rule 120, for issues, returns and reports. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]) => {
    const report = reports.get(id);
    allow(by, report ? 'reverse a report' : 'reverse a material issue');
    if (report?.received) refuse(277, `${id} is reversed with its receipt`);
    return takeBack(id, as, date);
  };
  const takeBack = (id: string, as: string, date: Day) => {
    const report = reports.get(id);
    const original = report ?? issueOf(id);
    notTaken(as);
    if (original.status === 'draft') refuse(18, `${id} is not posted`);
    if (original.status === 'reversed') refuse(8, `${id} is already reversed`);
    if (original.status === 'reversal') refuse(18, `${id} is itself a reversal`);
    const order = releasedOrder(original.order);
    // Rule 211: pieces may have come into stock on later days.
    const latest = stock.ledger.filter(({ document }) => document === id).map((row) => row.date).sort().at(-1) ?? original.date;
    const changes = stock.mirror(id, latest > original.date ? latest : original.date, date);
    if (!report && issueOf(id).kind === 'issue') checkAtSupplier(order, issueOf(id));
    const step = stock.quality.reversing(id);
    const before = flowsOf(order);
    set(original, { status: 'reversed' });
    checkUsed(order);
    checkBackAfterLeft(order, before, id);
    checkPassedOn(order);
    checkSent(order);
    const own = settle(order);
    const made = report && order.for ? changes.filter(({ item, batch, quantity }) => quantity < 0n && stock.isGood(item, batch)) : [];
    const cameFor = made.map(({ item, quantity }) => ({ ref: order.for!, item, quantity: -quantity }));
    const postedAt = stock.write(as, changes, (moved) => stock.orders.protect(moved, { own, cameFor }), step.kept);
    step.done();
    const taken = { id: as, date, status: 'reversal' as const, reverses: id };
    if (report) reports.set(as, { ...report, ...taken });
    else {
      const issue = issueOf(id);
      const lines = issue.posted.map(({ line, material, item, batch, base }) => ({ line, material, item, batch: batch ?? undefined, shelf: changes.find((one) => one.line === line)?.shelf, quantity: formatDecimal(base) }));
      issues.set(as, { ...issue, ...taken, lines });
    }
    return stock.told(stock.markTakenBack(changes, postedAt), []);
  };

  // ---- Finding a batch ----

  type Trail = 'used' | 'made';
  /** Good pieces that wait or are held are not in stock yet. */
  const broughtIn = (id: string) => sum(stock.ledger.filter(({ document, reason }) => document === id && reason === 'made').map(({ quantity }) => quantity));
  /** Rule 122: what is left of what an order has used and made, by item and batch. */
  const listed = (rows: { item: string; batch: string | null; quantity: bigint }[]) => {
    const sums = new Map<string, { item: string; batch: string | null; quantity: bigint }>();
    for (const { item, batch, quantity } of rows) {
      const key = keyOf(item, batch);
      sums.set(key, { item, batch, quantity: (sums.get(key)?.quantity ?? 0n) + quantity });
    }
    return [...sums.values()].filter(({ quantity }) => quantity > 0n)
      .sort((a, b) => compare(a.item, b.item) || compare(a.batch ?? '', b.batch ?? '')).map((one) => ({ ...one, quantity: formatDecimal(one.quantity) }));
  };
  const amounts = (order: StoredOrder): Record<Trail, Amount[]> => {
    const last = reportedOf(order.operations).at(-1)?.line;
    return {
      used: listed(order.materials.flatMap((material) => [...moved(order, material).byBatch].map(([batch, { used }]) => ({ item: material.item, batch, quantity: used })))),
      made: listed(reportsOf(order).filter(({ status, operation }) => status === 'posted' && operation === last)
        .map(({ id, posted }) => ({ item: order.product, batch: posted!.into, quantity: broughtIn(id) }))),
    };
  };
  /** Rule 123: from what is `from` one side of the orders to what is on the other, level by level. Each batch is followed once. */
  const follow = (item: string, batch: string, from: Trail, to: Trail) => {
    known(batches.get(keyOf(item, batch)), `batch ${batch} of ${item}`);
    const all = [...orders.values()].sort((a, b) => a.number - b.number).map((order): { id: string; converted?: Day } & Record<Trail, Amount[]> => ({ id: order.id, ...amounts(order) }));
    // Rule 367: a conversion counts like a work order.
    all.push(...stock.converting.stops().map(({ id, date, used, made }) => ({ id, converted: date, used: listed(used), made: listed(made) })));
    const list = new Set([keyOf(item, batch)]);
    const found: { level: number; order: (typeof all)[number] }[] = [];
    let level = 0;
    for (let next = [...list]; next.length > 0;) {
      level++;
      const reached = all.filter((order) => !found.some((one) => one.order === order) && order[from].some((one) => next.includes(keyOf(one.item, one.batch))));
      found.push(...reached.map((order) => ({ level, order })));
      next = [...new Set(reached.flatMap((order) => order[to]).filter((one) => one.batch !== null).map((one) => keyOf(one.item, one.batch)))].filter((key) => !list.has(key));
      for (const key of next) list.add(key);
    }
    return { found, list };
  };
  /** The stock movements in force that name a batch on the list. */
  const movementsOf = (list: Set<string>, type: 'receipt' | 'issue', reasons?: string[]): Movement[] =>
    [...stock.movements.values()].filter((movement) => movement.status === 'posted' && movement.type === type && (!reasons || reasons.includes(movement.reason!)))
      .flatMap(({ id, reason, date, postedLines }) => postedLines!.filter(({ item, batch }) => list.has(keyOf(item, batch ?? null)))
        .map(({ item, batch, baseQuantity }) => ({ document: id, reason: reason!, date, item, batch: batch!, quantity: baseQuantity })));

  // ---- What stage 1's rules ask ----

  const countsInLevels = () => connected || stock.planning.isInstalled();
  const live = () => [...orders.values()].filter(isLive);
  const onOrder = (item: string) => [...orders.values()].some(({ product, materials }) => product === item || materials.some((one) => one.item === item));
  /** Rule 279: whether an operation of an activated bill or of a work order names it as its service. */
  const isService = (item: string) => [...[...bills.values()].filter(({ status }) => status !== 'draft'), ...orders.values()].some(({ operations }) => operations.some(({ service }) => service === item));
  const onBill = (item: string, only: StoredBill[]) => only.some((bill) => bill.item === item || bill.lines.some((line) => line.item === item));
  Object.assign(stock.making, {
    names: (item: string) => onOrder(item) || onBill(item, [...bills.values()]) || isService(item),
    holds: (item: string) => onOrder(item) || onBill(item, [...bills.values()].filter(({ status }) => status !== 'draft')),
    uses: (what: 'supplier' | 'workCenter' | 'service', code: string) => live().find(({ operations }) => operations.some((one) => one.service !== null && one[what] === code))?.id,
    isActive: stock.making.isActive,
    needs: (code: string) => live().some(({ from, to, materials }) => from === code || to === code || materials.some(({ warehouse }) => warehouse === code)),
    reserved: (item, warehouse) => {
      let reserved = 0n;
      for (const order of orders.values()) for (const one of order.materials) if (one.item === item && one.warehouse === warehouse) reserved += one.reserved;
      return reserved;
    },
    holding: (item, warehouse) => allMaterials().filter(({ material }) => material.item === item && material.warehouse === warehouse && material.reserved > 0n).map(waitingOf),
    reservers: () => allMaterials().map(({ material }) => material),
    coming: (item, warehouse) => (!countsInLevels() ? 0n : live().reduce((all, order) => {
      const steps = progress(order);
      const needed = order.materials.filter((one) => one.item === item && one.warehouse === warehouse).map((one) => showMaterial(order, one, steps).stillNeeded);
      return all - sum(needed) + (order.product === item && order.to === warehouse ? openOf(order) : 0n);
    }, 0n)),
    asking: (item, warehouse) => (!countsInLevels() ? [] : [...orders.values()]
      .filter((order) => isNeverReleased(order) && order.product === item && order.to === warehouse).map(({ id, quantity }) => ({ id, exact: exactly(quantity) }))),
    waiting: () => (!connected ? [] : allMaterials()
      .filter(({ order }) => order.status === 'released' && order.reserve === 'when released' && isNear(order)).filter((one) => stillNeeded(one) > one.material.reserved).map(waitingOf)),
    material: ({ order: id, line: number }): Reserver => {
      checkConnected();
      const order = orderOf(id);
      const material = known(order.materials.find(({ line }) => line === number), `material ${number} of ${id}`);
      return {
        item: material.item, warehouse: material.warehouse, isInForce: order.status === 'released', reserved: material.reserved,
        wants: stillNeeded({ order, material }) - material.reserved, setReserved: (reserved) => set(material, { reserved }),
      };
    },
    unlink,
  } satisfies typeof stock.making);
  Object.assign(stock.outside, {
    operation: (id: string, by: { number: number } | { line: number }) => {
      const order = orderOf(id);
      const { line, number, service, supplier } = 'line' in by ? byLine(order, by.line) : operationOf(order, by.number);
      return { line, number, service, supplier, status: order.status, to: order.to, product: order.product };
    },
    numberOf: ({ order, line }: { order: string; line: number }) => orders.get(order)?.operations.find((one) => one.line === line)?.number ?? null,
    report: ({ id, order, operation, date, received, good, scrapped, reason, batch, anyway = false }: ReceivedWork) => {
      onRefusal(() => void reports.delete(id));
      reports.set(id, {
        id, order, operation, date, good: formatDecimal(good), scrapped: formatDecimal(scrapped), reason, minutes: 0, batch, anyway, received,
        startedAt: null, person: null, status: 'draft', posted: null,
      });
      return putReport(id);
    },
    takeBack: (id: string, date: Day, as: string) => {
      onRefusal(() => void reports.delete(as));
      return takeBack(id, as, date).again ?? [];
    },
  } satisfies Omit<typeof stock.outside, 'lines' | 'supplier'>);
  stock.shelves.names.push((shelf) => [...issues.values()].some(({ lines }) => lines.some((line) => line.shelf === shelf)));

  const format = <T extends Record<string, bigint>>(values: T) =>
    Object.fromEntries(Object.entries(values).map(([name, value]) => [name, formatDecimal(value)])) as Record<keyof T, string>;
  const showOperation = ({ line, number, name, workCenter, setup, minutes, reported, service, supplier, plan }: StoredOperation) =>
    ({ line, number, name, workCenter, ...format({ setup, minutes }), reported, ...(service === null ? {} : { service, supplier }), ...(plan === null ? {} : { plan }) });

  const calls = {
    // ---- Master data ----

    saveWorkCenter: (center: WorkCenter, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write a work center');
      if (center.hourlyRate !== undefined && limitDecimals(center.hourlyRate, 'document', 'The rate') < 0n) refuse('document', 'The rate is below zero');
      const usedBy = center.active === false ? stock.making.uses('workCenter', center.code) : undefined;
      if (usedBy !== undefined) refuse(279, `${usedBy} has work done outside at ${center.code}`);
      centers.set(center.code, { ...center });
    }),
    workCenter: (code: string, by = ADMINISTRATOR): WorkCenter => {
      const { hourlyRate, ...center } = centerOf(code);
      return { ...center, ...(may(by, 'see hourly rates') ? { hourlyRate } : {}) };
    },
    /** Creates a draft with the next version number of its product, or replaces it with all its lines and operations. */
    saveBill: (bill: Bill, by = ADMINISTRATOR) => act(() => saveBill(bill, by)),
    activate: (id: string, by = ADMINISTRATOR) => act(() => activate(id, by)),
    newVersion: (id: string, as: string, by = ADMINISTRATOR) => act(() => newVersion(id, as, by)),
    bill: (id: string) => {
      const { makes, mayExceed, lines, operations, lastLine: _, lastOperation: _last, ...head } = billOf(id);
      return {
        ...head, ...format({ makes, mayExceed }),
        lines: lines.map(({ waste, base, ...line }) => ({ ...line, waste: formatDecimal(waste), baseQuantity: base === null ? null : formatDecimal(base) })),
        operations: operations.map(showOperation),
      };
    },
    bills: () => [...bills.keys()],

    // ---- Work orders ----

    /** Creates a draft or replaces it. Lists that are given replace those it has: a line or operation that is no longer in them is deleted. */
    save: (order: WorkOrder, by = ADMINISTRATOR) => act(() => saveOrder(order, by)),
    loadBill: (id: string, by = ADMINISTRATOR) => act(() => loadBill(id, by)),
    release: (id: string, by = ADMINISTRATOR) => act(() => release(id, by)),
    reopen: (id: string, by = ADMINISTRATOR) => act(() => reopen(id, by)),
    changeDates: (id: string, dates: Pick<WorkOrder, 'start' | 'due'>, by = ADMINISTRATOR) => act(() => changeDates(id, dates, by)),
    finish: (id: string, { anyway = false, by = ADMINISTRATOR }: { anyway?: boolean; by?: PermissionSet[] } = {}) => act(() => finish(id, anyway, by)),
    cancel: (id: string, by = ADMINISTRATOR) => act(() => cancel(id, by)),
    delete: (id: string, by = ADMINISTRATOR) => act(() => deleteOrder(id, by)),
    copy: (id: string, as: string, by = ADMINISTRATOR) => act(() => copyOrder(id, as, by)),
    order: (id: string) => {
      const order = orderOf(id);
      const {
        makes, quantity, mayExceed, toMake, materials, operations, lastLine: _, lastOperation: _last, reported: _reported, entered: _entered, leftWhenReopened: _left, firstReleasedAt: _first, finishes: _finishes, reserve: how, for: ref, ...head
      } = order;
      const steps = progress(order);
      const isReleased = order.status === 'released';
      return {
        ...head, ...(connected ? { reserve: how, for: ref } : {}), ...format({ makes, quantity, mayExceed, toMake, made: madeOf(order), open: openOf(order) }),
        materials: materials.map((material) => {
          const { line, item, warehouse, how, operation, released } = material;
          return {
            line, item, warehouse, how, released, operation: operations.find((one) => one.line === operation)?.number ?? null,
            ...format({ quantity: material.quantity, waste: material.waste, planned: material.planned, required: material.required, ...showMaterial(order, material, steps), ...(connected ? { reserved: material.reserved } : {}) }),
          };
        }),
        operations: [...operations].sort((a, b) => a.number - b.number).map((operation) => {
          const step = steps.find((one) => one.operation === operation);
          return {
            ...showOperation(operation),
            planned: plannedMinutes(order, operation),
            ...format({
              toInspect: step?.toInspect ?? 0n, held: step?.held ?? 0n, good: step?.good ?? 0n, scrapped: step?.scrapped ?? 0n, ready: isReleased ? step?.ready ?? 0n : 0n, leftToDo: isReleased ? step?.leftToDo ?? 0n : 0n,
            }),
            minutesReported: step?.minutes ?? 0,
          };
        }),
      };
    },
    orders: () => [...orders.keys()],
    reserve: (id: string, by = ADMINISTRATOR) => act(() => reserve(id, by)),
    /** Of the whole order, or of ticked lines. */
    freeMaterials: (id: string, { lines, by = ADMINISTRATOR }: { lines?: number[]; by?: PermissionSet[] } = {}) => act(() => releaseMaterials(id, lines, by)),
    /** Rule 124: part 4B comes to a company that has worked with part 4A. */
    install: () => {
      connected = true;
      for (const order of orders.values()) if (order.revision > 0) order.reserve = 'by hand';
    },
    /** For each material what is still needed, what is there for it, and what is short. */
    checkMaterials: (id: string) => checkMaterials(orderOf(id)).map(({ material: { line, item, warehouse }, ...quantities }) => ({ line, item, warehouse, ...format(quantities) })),

    // ---- Issues and returns ----

    saveIssue: (issue: MaterialIssue, by = ADMINISTRATOR) => act(() => saveIssue(issue, by)),
    postIssue: (id: string, by = ADMINISTRATOR) => act(() => postIssue(id, by)),
    deleteIssue: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write a material issue');
      if (issueOf(id).status !== 'draft') refuse(8, `${id} is already ${issueOf(id).status}`);
      issues.delete(id);
    }),
    /** The buttons *Issue* and *Return*. */
    proposeIssue: (order: string, as: string, by = ADMINISTRATOR) => act(() => proposeIssue(order, as, by)),
    /** The button *Send* on an outside operation. */
    send: (order: string, operation: number, as: string, by = ADMINISTRATOR) => act(() => proposeIssue(order, as, by, operation)),
    proposeReturn: (order: string, as: string, by = ADMINISTRATOR) => act(() => proposeReturn(order, as, by)),
    fillBatches: (id: string, by = ADMINISTRATOR) => act(() => fillBatches(id, by)),
    issue: (id: string) => {
      const { posted, lines, lastLine: _, at: _at, operation, pieces, sentTo: texts, ...head } = issueOf(id);
      return {
        ...head,
        ...(operation === undefined ? {} : { operation: byLine(orderOf(head.order), operation).number, pieces: formatDecimal(pieces), sentTo: texts }),
        lines: lines.map(({ quantity, ...line }) => {
          const done = posted.find((one) => one.line === line.line);
          return { ...line, quantity: String(quantity), unit: line.unit ?? itemOf(line.item).unit, ...(done ? { material: done.material, baseQuantity: formatDecimal(done.base) } : {}) };
        }),
      };
    },
    issues: () => [...issues.keys()],

    // ---- Reports ----

    saveReport: (report: Report, by = ADMINISTRATOR) => act(() => saveReport(report, by)),
    postReport: (id: string, by = ADMINISTRATOR) => act(() => postReport(id, by)),
    deleteReport: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write a report');
      if (reportOf(id).status !== 'draft') refuse(8, `${id} is already ${reportOf(id).status}`);
      reports.delete(id);
    }),
    /** Rule 119. `person` tells people apart. */
    start: (order: string, operation: number, person: string, as: string, by = ADMINISTRATOR) => act(() => startWork(order, operation, person, as, by)),
    report: (work: Omit<Report, 'id' | 'date'>, person: string, as: string, by = ADMINISTRATOR) => act(() => reportWork(work, person, as, by)),
    stop: (order: string, operation: number, person: string, { by = ADMINISTRATOR, own = true }: { by?: PermissionSet[]; own?: boolean } = {}) =>
      act(() => stopWork(order, operation, person, by, own)),
    /** A report as it is saved, and once posted what it did. */
    reportOf: (id: string) => {
      const { posted, operation, order, good, scrapped, at: _at, received: _received, ...head } = reportOf(id);
      return {
        ...head, order, operation: known(orderOf(order).operations.find((one) => one.line === operation), `the operation of ${id}`).number,
        ...(posted
          ? { ...format({ good: posted.good, scrapped: posted.scrapped }), minutes: posted.minutes, into: posted.into, takes: posted.takes.map(({ material, quantity }) => ({ material, quantity: formatDecimal(quantity) })) }
          : { good: String(good), scrapped: String(scrapped) }),
      };
    },
    reports: () => [...reports.keys()],

    /** Does `work` as before rule 113 looked at days: for what was posted then. */
    beforeRule113: (work: () => void) => {
      isBeforeRule113 = true;
      try {
        work();
      } finally {
        isBeforeRule113 = false;
      }
    },
    /** Of an issue, a return or a report. */
    reverse: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) => act(() => reverse(id, as, date ?? dayOf(now()), by)),

    // ---- Finding a batch ----

    /** An order is shown with what it used of the batches on the list, a conversion with all that went out. */
    whereDidItGo: (item: string, batch: string) => {
      const { found, list } = follow(item, batch, 'used', 'made');
      const orders = found.map(({ level, order: { id, converted, used, made } }): Stop => (
        converted ? { level, order: id, converted, used, made } : { level, order: id, used: used.filter((one) => one.batch !== null && list.has(keyOf(one.item, one.batch))), made }
      ));
      return { orders, movements: movementsOf(list, 'issue', ['sale', 'sample']) };
    },
    /** A receipt with the reason *made* has no work order: nobody recorded what it was made from. */
    whatIsInIt: (item: string, batch: string) => {
      const { found, list } = follow(item, batch, 'made', 'used');
      return { orders: found.map(({ level, order: { id, converted, used, made } }): Stop => ({ level, order: id, ...(converted ? { converted } : {}), used, made })), movements: movementsOf(list, 'receipt') };
    },
    batch: (item: string, number: string) => ({ ...known(batches.get(keyOf(item, number)), `batch ${number} of ${item}`) }),
  };
  return {
    calls,
    /** For `outside.ts`, `outside-cost.ts`, `planner.ts`, `quality.ts` and `missing.ts`. */
    inside: {
      bills, orders, reports, issues, orderOf, operationOf, isLive, openOf, progress, showMaterial, isToHandOut, sentFor, activeBill, reportsOf, reportOf, reportedOf, releasedOrder,
      checkPassedOn, checkWanted, saveIssue, saveOrder, reserveMade, reserveAgain, settle, isNeverReleased, heldBy, checkConnected, isKnownBatch, plannedMinutes, rateOf,
    },
  };
}
