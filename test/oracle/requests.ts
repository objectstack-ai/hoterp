/**
 * Purchase requests: rules 46, 47 (request lines) and 49 (reorder levels) of docs/stages/02/design.md, and the states of a request, written
 * from the design alone, before any code of theirs. It goes on from `trade.ts`, and `missing.ts` goes on from it. ⛔ A card that writes
 * posting code does not edit it.
 *
 * What a request line has *ordered* is added up from the purchase order lines that name it when it is asked for.
 */
import { isDeepStrictEqual } from 'node:util';
import { exactly, formatDecimal, parseDecimal } from './decimal';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { NOTHING_ASKED, refuse, type Asked, type OrderedTwice, type Day, type Decimal, type Done, type ForRef, type LeftLine, type RequestRef, type Stock } from './stock';
import { isSameRequest, type OrderLine, type Trade } from './trade';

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
  /** The sales order line or material it is for. */
  for?: ForRef;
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
  for: ForRef | null;
  /** From Submit on, or since Purchasing set the item. */
  perUnit: bigint | null;
  base: bigint | null;
  /** Rule 346: Purchasing set its item, and nobody has changed it since. */
  isItemSet: boolean;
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

export type Requests = ReturnType<typeof createRequests>;

export function createRequests(stock: Stock['inside'], trade: Trade['inside']) {
  const { allow, known, limitDecimals, itemOf, warehouseOf, convert, leftAfter, numbered, checkUnits } = stock;
  const { act, set } = stock.undo;
  const { allLines, moved, isLive, written, saveDrafts, checkChosen, supplierFor, lowQuantity, named, reserverOf, saysBeyondLeft } = trade;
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

  /** Rule 46: what a purchase order line counts for in *ordered*. */
  const countsFor = ({ order, line }: ReturnType<typeof naming>[number]) => {
    if (isLive(order)) return line.ordered;
    if (order.status !== 'closed') return 0n;
    const { delivered, returned } = moved({ order: order.id, line: line.line });
    return delivered - returned;
  };
  const orderedOn = (ref: RequestRef) => naming(ref).reduce((sum, one) => sum + countsFor(one), 0n);
  const openOn = ({ request, line }: InRequest) =>
    request.status !== 'submitted' || line.base === null ? 0n : notBelowZero(line.base - orderedOn({ request: request.id, line: line.line }));
  /** What a line of a draft asks for: what Submit would make of it now, or the quantity that it would refuse (rule 47). */
  const drafted = ({ item, quantity, unit }: StoredRequestLine): Asked => (item === null ? NOTHING_ASKED : stock.asks({ item, quantity, unit: unit ?? undefined }));

  /** Rule 46: what lines of a purchase order ask for a request line, against what the others have left of it. With *Confirm anyway* it says what it would have refused. */
  const checkOrdered: typeof trade.requests.checkOrdered = (order, asked, anyway) => {
    const refs = asked.flatMap(({ line }) => line.request ?? []).filter((ref, index, every) => every.findIndex((one) => isSameRequest(one, ref)) === index);
    const twice = refs.flatMap((ref): OrderedTwice[] => {
      const add = (some: { order: string; quantity: bigint }[]) => [...new Set(some.map((one) => one.order))].map((id) => ({ order: id, quantity: total(some.filter((one) => one.order === id)) }))
        .filter(({ quantity }) => quantity > 0n);
      const shown = (some: ReturnType<typeof add>) => some.map((one) => ({ order: one.order, quantity: formatDecimal(one.quantity) }));
      const total = (some: { quantity: bigint }[]) => some.reduce((sum, { quantity }) => sum + quantity, 0n);
      const others = naming(ref).filter((one) => one.order.id !== order);
      const ordered = add(others.map((one) => ({ order: one.order.id, quantity: countsFor(one) })));
      const requested = lineOfRequest(ref).base ?? 0n;
      const mine = asked.filter(({ line }) => isSameRequest(line.request, ref));
      const asks = mine.reduce((sum, { base }) => sum + base, 0n);
      const agreed = mine.reduce((sum, { line }) => (isSameRequest(line.confirmedFor, ref) ? sum + line.ordered : sum), 0n);
      if (ordered.length === 0 || asks <= notBelowZero(requested - total(ordered)) || asks <= agreed) return [];
      const drafts = add(others.filter(isNeverConfirmed).map(({ order: { id }, line }) => ({ order: id, quantity: stock.baseOf(line) ?? 0n })));
      return [{ ...ref, requested: formatDecimal(requested), ordered: shown(ordered), drafts: shown(drafts) }];
    });
    if (twice.length === 0 || anyway) return twice;
    const say = (one: OrderedTwice) => `${one.requested} were requested on line ${one.line} of ${one.request}`
      + one.ordered.map((other) => `, ${other.order} has ordered ${other.quantity}`).join('') + one.drafts.map((other) => `, the draft ${other.order} asks for ${other.quantity}`).join('');
    return refuse(46, twice.map(say).join('; '), { orderedTwice: twice });
  };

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
  const namedBy = (ref: RequestRef) => naming(ref).find((one) => one.order.status !== 'cancelled')?.order;
  const isNamed = (ref: RequestRef) => namedBy(ref) !== undefined;
  /** Refuses while a purchase order that is not cancelled names one of these lines. */
  const checkNotNamed = ({ id }: StoredRequest, lines: { line: number }[]) => {
    const order = lines.map(({ line }) => namedBy({ request: id, line })).find((one) => one !== undefined);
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
      stock.approval.checkFree(id);
    } else trade.notTaken(id);
    const { lines: withNumbers, lastLine } = numbered(given, before);
    const lines = withNumbers.map(({ line, item = null, description = null, quantity, unit, warehouse = null, neededBy = null, for: link = null }): StoredRequestLine => {
      if (item === null && !description) refuse('document', `Line ${line} names no item and describes none`);
      const exact = limitDecimals(quantity, 1, 'The quantity');
      if (exact < 0n) refuse(1, `The quantity is below zero: ${quantity}`);
      if (warehouse !== null) warehouseOf(warehouse);
      if (link) reserverOf(link);
      const kept = unit ?? (item === null ? null : itemOf(item).unit);
      const old = before?.lines.find((one) => one.line === line);
      return { line, item, description, quantity: formatDecimal(exact), unit: kept, warehouse, neededBy, for: link, perUnit: null, base: null, isItemSet: old?.isItemSet === true && old.item === item };
    });
    const withItem = <T extends { item?: string | null; unit?: string | null; line?: number }>(some: T[]) =>
      some.flatMap(({ line, item, unit }) => (item ? [{ line, item, unit: unit ?? undefined }] : []));
    checkUnits(withItem(given), withItem(before?.lines ?? []));
    const gone = before?.lines.filter((old) => !lines.some(({ line }) => line === old.line)) ?? [];
    if (before) {
      checkNotNamed(before, gone);
      unlink(before, gone);
    }
    const request: StoredRequest = { id, number: before?.number ?? ++lastNumber, writer: who, note, status: 'draft', reason: null, lines, lastLine };
    requests.set(id, request);
    stock.approval.saved(id, before === undefined, !isDeepStrictEqual(before, request), who);
  };

  const remove = (id: string, by: PermissionSet[], who: string) => {
    const request = requestOf(id);
    allow(by, 'write a request');
    checkWriter(request, who);
    checkDraft(request);
    checkNotNamed(request, request.lines);
    unlink(request, request.lines);
    requests.delete(id);
    stock.approval.deleted(id);
  };

  /** What Submit, and Purchasing's setting of an item, ask of a line. */
  const checkGoods = (line: Pick<StoredRequestLine, 'line' | 'item' | 'warehouse' | 'for'>) => {
    if (line.warehouse !== null && !warehouseOf(line.warehouse).active) refuse(29, `${line.warehouse} is inactive`);
    if (line.item === null) return;
    if (itemOf(line.item).active === false) refuse(29, `${line.item} is inactive`);
    if (isService(line.item) && line.warehouse !== null) refuse(29, `Line ${line.line}: a service names no warehouse`);
    if (line.for && reserverOf(line.for).item !== line.item) refuse(29, `Line ${line.line} is for a line of another item`);
  };
  const submit = (id: string, by: PermissionSet[], who: string): Done => {
    const request = requestOf(id);
    allow(by, 'write a request');
    checkWriter(request, who);
    checkDraft(request);
    stock.approval.checkFree(id);
    if (request.lines.length < 1 || request.lines.length > MAX_LINES) refuse(46, `A request has 1 to ${MAX_LINES} lines, not ${request.lines.length}`);
    const worked = request.lines.map((line) => {
      checkGoods(line);
      if (line.item === null && parseDecimal(line.quantity)! <= 0n) refuse(1, `Line ${line.line} asks for nothing`);
      return { line, ...(line.item === null ? { perUnit: null, base: null } : convert({ item: line.item, quantity: line.quantity, unit: line.unit ?? undefined })) };
    });
    for (const { line, perUnit, base } of worked) set(line, { perUnit, base });
    set(request, { status: 'submitted' });
    return stock.approval.submitting(id, request.lines.map(({ line, item, description, unit, quantity, base, isItemSet: isSet }) => (
      { line, item, description, unit, quantity: parseDecimal(quantity)!, base: base ?? 0n, isSet }
    )), who);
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
    set(line, { ...patch, unit, ...(isSet ? convert({ item: patch.item!, quantity: line.quantity, unit: unit ?? undefined }) : {}), ...(isSet ? { isItemSet: true } : {}) });
    if (isSet) stock.approval.itemSet(id, number, { item: patch.item!, unit, base: line.base! });
  };

  // ---- Order and Request ----

  /**
   * Rule 47, on ticked lines of requests. The orders are named `as-1`, `as-2` and so on. `forLines` is the *warehouse for lines without one*:
   * a line of a stock item gets it, on the request too, when it gets onto a draft and Purchasing could still set its warehouse (rule 46).
   */
  const order = (refs: RequestRef[], as: string, chosen: string | undefined, forLines: string | undefined, by: PermissionSet[]) => {
    allow(by, 'write a purchase order');
    checkChosen(chosen);
    if (forLines !== undefined && !warehouseOf(forLines).active) refuse(29, `${forLines} is inactive`);
    const leftLines: LeftLine[] = [];
    const drafts = new Set<string>();
    const partly = new Set<string>();
    const wanted: { supplier: string; line: OrderLine }[] = [];
    const ticked = refs.map((ref) => ({ request: requestOf(ref.request), line: lineOfRequest(ref) }))
      .sort((a, b) => a.request.number - b.request.number || a.line.line - b.line.line);
    for (const { request, line } of ticked) {
      const ref = { request: request.id, line: line.line };
      const leave = (why: LeftLine['why']) => void leftLines.push({ ...ref, why });
      if (request.status !== 'submitted') { leave('not submitted'); continue; }
      const { item, base, perUnit } = line;
      const holding = naming(ref).filter(isNeverConfirmed).map((one) => ({ id: one.order.id, ...stock.asks(one.line) })).filter((one) => one.exact > 0n);
      if (item === null || base === null) {
        leave('no item');
        for (const one of holding) partly.add(one.id);
        continue;
      }
      // The design says it of reorder levels and of what is missing: up to the item's decimals. Here too nobody could order the other half.
      const quantity = leftAfter(item, openOn({ request, line }), holding);
      if (quantity <= 0n) {
        leave(holding.length > 0 && itemOf(item).active === false ? 'inactive' : 'nothing left to order');
        for (const one of holding) drafts.add(one.id);
        continue;
      }
      for (const one of holding) partly.add(one.id);
      if (itemOf(item).active === false) { leave('inactive'); continue; }
      const warehouse = line.warehouse ?? (isService(item) || isNamed(ref) ? null : forLines ?? null);
      if (!isService(item) && warehouse === null) { leave('no warehouse'); continue; }
      const supplier = supplierFor(item, chosen);
      if (supplier === undefined) { leave('no supplier'); continue; }
      if (warehouse !== line.warehouse) set(line, { warehouse });
      wanted.push({
        supplier,
        line: {
          item, warehouse: warehouse ?? undefined, request: ref, for: line.for ?? undefined,
          ...written({ item, unit: line.unit!, quantity: line.quantity, perUnit, ordered: base }, quantity),
        },
      });
    }
    const made = saveDrafts(wanted, as, by);
    return { made, ...named({ drafts, partly }), ...(leftLines.length > 0 ? { leftLines } : {}), ...saysBeyondLeft(made) };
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
    const left = looked.filter(({ quantity }) => quantity <= 0n)
      .map(({ item, warehouse }) => ({ item, warehouse, why: stock.planning.isPlanned(item) ? 'planned by need' as const : 'nothing left to order' as const }));
    const drafts = new Set(looked.flatMap(({ quantity, asking }) => (quantity <= 0n ? asking : [])));
    const partly = new Set(looked.flatMap(({ quantity, asking }) => (quantity > 0n ? asking : [])));
    const lines = looked.filter(({ quantity }) => quantity > 0n).map(({ item, warehouse, quantity }) => ({ item, warehouse, quantity: formatDecimal(quantity) }));
    return { made: ask(as, lines, by, who), ...named({ drafts, partly }), ...(left.length > 0 ? { left } : {}) };
  };

  /** Rule 49: what a request line will still bring: its *open*, or what a draft asks for. */
  const comingOn = (one: InRequest): Asked => (one.request.status === 'draft' ? drafted(one.line) : { exact: exactly(openOn(one)) });

  // ---- What orders and stage 1's rules ask ----

  Object.assign(trade.requests, {
    checkNamed: (ref: RequestRef) => checkSubmitted(requestOf(ref.request)),
    checkOrdered,
    itemOn: (ref: RequestRef) => lineOfRequest(ref).item,
    coming: (item: string, warehouse: string) => all().reduce((sum, one) => (one.line.item === item && one.line.warehouse === warehouse ? sum + openOn(one) : sum), 0n),
    asking: (item: string, warehouse: string) => all()
      .filter(({ request, line }) => request.status === 'draft' && line.item === item && line.warehouse === warehouse)
      .map(({ request, line }) => ({ id: request.id, ...drafted(line) })),
    names: (item: string) => all().some(({ line }) => line.item === item),
    hasOpenLines: (warehouse: string) => all().some((one) => one.line.warehouse === warehouse && openOn(one) > 0n),
    unlink: (isGone) => {
      for (const { line } of all()) if (line.for && isGone(line.for)) set(line, { for: null });
    },
  } satisfies Trade['inside']['requests']);

  const somebody = ({ by = ADMINISTRATOR, who = stock.approval.actor.who }: Person = {}) => [by, who] as const;
  const calls = {
    /** Creates a request as a draft, or replaces it with all its lines: one that is no longer given is deleted. */
    saveRequest: (request: PurchaseRequest, person?: Person) => act(() => save(request, ...somebody(person))),
    deleteRequest: (id: string, person?: Person) => act(() => remove(id, ...somebody(person))),
    submit: (id: string, person?: Person) => act(() => submit(id, ...somebody(person))),
    withdraw: (id: string, person?: Person) => act(() => withdraw(id, ...somebody(person))),
    reject: (id: string, reason: string, by = ADMINISTRATOR) => act(() => reject(id, reason, by)),
    closeRequest: (id: string, by = ADMINISTRATOR) => act(() => close(id, by)),
    /** Rule 46: sets the item, the warehouse or both on a line of a submitted request. */
    setRequestLine: (ref: RequestRef, patch: { item?: string; warehouse?: string | null }, by = ADMINISTRATOR) => act(() => setLine(ref, patch, by)),
    /** Rule 47: Order on ticked lines of requests. `warehouse` is the one for lines without one. */
    orderRequested: (lines: RequestRef[], as: string, { supplier, warehouse, by = ADMINISTRATOR }: { supplier?: string; warehouse?: string; by?: PermissionSet[] } = {}) =>
      act(() => order(lines, as, supplier, warehouse, by)),
    /** Rule 49: Request on ticked reorder levels, one draft request `as`. */
    requestLow: (levels: { item: string; warehouse: string }[], as: string, person?: Person) => act(() => requestLow(levels, as, ...somebody(person))),
    mayReadRequest: (id: string, { by = [], who }: Person) =>
      may(by, "read everybody's requests") || (may(by, 'write a request') && requestOf(id).writer === who),
    request: (id: string) => {
      const { lines, lastLine: _last, number: _number, ...head } = requestOf(id);
      return {
        ...head,
        lines: lines.map(({ base, perUnit: _perUnit, isItemSet: _isSet, ...line }) => ({
          ...line,
          baseQuantity: base === null ? null : formatDecimal(base),
          ordered: formatDecimal(orderedOn({ request: id, line: line.line })),
          open: formatDecimal(openOn({ request: requestOf(id), line: lineOfRequest({ request: id, line: line.line }) })),
        })),
      };
    },
    requests: () => [...requests.keys()],
  };
  return {
    calls,
    /** For `missing.ts`. */
    inside: { all, ask, comingOn, isNeverConfirmed, somebody },
  };
}
