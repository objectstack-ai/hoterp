/**
 * Purchase requests: rules 46, 47 (request lines) and 49 of docs/stages/02/design.md with what rule 218 of docs/stages/06-quality/design.md
 * adds to it, and the states of a request, written from the design alone, before any code of theirs. It goes on from `trade.ts`. ⛔ A card
 * that writes posting code does not edit it.
 *
 * What a request line has *ordered* is added up from the purchase order lines that name it when it is asked for.
 */
import { formatDecimal, parseDecimal } from './decimal';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { refuse, type Day, type Decimal, type LeftLine, type RequestRef, type Stock } from './stock';
import type { LineRef, OrderLine, StoredLine, StoredOrder, Trade } from './trade';

export interface RequestLine {
  /** Its number, which the system gives. When a request is saved again, it says which line this is; without one the line is new. */
  line?: number;
  /** The item, or a description of something that is not in the item list yet. */
  item?: string;
  description?: string;
  quantity: Decimal;
  unit?: string;
  warehouse?: string;
  neededBy?: Day;
  /** The sales order line it is for. */
  for?: LineRef;
}
export interface PurchaseRequest { id: string; note?: string; lines: RequestLine[] }

interface StoredRequestLine {
  line: number;
  item: string | null;
  description: string | null;
  quantity: string;
  /** `null`: the base unit of the item that somebody sets later. */
  unit: string | null;
  warehouse: string | null;
  neededBy: Day | null;
  for: LineRef | null;
  /** From Submit on, or since Purchasing set the item. */
  perUnit: bigint | null;
  base: bigint | null;
}
interface StoredRequest {
  id: string;
  /** Counts the requests, so that they have the sequence of their numbers. */
  number: number;
  writer: string;
  note: string;
  status: 'draft' | 'submitted' | 'rejected' | 'closed';
  reason: string | null;
  lines: StoredRequestLine[];
  lastLine: number;
}
type InRequest = { request: StoredRequest; line: StoredRequestLine };

/** Who does it: the sets of a person, and the person, because a request belongs to its writer. */
export interface Person { by?: PermissionSet[]; who?: string }

const MAX_LINES = 500;
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const larger = (a: bigint, b: bigint) => (a > b ? a : b);

export function createRequests(stock: Stock['inside'], trade: Trade['inside']) {
  const { allow, known, limitDecimals, itemOf, warehouseOf, convert, baseOf, numbered, checkUnits } = stock;
  const { act, set } = stock.undo;
  const { allLines, orderOf, lineOf, openOf, moved, isLive, free, written, documents, saveDrafts, supplierFor, lowQuantity } = trade;
  const requests = new Map<string, StoredRequest>();
  let lastNumber = 0;

  const requestOf = (id: string) => known(requests.get(id), `request ${id}`);
  const lineOfRequest = ({ request, line }: RequestRef) =>
    known(requestOf(request).lines.find((one) => one.line === line), `line ${line} of ${request}`);
  const all = (): InRequest[] => [...requests.values()].flatMap((request) => request.lines.map((line) => ({ request, line })));
  const naming = (ref: RequestRef) => allLines('purchase').filter(({ line }) => line.request?.request === ref.request && line.request.line === ref.line);
  const isService = (item: string) => itemOf(item).kind === 'service';
  /** A line that nobody has confirmed yet, also one added to an order that was reopened. */
  const isNeverConfirmed = ({ order, line }: ReturnType<typeof naming>[number]) => order.status === 'draft' && !line.confirmed;

  // ---- The words of the design ----

  /** Rule 46. */
  const orderedOn = (ref: RequestRef) => naming(ref).reduce((sum, { order, line }) => {
    if (isLive(order)) return sum + line.ordered;
    if (order.status !== 'closed') return sum;
    const { delivered, returned } = moved({ order: order.id, line: line.line });
    return sum + delivered - returned;
  }, 0n);
  const openOn = ({ request, line }: InRequest) =>
    request.status !== 'submitted' || line.base === null ? 0n : notBelowZero(line.base - orderedOn({ request: request.id, line: line.line }));
  /** What a line of a draft asks for: what Submit would make of it now. */
  const drafted = ({ item, quantity, unit }: StoredRequestLine) => (item === null ? 0n : baseOf({ item, quantity, unit: unit ?? undefined }) ?? 0n);

  // ---- A request and its states ----

  const checkWriter = ({ id, writer }: StoredRequest, who: string) => {
    if (writer !== who) refuse('role', `${id} is of ${writer}`);
  };
  const checkDraft = ({ id, status }: StoredRequest) => {
    if (status !== 'draft') refuse(8, `${id} is ${status}`);
  };
  const checkSubmitted = ({ id, status }: StoredRequest) => {
    if (status !== 'submitted') refuse(46, `${id} is ${status}`);
  };
  /** Refuses while a purchase order that is not cancelled names one of these lines. */
  const checkNotNamed = ({ id }: StoredRequest, lines: { line: number }[]) => {
    const order = lines.flatMap(({ line }) => naming({ request: id, line })).find((one) => one.order.status !== 'cancelled')?.order;
    if (order) refuse(46, `${order.id} names a line of ${id}`);
  };
  /** Rule 46: the lines of cancelled orders stay without the link. */
  const unlink = ({ id }: StoredRequest, gone: { line: number }[]) => {
    for (const { line } of gone) for (const one of naming({ request: id, line })) set(one.line, { request: null });
  };

  const save = ({ id, note = '', lines: given }: PurchaseRequest, by: PermissionSet[], who: string) => {
    allow(by, 'write a request');
    const before = requests.get(id);
    if (before) {
      checkWriter(before, who);
      checkDraft(before);
    } else trade.notTaken(id);
    const { lines: withNumbers, lastLine } = numbered(given, before);
    const lines = withNumbers.map(({ line, item = null, description = null, quantity, unit, warehouse = null, neededBy = null, for: link = null }): StoredRequestLine => {
      if (item === null && !description) refuse('document', `Line ${line} names no item and describes none`);
      const exact = limitDecimals(quantity, 1, 'The quantity');
      if (exact < 0n) refuse(1, `The quantity is below zero: ${quantity}`);
      if (warehouse !== null) warehouseOf(warehouse);
      if (link) {
        if (orderOf(link.order).kind !== 'sales') throw new Error(`${link.order} is not a sales order`);
        lineOf(link);
      }
      const kept = unit ?? (item === null ? null : itemOf(item).unit);
      return { line, item, description, quantity: formatDecimal(exact), unit: kept, warehouse, neededBy, for: link, perUnit: null, base: null };
    });
    const withItem = <T extends { item?: string | null; unit?: string | null; line?: number }>(some: T[]) =>
      some.flatMap(({ line, item, unit }) => (item ? [{ line, item, unit: unit ?? undefined }] : []));
    checkUnits(withItem(given), withItem(before?.lines ?? []));
    const gone = before?.lines.filter((old) => !lines.some(({ line }) => line === old.line)) ?? [];
    if (before) {
      checkNotNamed(before, gone);
      unlink(before, gone);
    }
    requests.set(id, { id, number: before?.number ?? ++lastNumber, writer: who, note, status: 'draft', reason: null, lines, lastLine });
  };

  const remove = (id: string, by: PermissionSet[], who: string) => {
    const request = requestOf(id);
    allow(by, 'write a request');
    checkWriter(request, who);
    checkDraft(request);
    checkNotNamed(request, request.lines);
    unlink(request, request.lines);
    requests.delete(id);
  };

  /** What Submit, and Purchasing's setting of an item, ask of a line. */
  const checkGoods = (line: Pick<StoredRequestLine, 'line' | 'item' | 'warehouse' | 'for'>) => {
    if (line.warehouse !== null && !warehouseOf(line.warehouse).active) refuse(29, `${line.warehouse} is inactive`);
    if (line.item === null) return;
    if (itemOf(line.item).active === false) refuse(29, `${line.item} is inactive`);
    if (isService(line.item) && line.warehouse !== null) refuse(29, `Line ${line.line}: a service names no warehouse`);
    if (line.for && lineOf(line.for).item !== line.item) refuse(29, `Line ${line.line} is for a line of another item`);
  };
  const submit = (id: string, by: PermissionSet[], who: string) => {
    const request = requestOf(id);
    allow(by, 'write a request');
    checkWriter(request, who);
    checkDraft(request);
    if (request.lines.length < 1 || request.lines.length > MAX_LINES) refuse(46, `A request has 1 to ${MAX_LINES} lines, not ${request.lines.length}`);
    const worked = request.lines.map((line) => {
      checkGoods(line);
      if (line.item === null && parseDecimal(line.quantity)! <= 0n) refuse(1, `Line ${line.line} asks for nothing`);
      return { line, ...(line.item === null ? { perUnit: null, base: null } : convert({ item: line.item, quantity: line.quantity, unit: line.unit ?? undefined })) };
    });
    for (const { line, perUnit, base } of worked) set(line, { perUnit, base });
    set(request, { status: 'submitted' });
  };
  const withdraw = (id: string, by: PermissionSet[], who: string) => {
    const request = requestOf(id);
    allow(by, 'write a request');
    checkWriter(request, who);
    checkSubmitted(request);
    checkNotNamed(request, request.lines);
    set(request, { status: 'draft' });
    for (const line of request.lines) set(line, { perUnit: null, base: null });
  };
  const reject = (id: string, reason: string, by: PermissionSet[]) => {
    const request = requestOf(id);
    allow(by, 'decide on a request');
    checkSubmitted(request);
    if (reason.trim() === '') refuse('document', 'A rejection says why');
    // What is ordered in part is closed and not rejected.
    checkNotNamed(request, request.lines);
    set(request, { status: 'rejected', reason: reason.trim() });
  };
  const close = (id: string, by: PermissionSet[]) => {
    const request = requestOf(id);
    allow(by, 'decide on a request');
    checkSubmitted(request);
    set(request, { status: 'closed' });
  };
  /** Rule 46: what Purchasing may set on a line of a submitted request. What is left out stays. */
  const setLine = ({ request: id, line: number }: RequestRef, patch: { item?: string; warehouse?: string | null }, by: PermissionSet[]) => {
    const request = requestOf(id);
    const line = lineOfRequest({ request: id, line: number });
    allow(by, 'decide on a request');
    checkSubmitted(request);
    checkNotNamed(request, [line]);
    const next = { ...line, ...patch };
    checkGoods(next);
    const isSet = patch.item !== undefined && patch.item !== line.item;
    const unit = next.unit ?? (next.item === null ? null : itemOf(next.item).unit);
    set(line, { ...patch, unit, ...(isSet ? convert({ item: patch.item!, quantity: line.quantity, unit: unit ?? undefined }) : {}) });
  };

  // ---- Order and Request ----

  /** Rule 47, on ticked lines of requests. The orders are named `as-1`, `as-2` and so on. */
  const order = (refs: RequestRef[], as: string, chosen: string | undefined, by: PermissionSet[]) => {
    allow(by, 'write a purchase order');
    const leftLines: LeftLine[] = [];
    const drafts = new Set<string>();
    const wanted: { supplier: string; line: OrderLine }[] = [];
    const ticked = refs.map((ref) => ({ request: requestOf(ref.request), line: lineOfRequest(ref) }))
      .sort((a, b) => a.request.number - b.request.number || a.line.line - b.line.line);
    for (const { request, line } of ticked) {
      const ref = { request: request.id, line: line.line };
      const leave = (why: LeftLine['why']) => void leftLines.push({ ...ref, why });
      if (request.status !== 'submitted') { leave('not submitted'); continue; }
      const { item, base, perUnit } = line;
      if (item === null || base === null) { leave('no item'); continue; }
      const holding = naming(ref).filter(isNeverConfirmed);
      const quantity = openOn({ request, line }) - holding.reduce((sum, one) => sum + (baseOf(one.line) ?? 0n), 0n);
      if (quantity <= 0n) {
        leave('nothing left to order');
        for (const one of holding) drafts.add(one.order.id);
        continue;
      }
      if (!isService(item) && line.warehouse === null) { leave('no warehouse'); continue; }
      const supplier = supplierFor(item, chosen);
      if (supplier === undefined) { leave('no supplier'); continue; }
      wanted.push({
        supplier,
        line: {
          item, warehouse: line.warehouse ?? undefined, request: ref, for: line.for ?? undefined,
          ...written({ item, unit: line.unit!, quantity: line.quantity, perUnit, ordered: base }, quantity),
        },
      });
    }
    const made = saveDrafts(wanted, as, by);
    return { made, ...(drafts.size > 0 ? { drafts: [...drafts] } : {}), ...(leftLines.length > 0 ? { leftLines } : {}) };
  };

  /** A draft request, and a further one after 500 lines: `as`, `as-2` and so on. None when nothing is asked for. */
  const ask = (as: string, lines: RequestLine[], by: PermissionSet[], who: string) =>
    Array.from({ length: Math.ceil(lines.length / MAX_LINES) }, (_, i) => {
      const id = i === 0 ? as : `${as}-${i + 1}`;
      save({ id, lines: lines.slice(i * MAX_LINES, (i + 1) * MAX_LINES) }, by, who);
      return id;
    });
  /** Rule 49: Request on ticked reorder levels. */
  const requestLow = (ticked: { item: string; warehouse: string }[], as: string, by: PermissionSet[], who: string) => {
    allow(by, 'write a request');
    const looked = ticked.map((level) => ({ ...level, ...lowQuantity(level) }));
    const left = looked.filter(({ quantity }) => quantity <= 0n).map(({ item, warehouse }) => ({ item, warehouse, why: 'nothing left to order' as const }));
    const drafts = [...new Set(looked.flatMap(({ quantity, asking }) => (quantity <= 0n ? asking : [])))];
    const lines = looked.filter(({ quantity }) => quantity > 0n).map(({ item, warehouse, quantity }) => ({ item, warehouse, quantity: formatDecimal(quantity) }));
    return { made: ask(as, lines, by, who), ...(drafts.length > 0 ? { drafts } : {}), ...(left.length > 0 ? { left } : {}) };
  };

  /** Rule 49: what live purchase orders and requests for a sales order line will still bring. */
  const stillComing = (ref: LineRef) => {
    const isFor = (line: { for: LineRef | null }) => line.for?.order === ref.order && line.for.line === ref.line;
    const byOrders = allLines('purchase').filter(({ line }) => isFor(line)).reduce((sum, { order: one, line }) => (
      sum + openOf(one, line) + (isNeverConfirmed({ order: one, line }) && line.request === null ? baseOf(line) ?? 0n : 0n)
    ), 0n);
    return all().filter(({ line }) => isFor(line)).reduce((sum, one) => sum + openOn(one) + (one.request.status === 'draft' ? drafted(one.line) : 0n), byOrders);
  };
  /** Rule 218: what waits for inspection of the receipts for a sales order line. */
  const waitsFor = (ref: LineRef) => [...documents.values()].filter(({ kind }) => kind === 'receipt').reduce((sum, { id, posted }) => (
    posted.reduce((all, one) => {
      const its = lineOf({ order: one.order, line: one.orderLine }).for;
      return its?.order === ref.order && its.line === ref.line ? all + stock.quality.waitingFrom(id, one.line) : all;
    }, sum)
  ), 0n);
  /** Rules 49 and 218: Request what is missing, on a sales order. */
  const requestMissing = (id: string, as: string, by: PermissionSet[], who: string) => {
    allow(by, 'write a sales order');
    const sales = orderOf(id);
    if (sales.kind !== 'sales') throw new Error(`${id} is not a sales order`);
    /** What each line of this order takes from what is free. */
    const taken = new Map<StoredLine, bigint>();
    /** Rule 36: what is free is first for the draft deliveries of other lines, as far as these have it not reserved, and for the lines before. */
    const heldByOthers = (line: StoredLine, warehouse: string) => {
      const beyond = new Map<StoredLine, bigint>();
      for (const document of documents.values()) {
        if (document.status !== 'draft' || document.kind !== 'delivery' || document.warehouse !== warehouse) continue;
        for (const one of document.lines) {
          const other = lineOf({ order: one.order, line: one.orderLine });
          if (other === line || other.item !== line.item) continue;
          beyond.set(other, (beyond.get(other) ?? (other.warehouse === warehouse ? -other.reserved : 0n)) + (baseOf(one) ?? 0n));
        }
      }
      for (const [other, quantity] of taken) {
        if (other.item === line.item && other.warehouse === warehouse) beyond.set(other, larger(beyond.get(other) ?? 0n, quantity));
      }
      return [...beyond.values()].reduce((sum, quantity) => sum + notBelowZero(quantity), 0n);
    };
    const lines = sales.lines.flatMap((line): RequestLine[] => {
      if (line.warehouse === null || isService(line.item)) return [];
      const waiting = openOf(sales, line) - line.reserved;
      const rest = notBelowZero(notBelowZero(free(line.item, line.warehouse)) - heldByOthers(line, line.warehouse));
      const takes = smaller(waiting, rest);
      taken.set(line, takes);
      const ref = { order: id, line: line.line };
      const missing = waiting - takes - stillComing(ref) - waitsFor(ref);
      return missing > 0n ? [{ item: line.item, warehouse: line.warehouse, quantity: formatDecimal(missing), neededBy: line.due ?? undefined, for: ref }] : [];
    });
    return { made: ask(as, lines, by, who) };
  };

  // ---- What orders and stage 1's rules ask ----

  Object.assign(trade.requests, {
    checkNamed: (ref: RequestRef) => checkSubmitted(requestOf(ref.request)),
    itemOn: (ref: RequestRef) => lineOfRequest(ref).item,
    coming: (item: string, warehouse: string) => all().reduce((sum, one) => (one.line.item === item && one.line.warehouse === warehouse ? sum + openOn(one) : sum), 0n),
    asking: (item: string, warehouse: string) => all()
      .filter(({ request, line }) => request.status === 'draft' && line.item === item && line.warehouse === warehouse)
      .map(({ request, line }) => ({ id: request.id, base: drafted(line) })),
    names: (item: string) => all().some(({ line }) => line.item === item),
    hasOpenLines: (warehouse: string) => all().some((one) => one.line.warehouse === warehouse && openOn(one) > 0n),
    unlink: (id: string, gone: number[]) => {
      for (const { line } of all()) if (line.for?.order === id && gone.includes(line.for.line)) set(line, { for: null });
    },
  } satisfies Trade['inside']['requests']);

  const somebody = ({ by = ADMINISTRATOR, who = 'somebody' }: Person = {}) => [by, who] as const;
  return {
    /** Creates a request as a draft, or replaces it with all its lines: one that is no longer given is deleted. */
    saveRequest: (request: PurchaseRequest, person?: Person) => act(() => save(request, ...somebody(person))),
    deleteRequest: (id: string, person?: Person) => act(() => remove(id, ...somebody(person))),
    submit: (id: string, person?: Person) => act(() => submit(id, ...somebody(person))),
    withdraw: (id: string, person?: Person) => act(() => withdraw(id, ...somebody(person))),
    reject: (id: string, reason: string, by = ADMINISTRATOR) => act(() => reject(id, reason, by)),
    closeRequest: (id: string, by = ADMINISTRATOR) => act(() => close(id, by)),
    /** Rule 46: sets the item, the warehouse or both on a line of a submitted request. */
    setRequestLine: (ref: RequestRef, patch: { item?: string; warehouse?: string | null }, by = ADMINISTRATOR) => act(() => setLine(ref, patch, by)),
    /** Rule 47: Order on ticked lines of requests. */
    orderRequested: (lines: RequestRef[], as: string, { supplier, by = ADMINISTRATOR }: { supplier?: string; by?: PermissionSet[] } = {}) =>
      act(() => order(lines, as, supplier, by)),
    /** Rule 49: Request on ticked reorder levels, one draft request `as`. */
    requestLow: (levels: { item: string; warehouse: string }[], as: string, person?: Person) => act(() => requestLow(levels, as, ...somebody(person))),
    /** Rule 49: Request what is missing on a sales order, one draft request `as`. */
    requestMissing: (order: string, as: string, person?: Person) => act(() => requestMissing(order, as, ...somebody(person))),
    mayReadRequest: (id: string, { by = [], who }: Person) =>
      may(by, "read everybody's requests") || (may(by, 'write a request') && requestOf(id).writer === who),
    request: (id: string) => {
      const { lines, lastLine: _last, number: _number, ...head } = requestOf(id);
      return {
        ...head,
        lines: lines.map(({ base, perUnit: _perUnit, ...line }) => ({
          ...line,
          baseQuantity: base === null ? null : formatDecimal(base),
          ordered: formatDecimal(orderedOn({ request: id, line: line.line })),
          open: formatDecimal(openOn({ request: requestOf(id), line: lineOfRequest({ request: id, line: line.line }) })),
        })),
      };
    },
    requests: () => [...requests.keys()],
  };
}
