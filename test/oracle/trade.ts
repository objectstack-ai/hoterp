/**
 * Buying and selling: rules 26 to 45, 47 (reorder levels), 48 and 50 of docs/stages/02/design.md, written from the design alone. It
 * goes on from the stock rules in `stock.ts`. Purchase requests are in `requests.ts`. The side of the purchase order of rules 272 to
 * 279 of docs/stages/05/design.md, about work done outside, is here too. ⛔ A card that writes posting code does not edit it.
 *
 * What an order line has delivered, returned and open is added up from the documents in force when it is asked for. Only *ordered*
 * and *reserved* are kept, because no document says them.
 */
import { isDeepStrictEqual } from 'node:util';
import { formatDecimal, parseDecimal, PLACES, roundHalfAway } from './decimal';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import {
  compare, keyOf, NOTHING_ASKED, onShelf, refuse, type Again, type Asked, type BeyondLeft, type Broken, type Change, type Day, type Decimal, type Done, type ForRef, type Kept, type Left, type LineRef, type Moved, type OrderedTwice, type Releases,
  type RequestRef, type Reserver, type Stock, type Waiting,
} from './stock';

export type { LineRef } from './stock';

/** A customer or a supplier. */
export interface Partner {
  code: string;
  /** Left out, it is the code. */
  name?: string;
  currency?: string;
  /** Where to deliver to, when an order does not say. */
  address?: string;
  active?: boolean;
  /** Stage 3. */
  terms?: string;
  taxRate?: string;
}
export interface SalesPrice { item: string; unit: string; currency: string; customer?: string; from: Day; price: Decimal }
export interface SupplierItem { item: string; supplier: string; unit: string; currency: string; price?: Decimal }

export interface OrderLine {
  /** Its number, which the system gives. When an order is saved again, it says which line this is; without one the line is new. */
  line?: number;
  item: string;
  quantity: Decimal;
  unit?: string;
  /** A line of a stock item names one, a line of a service none. The order's own warehouse is only a proposal of the form. */
  warehouse?: string;
  /** Only when one is entered: left out, the line keeps the price it has. `null` empties it. */
  price?: Decimal | null;
  discount?: Decimal;
  /** *Promised on* of a sales order, *expected on* of a purchase order. */
  due?: Day;
  wanted?: Day;
  /** The sales order line or material that a purchase order line is for. */
  for?: ForRef;
  /** The line of a purchase request that a purchase order line names. */
  request?: RequestRef;
  /** Stage 3. Left out, a new line looks for one (rule 53) and another keeps the one it has. `null` empties it. */
  taxRate?: string | null;
  /** Rule 272: the operation of a work order that this line is for, by its number. The warehouse is then that of the product when left out. */
  operation?: { order: string; number: number };
  /** *Scrapped pieces are paid*. */
  paysScrap?: boolean;
  /**
   * Rule 324, *From Blanket Order*: the blanket order and the number of its line. Left out, a new line looks for one and another keeps the one it
   * has; `null` empties it on a line that is there. Its `discount` is entered when it is another than the line had (rule 327).
   */
  blanket?: LineRef | null;
}
export interface Order {
  id: string;
  kind: 'sales' | 'purchase';
  /** The customer or the supplier. */
  partner: string;
  /** Today when left out. */
  date?: Day;
  currency?: string;
  address?: string;
  /** Stage 3. Those of the partner when left out on a new order, or when the partner changes; `null` for none. */
  terms?: string | null;
  /** *When confirmed* when left out. */
  reserve?: 'when confirmed' | 'by hand';
  /** Stage 3, of a sales order: the percentage of the total with tax that is asked for in advance. */
  deposit?: Decimal | null;
  lines: OrderLine[];
}

export interface DocumentLine {
  line?: number; order: string; orderLine: number; quantity: Decimal; unit?: string; batch?: string;
  /** Rule 383. */
  shelf?: string | null;
  /** Rule 276, for work done outside: `quantity` is then the good pieces, and `batch` the one that the last operation makes. */
  scrapped?: Decimal; reason?: string; anyway?: boolean;
}
export interface TradeDocument {
  id: string;
  kind: 'receipt' | 'delivery';
  partner: string;
  /** Not needed when every line is a service. */
  warehouse?: string;
  date?: Day;
  lines: DocumentLine[];
}
/** `returns` is the number of the line that is sent back. The batch is that line's when left out. A line without `line` on a draft that is there already is added by hand. */
export interface ReturnLine { line?: number; returns: number; quantity: Decimal; unit?: string; batch?: string; shelf?: string | null; replacement?: boolean }
export interface Return {
  id: string;
  /** The receipt or delivery it is made from. */
  of: string;
  /** The original's when left out. */
  warehouse?: string;
  date?: Day;
  lines: ReturnLine[];
}

export interface StoredLine {
  line: number;
  item: string;
  quantity: string;
  unit: string;
  warehouse: string | null;
  price: bigint | null;
  discount: bigint;
  due: Day | null;
  wanted: Day | null;
  for: ForRef | null;
  request: RequestRef | null;
  /** Rule 46: the request line it was last confirmed for. */
  confirmedFor: RequestRef | null;
  /** The day it was entered. */
  entered: Day;
  confirmed: boolean;
  ordered: bigint;
  /** Rule 26: what the unit held at the first Confirm with this unit. */
  perUnit: bigint | null;
  /** What the last Confirm found on the line: what is typed on a reopened order counts from the next one on (rule 32). */
  agreed: Pick<StoredLine, 'quantity' | 'unit' | 'perUnit' | 'price' | 'discount' | 'taxRate'> | null;
  reserved: bigint;
  taxRate: string | null;
  /** The operation's own `line`. */
  operation: { order: string; line: number } | null;
  paysScrap: boolean;
  /** Part 7B: the blanket order line it is taken from, and the one it named at its last Confirm. */
  blanket: LineRef | null;
  confirmedFrom: LineRef | null;
  /** Rule 325, as Confirm left it. What a closed order takes is worked out when it is asked for: `takes`. */
  taken: bigint;
}
export interface StoredOrder extends Required<Omit<Order, 'lines' | 'address' | 'deposit' | 'terms'>> {
  /** Counts the orders, so that those of one kind have the sequence of their order numbers. */
  number: number;
  /** The day it was entered. */
  entered: Day;
  address: string;
  status: 'draft' | 'confirmed' | 'closed' | 'cancelled';
  revision: number;
  firstConfirmedAt: number | null;
  lines: StoredLine[];
  lastLine: number;
  deposit: string | null;
  terms: string | null;
  /** Not confirmed since stage 3 was installed, so that it has no tax and no terms yet (*Upgrading*). */
  isBeforeTax: boolean;
  /** Rule 85: the total with tax, goods that are billed at the price of their bill, at which the accounts manager approved the credit, for this customer and in this currency. */
  approved: bigint | null;
  /** Rule 61: the total with tax of its last Confirm, also of lines that were deleted since. `null` where that was before stage 3. */
  confirmedTotal: bigint | null;
  /** Rule 61: the deposit that its last Confirm asked for, or `null` when that asked for none. */
  askedDeposit: bigint | null;
  /** Rule 61a: who let it be delivered without its deposit, when, and what was asked for then. */
  withoutDeposit: { by: PermissionSet[]; at: number; deposit: bigint } | null;
  /** Rule 46: who confirmed it anyway the last time, and what *Confirm* had named. */
  confirmedAnyway: { who: string; at: number; named: OrderedTwice[] } | null;
}
/** `byHand`: added to a draft return that a button made, so it names no line of what it returns (rules 38 and 214). */
interface StoredDocumentLine extends DocumentLine { line: number; item: string; returns?: number; replacement?: boolean; hold?: string; byHand?: true }
/** `base` is what it adds to *delivered*. `work` are the pieces of work done outside. */
interface PostedDocumentLine extends StoredDocumentLine { base: bigint; /** What its unit held. */ perUnit?: bigint; work?: { good: bigint; scrapped: bigint } }
interface StoredDocument {
  id: string;
  side: Order['kind'];
  kind: 'receipt' | 'delivery' | 'return';
  of?: string;
  partner: string;
  address: string;
  warehouse?: string;
  date: Day;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses?: string;
  lines: StoredDocumentLine[];
  lastLine: number;
  posted: PostedDocumentLine[];
}

const ONE = 10n ** BigInt(PLACES);
const HUNDRED = 100n * ONE;
const MAX_LINES = 500;
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
export const isSameRequest = (a: RequestRef | null | undefined, b: RequestRef | null | undefined) => !!a && !!b && a.request === b.request && a.line === b.line;
/** The world's list of currencies: two decimals for USD, none for JPY, three for KWD. */
export const currencyDecimals = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;

const WRITES = {
  sales: { order: 'write a sales order', document: 'write a delivery' },
  purchase: { order: 'write a purchase order', document: 'write a receipt' },
} as const satisfies Record<Order['kind'], Record<string, Act>>;

/** What purchase requests say to orders and to stage 1's rules. Without requests: nothing. `requests.ts` puts its own here. */
export interface RequestSide {
  /** Rule 29: refuses a line of a request that is not submitted. */
  checkNamed: (ref: RequestRef) => void;
  itemOn: (ref: RequestRef) => string | null;
  /** Rule 46, for *Confirm*: refuses what is asked for a request line beyond what other orders have left of it. */
  checkOrdered: (order: string, asked: { line: StoredLine; base: bigint }[], anyway: boolean) => OrderedTwice[];
  /** Rule 48: open on submitted requests for the warehouse. */
  coming: (item: string, warehouse: string) => bigint;
  /** Rule 47: what draft requests ask for. */
  asking: (item: string, warehouse: string) => ({ id: string } & Asked)[];
  names: (item: string) => boolean;
  hasOpenLines: (warehouse: string) => boolean;
  /** Rule 31: these lines of a sales order are gone. */
  /** Its lines that were for what is gone go on without the link. */
  unlink: (isGone: (ref: ForRef) => boolean) => void;
}

/** What a saved order line is to be looked at for (rules 324 and 327). */
export interface Finding {
  order: Pick<StoredOrder, 'kind' | 'partner' | 'currency' | 'date'>;
  line: Pick<StoredLine, 'item' | 'unit' | 'perUnit'>;
}
/** What blanket orders say to orders. Without any: nothing. `blanket.ts` puts its own here. */
export interface BlanketSide {
  /** Rule 324: the line that a line of an order finds by itself. `others` are the lines of the same order whose link was never confirmed. */
  find: (finding: Finding, others: StoredLine[]) => LineRef | null;
  /** Rule 324: refuses one that a person may not choose. */
  checkChosen: (ref: LineRef, finding: Finding) => void;
  /** Rule 327: the agreed price for the unit of the line, and the discount. `null` where the blanket order does not run on the order date. */
  priceFor: (ref: LineRef, finding: Finding) => { price: bigint; discount: bigint } | null;
  /** Rule 326: `more` is what the order would take of it beyond what it takes so far. */
  checkLeft: (ref: LineRef, order: StoredOrder, item: string, more: bigint) => void;
  /** Rule 329: the lines of blanket orders of which a draft asks for more than is left. */
  beyondLeft: (order: StoredOrder) => BeyondLeft[];
  names: (item: string) => boolean;
}

export type Trade = ReturnType<typeof createTrade>;

export function createTrade(stock: Stock['inside'], homeCurrency: string) {
  const { now, dayOf, allow, known, limitDecimals, stepOf, itemOf, warehouseOf, convert, baseOf, usable, billing } = stock;

  const customers = new Map<string, Partner>();
  const suppliers = new Map<string, Partner>();
  const salesPrices = new Map<string, SalesPrice>();
  const supplierItems = new Map<string, SupplierItem>();
  const orders = new Map<string, StoredOrder>();
  const documents = new Map<string, StoredDocument>();
  let lastNumber = 0;
  const beyondNoticed = new Set<string>();

  const requests: RequestSide = {
    checkNamed: ({ request }) => { throw new Error(`The model does not know request ${request}`); },
    checkOrdered: () => [], itemOn: () => null, coming: () => 0n, asking: () => [], names: () => false, hasOpenLines: () => false, unlink: () => {},
  };
  const blankets: BlanketSide = {
    find: () => null, checkChosen: ({ order }) => { throw new Error(`The model does not know blanket order ${order}`); }, priceFor: () => null, checkLeft: () => {}, beyondLeft: () => [],
    names: () => false,
  };
  const { set, put, act, onRefusal } = stock.undo;

  // ---- Looking things up ----

  const orderOf = (id: string) => known(orders.get(id), `order ${id}`);
  const documentOf = (id: string) => known(documents.get(id), `document ${id}`);
  const lineOf = ({ order, line }: LineRef) => known(orderOf(order).lines.find((one) => one.line === line), `line ${line} of ${order}`);
  const partnerOf = (kind: Order['kind'], code: string) =>
    known((kind === 'sales' ? customers : suppliers).get(code), `${kind === 'sales' ? 'customer' : 'supplier'} ${code}`);
  const isService = (item: string) => itemOf(item).kind === 'service';
  const refOf = ({ order, orderLine }: Pick<DocumentLine, 'order' | 'orderLine'>): LineRef => ({ order, line: orderLine });
  const notTaken = (id: string) => {
    if (orders.has(id) || documents.has(id) || stock.movements.has(id) || stock.counts.has(id)) throw new Error(`${id} is taken`);
  };
  /** A line as the last Confirm left it, or as it stands when it was never confirmed. */
  const asConfirmed = (line: StoredLine): StoredLine => ({ ...line, ...line.agreed });
  /** Every line of the orders, or of those of one kind, with its order. */
  const allLines = (kind?: Order['kind']) =>
    [...orders.values()].filter((order) => !kind || order.kind === kind).flatMap((order) => order.lines.map((line) => ({ order, line })));

  // ---- The words of the design ----

  /** What a line of a receipt or delivery adds to *delivered*: without the pieces that an inspection found bad and a decision scrapped (rule 213). */
  const addedBy = ({ id }: Pick<StoredDocument, 'id'>, { line, base, work }: PostedDocumentLine, through = '9999-12-31') =>
    (work ? stock.quality.scrappedOf(`${id}/${line}`).reduce((left, { date, pieces, isPaid }) => (isPaid || date > through ? left : left - pieces), base) : base);
  /**
   * Delivered, returned and to be replaced: the sums over the documents in force or, for a day, over those and the reversals dated
   * through it. So a document that was reversed later still counts on the days before its reversal.
   */
  const moved = ({ order, line }: LineRef, through = '9999-12-31') => {
    const sum = { delivered: 0n, returned: 0n, toBeReplaced: 0n };
    const isReversedLater = (id: string) => [...documents.values()].some(({ reverses, date }) => reverses === id && date > through);
    const stood = ({ id, status, date }: StoredDocument) => date <= through && (status === 'posted' || (status === 'reversed' && isReversedLater(id)));
    for (const document of documents.values()) {
      if (!stood(document)) continue;
      const { kind, posted } = document;
      for (const one of posted) {
        if (one.order !== order || one.orderLine !== line) continue;
        if (kind !== 'return') sum.delivered += addedBy(document, one, through);
        else {
          sum.returned += one.base;
          if (one.replacement) sum.toBeReplaced += one.base;
        }
      }
    }
    return sum;
  };
  /** The dates of the documents and reversals that moved goods of a line. */
  const movedOn = ({ order, line }: LineRef) => [...documents.values()]
    .filter(({ status, posted }) => status !== 'draft' && posted.some((one) => one.order === order && one.orderLine === line)).map(({ date }) => date);
  const isLive = ({ status, firstConfirmedAt }: StoredOrder) => status === 'confirmed' || (status === 'draft' && firstConfirmedAt !== null);
  const openOf = (order: StoredOrder, line: StoredLine) => {
    if (!isLive(order)) return 0n;
    const { delivered, toBeReplaced } = moved({ order: order.id, line: line.line });
    return notBelowZero(line.ordered - delivered + toBeReplaced);
  };
  const reservedIn = (item: string, warehouse: string) => allLines('sales')
    .reduce((sum, { line }) => (line.item === item && line.warehouse === warehouse ? sum + line.reserved : sum), stock.making.reserved(item, warehouse));
  const free = (item: string, warehouse: string) => usable(item, warehouse) - reservedIn(item, warehouse);

  /** Rule 35: the most of a line that asks for `ordered`. Each side has a percentage of its own. */
  const mostOf = (ref: LineRef, ordered = lineOf(ref).ordered) => {
    const item = itemOf(lineOf(ref).item);
    const percent = parseDecimal((orderOf(ref.order).kind === 'sales' ? item.mayBeDeliveredAbove : item.mayExceed) ?? 0)!;
    const step = stepOf(item);
    return (ordered * (HUNDRED + percent)) / HUNDRED / step * step;
  };
  const fits = (ref: LineRef, ordered?: bigint) => {
    const { delivered, toBeReplaced } = moved(ref);
    return delivered - toBeReplaced <= mostOf(ref, ordered);
  };
  const checkFits = (lines: StoredDocumentLine[], rule: Broken) => {
    for (const line of lines) if (!fits(refOf(line))) refuse(rule, `More ${line.item} than ${line.order} allows, which is ${formatDecimal(mostOf(refOf(line)))} at most`);
  };

  // ---- Prices ----

  /** Rule 28: the price found for a line, or `null`. */
  const findPrice = (order: Pick<StoredOrder, 'kind' | 'partner' | 'currency' | 'date'>, line: Pick<StoredLine, 'item' | 'unit' | 'perUnit'>) => {
    const item = itemOf(line.item);
    const inLineUnit = (price: Decimal, unit: string): bigint | null => {
      const exact = parseDecimal(price)!;
      if (unit === line.unit) return exact;
      const perUnit = line.perUnit ?? item.units.get(line.unit);
      return perUnit === undefined ? null : roundHalfAway(exact * perUnit, ONE) / ONE;
    };
    if (order.kind === 'purchase') {
      const offer = supplierItems.get(keyOf(line.item, order.partner));
      return offer?.price !== undefined && offer.currency === order.currency && [line.unit, item.unit].includes(offer.unit)
        ? inLineUnit(offer.price, offer.unit)
        : null;
    }
    for (const customer of [order.partner, undefined]) {
      for (const unit of [line.unit, item.unit]) {
        const latest = [...salesPrices.values()]
          .filter((one) => one.item === line.item && one.unit === unit && one.customer === customer)
          .filter((one) => one.currency === order.currency && one.from <= order.date)
          .sort((a, b) => compare(b.from, a.from))[0];
        // `null` where the line's unit is lost, so that a price for the base unit cannot be converted: the search goes on.
        const price = latest ? inLineUnit(latest.price, unit) : null;
        if (price !== null) return price;
      }
    }
    return null;
  };

  /** Rule 27. `null` without a price. */
  const amountOf = ({ quantity, price, discount }: Pick<StoredLine, 'quantity' | 'price' | 'discount'>, currency: string) => {
    if (price === null) return null;
    // Quantity and price count in 5 decimals each, the percentage in 5 and its hundred: 17 in all.
    const exact = parseDecimal(quantity)! * price * (HUNDRED - discount);
    return roundHalfAway(exact, 10n ** BigInt(17 - currencyDecimals(currency))) / 10n ** 12n;
  };

  /** Rule 53: the rate of a new line. */
  const findTaxRate = (kind: Order['kind'], partner: string, item: string | null) =>
    partnerOf(kind, partner).taxRate ?? (item === null ? null : itemOf(item).taxRate ?? null);

  // ---- Orders ----

  const isSameLine = (a: LineRef | null | undefined, b: LineRef | null | undefined) => (a?.order === b?.order && a?.line === b?.line);
  /**
   * `copyOf`: the lines that Copy brings along. Nobody enters them, so a unit that an item has lost comes along, and Confirm refuses it.
   * `isImport`: one import of up to 200 rows, which saves what it changes first. Its new lines do not count each other (rule 324).
   */
  const saveOrder = (given: Order, by: PermissionSet[], { copyOf, isImport = false }: { copyOf?: StoredLine[]; isImport?: boolean } = {}) => {
    const isCopy = copyOf !== undefined;
    allow(by, WRITES[given.kind].order);
    const before = orders.get(given.id);
    if (!before) notTaken(given.id);
    else if (before.status !== 'draft') refuse(30, `${given.id} is ${before.status}`);
    else stock.approval.checkFree(given.id);
    if (before && before.kind !== given.kind) throw new Error(`${given.id} is another kind of order`);
    const partner = partnerOf(given.kind, given.partner);
    const currency = given.currency ?? before?.currency ?? partner.currency ?? homeCurrency;
    if (before && before.firstConfirmedAt !== null) {
      if (before.partner !== given.partner) refuse(31, `${given.id} has been confirmed for ${before.partner}`);
      if (before.currency !== currency) refuse(31, `${given.id} has been confirmed in ${before.currency}`);
    }
    if (before && currency !== before.currency && before.lines.length > 0) refuse('document', 'The currency stays once the order has lines');
    const head = {
      id: given.id,
      kind: given.kind,
      partner: given.partner,
      currency,
      date: given.date ?? before?.date ?? dayOf(now()),
      address: given.address ?? before?.address ?? partner.address ?? '',
      reserve: given.reserve ?? before?.reserve ?? 'when confirmed',
      // Rule 54.
      terms: !billing.installed ? null : given.terms !== undefined ? given.terms : before?.partner === given.partner ? before.terms : partner.terms ?? null,
      deposit: given.deposit === undefined ? before?.deposit ?? null : given.deposit === null ? null : formatDecimal(limitDecimals(given.deposit, 61, 'The deposit')),
    } as const;

    const { lines: numberedLines, lastLine } = stock.numbered(given.lines, before);
    const goesToAnother = before !== undefined && before.partner !== given.partner;
    /** The lines of the order as they stand while they are saved, one after the other. Another customer or supplier takes every link off first. */
    const standing = new Map(before?.lines.filter((old) => !goesToAnother && numberedLines.some(({ line }) => line === old.line)).map((old) => [old.line, old]));
    /** What each line of an import finds: the lines that were there, as they are after the import, and none that is new. One that gets another item names none until it has looked itself. */
    const found = (): StoredLine[] => numberedLines.flatMap((line) => {
      const old = before?.lines.find((one) => one.line === line.line);
      if (!old) return [];
      if (savedLines.has(line.line)) return [savedLines.get(line.line)!];
      const { unit = itemOf(line.item).unit } = line;
      const isSame = old.item === line.item;
      return [{
        ...old, item: line.item, unit, quantity: formatDecimal(limitDecimals(line.quantity, 1, 'The quantity')), perUnit: isSame && old.unit === unit ? old.perUnit : null,
        blanket: line.blanket !== undefined ? line.blanket : isSame && !goesToAnother ? old.blanket : null,
      }];
    });
    const savedLines = new Map<number, StoredLine>();
    const saveLine = (line: (typeof numberedLines)[number], index: number): StoredLine => {
      const old = before?.lines.find((one) => one.line === line.line);
      const item = itemOf(line.item);
      const { unit = item.unit } = line;
      const work = line.operation && stock.outside.operation(line.operation.order, { number: line.operation.number });
      const operation = work ? { order: line.operation!.order, line: work.line } : null;
      const warehouse = line.warehouse ?? work?.to ?? null;
      const isSameWork = old !== undefined && old.operation?.order === operation?.order && old.operation?.line === operation?.line;
      if (old?.confirmed && !isSameWork) refuse(272, `Line ${line.line} has been confirmed: its operation stays`);
      if (work && given.kind === 'sales') throw new Error('Only a purchase order line is for work done outside');
      if (work && (!isSameWork || old!.item !== line.item) && work.service !== line.item) refuse(272, `Operation ${work.number} of ${operation!.order} is not ${line.item}`);
      if (work && unit !== item.unit) refuse(272, `Work done outside is ordered in ${item.unit}`);
      if (old?.confirmed && (old.item !== line.item || old.warehouse !== warehouse)) refuse(31, `Line ${line.line} has been confirmed: its item and warehouse stay`);
      const quantity = limitDecimals(line.quantity, 1, 'The quantity');
      if (quantity < 0n) refuse(1, `The quantity is below zero: ${line.quantity}`);
      const discount = parseDecimal(line.discount ?? 0);
      if (discount === null || discount % 1000n !== 0n || discount < 0n || discount > HUNDRED) refuse(27, `Not a discount: ${line.discount}`);
      if (line.for) {
        if (given.kind === 'sales') throw new Error('Only a purchase order line is for a sales order line');
        reserverOf(line.for);
      }
      if (line.request) {
        if (given.kind === 'sales') throw new Error('Only a purchase order line names a request line');
        // The link of a line that had it before is not looked at again until Confirm.
        if (!isSameRequest(old?.request, line.request)) requests.checkNamed(line.request);
        requests.itemOn(line.request);
      }
      const sameGoods = old !== undefined && old.item === line.item && old.unit === unit;
      // Rule 53: another item, customer or supplier looks up the rate anew.
      const isForSame = old?.item === line.item && before!.partner === given.partner;
      const saved: StoredLine = {
        line: line.line, item: line.item, quantity: formatDecimal(quantity), unit, warehouse, discount: discount!,
        due: line.due ?? null, wanted: line.wanted ?? null, for: line.for ?? null, request: line.request ?? null,
        confirmedFor: isSameRequest(old?.confirmedFor, line.request) ? old!.confirmedFor : null,
        price: sameGoods ? old.price : null,
        entered: old?.entered ?? dayOf(now()), confirmed: old?.confirmed ?? false, ordered: old?.ordered ?? 0n, reserved: old?.reserved ?? 0n,
        perUnit: sameGoods ? old.perUnit : null, agreed: old?.agreed ?? null, operation, paysScrap: line.paysScrap ?? (isSameWork && old!.paysScrap),
        blanket: null, confirmedFrom: old?.confirmedFrom ?? null, taken: old?.taken ?? 0n,
        taxRate: !billing.installed || (isCopy && line.taxRate === null) ? null
          : line.taxRate ?? (!isForSame ? findTaxRate(given.kind, given.partner, line.item) : line.taxRate === null ? null : old!.taxRate),
      };
      // An inactive one stays where it is, and may come back where it was confirmed last (rule 31).
      if (saved.taxRate !== old?.taxRate && saved.taxRate !== old?.agreed?.taxRate) billing.checkTaxRate(saved.taxRate);
      // One that was typed before the line was billed may stay until Confirm, and go back to the one that was billed.
      if (old && !before!.isBeforeTax && saved.taxRate !== old.taxRate && saved.taxRate !== old.agreed?.taxRate && billing.billed({ order: given.id, line: line.line }) > 0n) {
        refuse(31, `Line ${line.line} is billed: its tax rate stays ${old.agreed?.taxRate ?? 'empty'}`);
      }
      // Rule 324. A new line cannot be told to take from none: it finds one, and the field is emptied afterwards.
      const finding: Finding = { order: head, line: saved };
      const looks = old === undefined || old.item !== line.item || goesToAnother;
      const others = (isImport ? found() : [...standing.values()]).filter((one) => one.line !== line.line);
      if (line.blanket && !(isSameLine(line.blanket, old?.blanket) && !looks)) blankets.checkChosen(line.blanket, finding);
      saved.blanket = line.blanket ?? (looks ? blankets.find(finding, others.filter(({ confirmedFrom }) => confirmedFrom === null)) : line.blanket === null ? null : old.blanket);
      if (saved.confirmedFrom !== null && !isSameLine(saved.confirmedFrom, saved.blanket)) refuse(324, `Line ${line.line} was confirmed for a line of ${saved.confirmedFrom.order}: it goes on naming it`);

      const namedOne = (old ?? copyOf?.[index])?.blanket ?? null;
      const isEntered = !isCopy && line.price !== undefined && line.price !== null;
      const hasDiscount = line.discount !== undefined && !isCopy && discount !== old?.discount;
      const concernsBlanket = saved.blanket !== null || namedOne !== null;
      if (concernsBlanket && line.discount === undefined && old) saved.discount = old.discount;
      if (isEntered || (isCopy && !concernsBlanket && line.price !== undefined && line.price !== null)) {
        saved.price = limitDecimals(line.price!, 27, 'The price');
        if (saved.price < 0n) refuse(27, `The price is below zero: ${line.price}`);
      } else {
        const untouched = line.price === undefined && old !== undefined && JSON.stringify(saved, plain) === JSON.stringify(old, plain);
        if (line.price === null) saved.price = null;
        if (untouched) saved.price = old.price;
        else if (!concernsBlanket) saved.price ??= findPrice(head, saved);
        else priceFromBlanket(finding, saved, { old, namedOne, hasDiscount });
      }
      // Rule 327: a line that names none any more has the discount that is entered in the same save, or none, whatever becomes of its price.
      if (saved.blanket === null && namedOne !== null) saved.discount = hasDiscount ? discount! : 0n;
      standing.set(saved.line, saved);
      return saved;
    };
    const inTurn = numberedLines.map((line, index) => ({ line, index, isNew: !before?.lines.some((old) => old.line === line.line) }));
    if (isImport) inTurn.sort((a, b) => Number(a.isNew) - Number(b.isNew));
    for (const { line, index } of inTurn) savedLines.set(line.line, saveLine(line, index));
    const lines = numberedLines.map(({ line }) => savedLines.get(line)!);
    if (!isCopy) stock.checkUnits(given.lines, before?.lines);

    const gone = before?.lines.filter((old) => !lines.some((line) => line.line === old.line)) ?? [];
    dropLines(given.id, gone);
    const order: StoredOrder = {
      number: before?.number ?? ++lastNumber, entered: before?.entered ?? dayOf(now()),
      status: 'draft', revision: before?.revision ?? 0, confirmedAnyway: before?.confirmedAnyway ?? null, firstConfirmedAt: before?.firstConfirmedAt ?? null,
      isBeforeTax: before?.isBeforeTax ?? !billing.installed, approved: before && before.partner === head.partner && before.currency === head.currency ? before.approved : null,
      confirmedTotal: before?.confirmedTotal ?? null, askedDeposit: before?.askedDeposit ?? null, withoutDeposit: before?.withoutDeposit ?? null,
      ...head, lines, lastLine,
    };
    orders.set(given.id, order);
    stock.approval.saved(given.id, before === undefined, !isDeepStrictEqual(before, order));
    return order;
  };
  const plain = (_key: string, value: unknown) => (typeof value === 'bigint' ? value.toString() : value);
  /** Rule 327, for a line without an entered price that names a blanket order line or named one. `hasDiscount`: one is entered in the same save. */
  const priceFromBlanket = ({ order }: Finding, line: StoredLine, { old, namedOne, hasDiscount }: { old: StoredLine | undefined; namedOne: LineRef | null; hasDiscount: boolean }) => {
    if (line.blanket === null) {
      if (namedOne !== null) Object.assign(line, { price: findPrice(order, line) });
      return;
    }
    const unitChanged = old !== undefined && old.unit !== line.unit;
    const agreed = blankets.priceFor(line.blanket, { order, line });
    if (agreed !== null) {
      if (!isSameLine(namedOne, line.blanket) || old === undefined || unitChanged || line.price === null) Object.assign(line, agreed);
    } else if (unitChanged || line.price === null) {
      Object.assign(line, { price: findPrice(order, line), ...(hasDiscount ? {} : { discount: 0n }) });
    }
  };

  /** Rule 31: lines that a receipt or delivery names stay; who was for the others goes on without the link. */
  const dropLines = (id: string, gone: StoredLine[]) => {
    const taking = gone.find(({ taken }) => taken > 0n);
    if (taking) refuse(325, `Line ${taking.line} takes ${formatDecimal(taking.taken)} of ${taking.blanket!.order}: set it to 0 and confirm first`);
    const isGone = (ref: ForRef) => !ref.isMaterial && ref.order === id && gone.some(({ line }) => line === ref.line);
    for (const document of documents.values()) {
      if (document.lines.some((line) => isGone(refOf(line)))) refuse(31, `${document.id} names a line that would be deleted`);
    }
    for (const { line } of gone) if (billing.names({ order: id, line })) refuse(31, `A bill names line ${line}`);
    unlink(isGone);
    stock.making.unlink(isGone);
  };
  /** Purchase order lines and requests that were for what is gone go on without the link. */
  const unlink = (isGone: (ref: ForRef) => boolean) => {
    for (const { line } of allLines('purchase')) if (line.for && isGone(line.for)) set(line, { for: null });
    requests.unlink(isGone);
  };

  const deleteOrder = (id: string, by: PermissionSet[]) => {
    const order = orderOf(id);
    allow(by, WRITES[order.kind].order);
    if (order.status !== 'draft' || order.firstConfirmedAt !== null) refuse(30, `${id} has been confirmed`);
    dropLines(id, order.lines);
    orders.delete(id);
    stock.approval.deleted(id);
  };

  /** Rule 29. */
  const checkDue = (order: StoredOrder, day: Day | null) => {
    if (day !== null && day < order.date) refuse(29, `${day} is before the order date ${order.date}`);
  };

  /** Rules 41 and 43: what is open and not yet reserved, as far as stock is free. */
  const reserveFree = (order: StoredOrder, line: StoredLine) => {
    if (line.warehouse === null) return;
    const more = smaller(openOf(order, line) - line.reserved, free(line.item, line.warehouse));
    if (more > 0n) set(line, { reserved: line.reserved + more });
  };
  /** Rule 44. */
  const cutToOpen = (order: StoredOrder, line: StoredLine) => {
    const open = openOf(order, line);
    if (line.reserved > open) set(line, { reserved: open });
  };

  /** Rule 266: whether the day of the line has come near enough for the program to reserve it. */
  const isNear = ({ due, wanted }: StoredLine) => {
    const [day, through] = [due ?? wanted, stock.planning.reserveThrough()];
    return day === null || through === null || day <= through;
  };

  // ---- What orders take of blanket orders ----

  /** Rule 325: *ordered* less what came back for good, never below zero. */
  const takesWhenConfirmed = (order: StoredOrder, line: StoredLine, ordered = line.ordered) => {
    const { returned, toBeReplaced } = moved({ order: order.id, line: line.line });
    return notBelowZero(ordered - (returned - toBeReplaced));
  };
  /** Rule 325: what an order line takes of the blanket order line it names. */
  const takes = (order: StoredOrder, line: StoredLine): bigint => {
    if (line.confirmedFrom === null) return 0n;
    if (order.status !== 'closed') return line.taken;
    const { delivered, returned } = moved({ order: order.id, line: line.line });
    return notBelowZero(delivered - returned);
  };
  /** Rule 326. */
  const checkBlankets = (order: StoredOrder, worked: { line: StoredLine; base: bigint }[]) => {
    const named = new Map<string, { ref: LineRef; item: string; more: bigint }>();
    for (const { line, base } of worked) {
      if (line.blanket === null) continue;
      const key = keyOf(line.blanket.order, String(line.blanket.line));
      const one = named.get(key) ?? { ref: line.blanket, item: line.item, more: 0n };
      one.more += takesWhenConfirmed(order, line, base) - takes(order, line);
      named.set(key, one);
    }
    for (const { ref, item, more } of named.values()) if (more > 0n) blankets.checkLeft(ref, order, item, more);
  };

  const confirm = (id: string, by: PermissionSet[], anyway: boolean): Done => {
    const order = orderOf(id);
    allow(by, WRITES[order.kind].order);
    if (order.status !== 'draft') refuse(30, `${id} is ${order.status}`);
    stock.approval.checkFree(id);
    const before = stock.approval.lastConfirmed(order);
    if (order.lines.length < 1 || order.lines.length > MAX_LINES) refuse(29, `An order has 1 to ${MAX_LINES} lines, not ${order.lines.length}`);
    if (order.firstConfirmedAt === null && partnerOf(order.kind, order.partner).active === false) refuse(29, `${order.partner} is inactive`);
    if (order.date > dayOf(now())) refuse(29, `${order.date} is later than today`);

    const worked = order.lines.map((line) => {
      const item = itemOf(line.item);
      const isZero = parseDecimal(line.quantity) === 0n;
      if (!line.confirmed) {
        if (item.active === false) refuse(29, `${line.item} is inactive`);
        if (line.warehouse !== null && !warehouseOf(line.warehouse).active) refuse(29, `${line.warehouse} is inactive`);
        if (isZero) refuse(26, `Line ${line.line} asks for nothing`);
      }
      if ((item.kind === 'service' && line.operation === null) !== (line.warehouse === null)) refuse(29, 'A line of a stock item names a warehouse, a line of a service none');
      checkDue(order, line.due);
      checkDue(order, line.wanted);
      if (line.for && reserverOf(line.for).item !== line.item) refuse(29, `Line ${line.line} is for a line of another item`);
      if (line.request) {
        if (!line.confirmed) requests.checkNamed(line.request);
        if (requests.itemOn(line.request) !== line.item) refuse(29, `Line ${line.line} is for a requested line of another item`);
      }
      if (order.kind === 'sales' && line.price === null) refuse(28, `Line ${line.line} has no price`);
      const { perUnit, base } = isZero ? { perUnit: line.perUnit, base: 0n } : convert(line, line.perUnit ?? undefined);
      if (line.confirmed && base < line.ordered && !fits({ order: id, line: line.line }, base)) refuse(31, `More of line ${line.line} was delivered`);
      const billed = billing.billed({ order: id, line: line.line });
      if (order.kind === 'purchase' && base < line.ordered && base < billed) refuse(31, `More of line ${line.line} is billed`);
      if (line.agreed && !order.isBeforeTax && line.taxRate !== line.agreed.taxRate && billed > 0n) refuse(31, `Line ${line.line} is billed: its tax rate stays ${line.agreed.taxRate ?? 'empty'}`);
      if (line.operation && base > moved({ order: id, line: line.line }).delivered) {
        const { service, supplier, status, product } = stock.outside.operation(line.operation.order, line.operation);
        if (service !== line.item || supplier !== order.partner) refuse(272, `${line.operation.order} has it done by ${supplier}, as ${service}`);
        if (status === 'finished' || status === 'cancelled') refuse(272, `${line.operation.order} is ${status}`);
        // Half a piece could never be received, whatever decimals the service has.
        if (base % stepOf(itemOf(product)) !== 0n) refuse(272, `${formatDecimal(base)} has more decimals than ${product}: a line that was confirmed so is set to what was received`);
      }
      return { line, perUnit, base };
    });
    if (worked.every(({ base }) => base === 0n)) refuse(29, 'Nothing is ordered');
    checkBlankets(order, worked);
    // After every refusal that *Confirm anyway* does not pass.
    const named = requests.checkOrdered(id, worked, anyway);
    set(order, { confirmedAnyway: named.length === 0 ? null : { who: stock.approval.actor.who, at: now(), named } });

    for (const { line, perUnit, base } of worked) {
      set(line, {
        ordered: base, perUnit, confirmed: true, confirmedFor: line.request && { ...line.request },
        confirmedFrom: line.blanket, taken: line.blanket === null ? 0n : takesWhenConfirmed(order, line, base),
      });
    }
    if (billing.installed && order.isBeforeTax) {
      // *Upgrading*: also a line of which something is settled outside, and an order that was never confirmed.
      for (const line of order.lines) if (line.taxRate === null) set(line, { taxRate: findTaxRate(order.kind, order.partner, line.item) });
      set(order, { isBeforeTax: false, terms: order.terms ?? partnerOf(order.kind, order.partner).terms ?? null });
    }
    for (const line of order.lines) set(line, { agreed: { quantity: line.quantity, unit: line.unit, perUnit: line.perUnit, price: line.price, discount: line.discount, taxRate: line.taxRate } });
    set(order, { status: 'confirmed', revision: order.revision + 1, firstConfirmedAt: order.firstConfirmedAt ?? now() });
    if (order.kind === 'sales') {
      // Rule 85: an approval holds until a Confirm has a higher total.
      if (order.approved !== null && billing.totalToApprove(id) > order.approved) set(order, { approved: null });
      if (order.approved === null) billing.checkCredit(id);
      // Rule 61a: who let it through did so for a deposit up to that one.
      set(order, { confirmedTotal: billing.totalOf(id) });
      set(order, { askedDeposit: billing.depositOf(id) });
      if (order.withoutDeposit !== null && (order.askedDeposit ?? 0n) > order.withoutDeposit.deposit) set(order, { withoutDeposit: null });
    }
    for (const line of order.lines) cutToOpen(order, line);
    if (order.kind === 'sales' && order.reserve === 'when confirmed') for (const line of order.lines) if (isNear(line)) reserveFree(order, line);
    if (order.kind === 'purchase') stock.costs.mayConfirm(id);
    const approved = stock.approval.confirming(id, before);
    if (order.kind === 'purchase') stock.costs.confirmed(id);
    billing.confirmed(id);
    return approved;
  };

  const reopen = (id: string, by: PermissionSet[]) => {
    const order = orderOf(id);
    allow(by, WRITES[order.kind].order);
    if (order.status !== 'confirmed' && order.status !== 'closed') refuse(30, `${id} is ${order.status}`);
    // Rule 325: what a closed order takes stays as it is now until the next Confirm.
    for (const line of order.lines) set(line, { taken: takes(order, line) });
    // Rule 46.
    if (order.status === 'closed') for (const line of order.lines) set(line, { confirmedFor: null });
    set(order, { status: 'draft' });
  };

  /** Rule 32. */
  const end = (id: string, status: 'closed' | 'cancelled', by: PermissionSet[]) => {
    const order = orderOf(id);
    allow(by, WRITES[order.kind].order);
    if (status === 'closed' ? !isLive(order) : order.status !== 'draft' && order.status !== 'confirmed') refuse(32, `${id} is ${order.status}`);
    stock.approval.checkFree(id);
    if (status === 'cancelled' && order.lines.some(({ line }) => moved({ order: id, line }).delivered > 0n)) refuse(32, `${id} has something delivered`);
    const report = [...documents.values()].find((one) => one.status === 'posted' && one.posted.some(({ order: of, work }) => of === id && work));
    if (status === 'cancelled' && report) refuse(278, `${report.id} has reported work for ${id}`);
    if (status === 'cancelled' && order.kind === 'purchase' && order.lines.some(({ line }) => billing.billed({ order: id, line }) > 0n)) refuse(32, `${id} has something billed`);
    set(order, { status });
    for (const line of order.lines) set(line, { reserved: 0n, ...(status === 'cancelled' ? { taken: 0n } : {}) });
  };

  /** Rule 30: an empty day empties the date. */
  const changeDates = (id: string, lines: number[], day: Day | null, by: PermissionSet[]) => {
    const order = orderOf(id);
    allow(by, WRITES[order.kind].order);
    if (order.status !== 'confirmed') refuse(30, `${id} is ${order.status}`);
    checkDue(order, day);
    for (const line of lines) set(lineOf({ order: id, line }), { due: day });
  };

  const copyOrder = (id: string, as: string, by: PermissionSet[]) => {
    const { kind, partner, currency, address, reserve, deposit, terms, isBeforeTax, lines: all } = orderOf(id);
    notTaken(as);
    // Rule 272.
    const lines = all.filter(({ operation }) => operation === null);
    const leftOut = all.length - lines.length;
    if (leftOut > 0 && lines.length === 0) refuse(272, `${id} has nothing but work done outside: that is ordered with *Order Outside Work*`);
    const copied = lines.filter((line) => parseDecimal(line.quantity)! > 0n);
    saveOrder({
      id: as, kind, partner, currency, address, reserve, deposit: deposit ?? undefined, terms: isBeforeTax ? undefined : terms,
      lines: copied.map(({ item, quantity, unit, warehouse, price, discount, taxRate }) => ({
        taxRate: (taxRate === null ? isBeforeTax : !billing.isTaxRateActive(taxRate)) ? undefined : taxRate, item, quantity, unit, warehouse: warehouse ?? undefined, price: price === null ? null : formatDecimal(price), discount: formatDecimal(discount),
      })),
    }, by, { copyOf: copied });
    return leftOut > 0 ? { leftOutLines: leftOut } : {};
  };

  // ---- Reserving ----

  const reserve = (id: string, by: PermissionSet[]) => {
    allow(by, 'reserve and release');
    const order = orderOf(id);
    if (order.kind !== 'sales') throw new Error(`${id} is not a sales order`);
    if (order.status !== 'confirmed') refuse(41, `${id} is ${order.status}`);
    set(order, { reserve: 'when confirmed' });
    for (const line of order.lines) reserveFree(order, line);
  };
  const release = (id: string, lines: number[] | undefined, by: PermissionSet[]) => {
    allow(by, 'reserve and release');
    const order = orderOf(id);
    if (order.kind !== 'sales') throw new Error(`${id} is not a sales order`);
    if (!isLive(order)) refuse(41, `${id} is ${order.firstConfirmedAt === null ? 'not confirmed' : order.status}`);
    stock.approval.checkFree(id);
    set(order, { reserve: 'by hand' });
    for (const line of lines?.map((number) => lineOf({ order: id, line: number })) ?? order.lines) set(line, { reserved: 0n });
  };

  type InOrder = { order: StoredOrder; line: StoredLine };
  const waitingOf = ({ order, line }: InOrder): Waiting => (
    { order: order.id, isSales: true, number: order.number, line: line.line, day: line.due, since: order.firstConfirmedAt!, reserveFree: () => reserveFree(order, line) }
  );
  /** The one queue of rules 43 and 125: promised or started first, confirmed or released first, sales orders before materials, order number, line number. */
  const byTurn = (a: Waiting, b: Waiting) =>
    compare(a.day ?? '9999-12-31', b.day ?? '9999-12-31') || a.since - b.since || Number(b.isSales) - Number(a.isSales) || a.number - b.number || a.line - b.line;
  /** Rule 85: the customer is on hold and nobody has approved the order. */
  const isHeldUp = ({ partner, approved }: StoredOrder) => approved === null && billing.onHold(partner);
  /** Rule 43: one run of the job. */
  const shareOut = () => {
    const waiting = allLines('sales').filter(({ order, line }) =>
      order.status === 'confirmed' && order.reserve === 'when confirmed' && !isHeldUp(order) && isNear(line) && openOf(order, line) > line.reserved);
    for (const one of [...waiting.map(waitingOf), ...stock.making.waiting()].sort(byTurn)) one.reserveFree();
  };
  const holders = (item: string, warehouse: string) => [...new Set([
    ...allLines('sales').filter(({ line }) => line.item === item && line.warehouse === warehouse && line.reserved > 0n).map(waitingOf), ...stock.making.holding(item, warehouse),
  ].sort(byTurn).map(({ order }) => order))];

  /** The sales order line or material that something is for. */
  const reserverOf = (ref: ForRef): Reserver => {
    if (ref.isMaterial) return stock.making.material(ref);
    const [order, line] = [orderOf(ref.order), lineOf(ref)];
    if (order.kind !== 'sales') throw new Error(`${ref.order} is not a sales order`);
    return {
      item: line.item, warehouse: line.warehouse, isInForce: order.status === 'confirmed', reserved: line.reserved, wants: openOf(order, line) - line.reserved,
      setReserved: (reserved) => set(line, { reserved }),
    };
  };
  /** Rule 42. The own releases have been made already; those for goods that came for somebody are made here, as far as they are needed. */
  const protect = (changes: Moved[], { own, cameFor }: Releases = { own: new Map(), cameFor: [] }) => {
    const taken = new Map<string, bigint>();
    for (const { item, warehouse, batch, quantity } of changes) {
      if (!stock.isGood(item, batch)) continue;
      const key = keyOf(item, warehouse);
      taken.set(key, (taken.get(key) ?? 0n) - quantity);
    }
    for (const [key, out] of taken) {
      const [item, warehouse] = JSON.parse(key) as [string, string];
      // Either the posting takes no more than it releases, or usable still covers what is reserved.
      let needed = smaller(out - (own.get(key) ?? 0n), reservedIn(item, warehouse) - (usable(item, warehouse) - out));
      for (const { ref, item: came, quantity } of cameFor) {
        const one = reserverOf(ref);
        if (needed <= 0n || came !== item || one.item !== item || one.warehouse !== warehouse) continue;
        const given = smaller(needed, smaller(quantity, one.reserved));
        one.setReserved(one.reserved - given);
        needed -= given;
      }
      if (needed > 0n) {
        const reservedFor = holders(item, warehouse);
        refuse(42, `${item} in ${warehouse} is reserved for ${reservedFor.join(', ')}`, { reservedFor });
      }
    }
  };
  /** The lines of a receipt that goes back whose goods were bought for somebody. */
  const boughtFor = (lines: PostedDocumentLine[], kept: Kept[]): Releases['cameFor'] => lines.flatMap((one) => {
    const ref = lineOf(refOf(one)).for;
    // What waited or was held is not taken out of usable stock.
    const quantity = kept.reduce((sum, { line, quantity }) => (line === one.line ? sum + quantity : sum), one.base);
    return ref && stock.isGood(one.item, one.batch ?? null) ? [{ ref, item: one.item, quantity }] : [];
  });
  /** Rules 45 and 126. */
  const reserveFor: typeof stock.orders.reserveFor = (ref, { item, warehouse, batch, quantity }) => {
    const one = reserverOf(ref);
    if (!stock.isGood(item, batch) || !one.isInForce || one.item !== item || one.warehouse === null || one.warehouse !== warehouse) return;
    const more = smaller(quantity, one.wants);
    if (more > 0n) one.setReserved(one.reserved + more);
  };
  const reserveReceived = (warehouse: string | undefined, lines: PostedDocumentLine[]) => {
    for (const { order, orderLine, item, batch, base } of lines) {
      const ref = lineOf({ order, line: orderLine }).for;
      if (ref) reserveFor(ref, { item, warehouse, batch: batch ?? null, quantity: base });
    }
  };

  // ---- Receipts, deliveries and returns ----

  const save = (document: Omit<StoredDocument, 'status' | 'lines' | 'lastLine' | 'posted' | 'address'>, lines: Omit<StoredDocumentLine, 'line'>[], by: PermissionSet[], forHold = false) => {
    allow(by, WRITES[document.side].document);
    const before = documents.get(document.id);
    if (!before) notTaken(document.id);
    else if (before.status !== 'draft') refuse(8, `${document.id} is already ${before.status}`);
    stock.checkUnits(lines, before?.lines);
    const first = lines[0] && orderOf(lines[0].order);
    const numbered = stock.numbered<Omit<StoredDocumentLine, 'line'> & { line?: number }>(lines, before);
    const head = { now: [document.of, document.warehouse], was: [before?.of, before?.warehouse] };
    const kept = forHold ? numbered.lines : stock.keepHolds(numbered.lines, before?.lines, head, (line, old) => line.returns === old.returns);
    put(documents, document.id, {
      ...document, ...numbered, lines: stock.placeLines(kept, before?.lines, { field: 'shelf', warehouse: document.warehouse, was: before?.warehouse, comesIn: !takesOut(document) }),
      address: before?.address ?? first?.address ?? '', status: 'draft', posted: [],
    });
  };
  const saveDocument = ({ id, kind, partner, warehouse, date, lines }: TradeDocument, by: PermissionSet[]) => {
    const side = kind === 'delivery' ? 'sales' : 'purchase';
    partnerOf(side, partner);
    save({ id, side, kind, partner, warehouse, date: date ?? dayOf(now()) }, lines.map((line) => {
      if (orderOf(line.order).kind !== side) throw new Error(`${line.order} is no order for a ${kind}`);
      return { ...line, item: lineOf(refOf(line)).item };
    }), by);
  };
  /** `hold`: a decision makes it, for goods of that hold (rule 213). */
  const saveReturn = ({ id, of, warehouse, date, lines }: Return, by: PermissionSet[], hold?: string) => {
    const { side, partner, warehouse: from, lines: sent } = documentOf(of);
    const before = documents.get(id)?.lines.slice();
    save({ id, side, kind: 'return', of, partner, warehouse: warehouse ?? from, date: date ?? dayOf(now()) }, lines.map((line) => {
      const { order, orderLine, item, batch } = known(sent.find((one) => one.line === line.returns), `line ${line.returns} of ${of}`);
      // Each line of the draft is changed once: the same number again is another line.
      const at = before?.findIndex((one) => one.line === line.line) ?? -1;
      const [old] = at < 0 ? [] : before!.splice(at, 1);
      return { batch, ...line, order, orderLine, item, ...(hold === undefined ? {} : { hold }), ...(before && (!old || old.byHand) ? { returns: undefined, byHand: true as const } : {}) };
    }), by, hold !== undefined);
  };

  /** *Return* on a receipt or delivery: a draft of what its lines have left, less what of it waits or is held (rule 213). */
  const proposeReturn = (of: string, as: string, by: PermissionSet[]) => {
    const original = documentOf(of);
    allow(by, WRITES[original.side].document);
    if (original.kind === 'return' || original.status !== 'posted') refuse(38, `${of} is no posted receipt or delivery`);
    const lines = original.posted.filter(({ item }) => !isService(item)).flatMap(({ line }) => {
      const quantity = leftToReturn(original, line).left - keptOf(of, line).quantity;
      return quantity > 0n ? [{ returns: line, quantity: formatDecimal(quantity) }] : [];
    });
    if (lines.length === 0) return { made: [] };
    saveReturn({ id: as, of, lines }, by);
    return { made: [as] };
  };

  /** Whether posting it takes stock out. */
  const takesOut = ({ side, kind }: Pick<StoredDocument, 'side' | 'kind'>) => (side === 'sales') !== (kind === 'return');

  /** Stage 3 looks at what was brought back by the end of a day, also by returns that were reversed on a later one. */
  const returnsOf = (id: string) => [...documents.values()].filter(({ of, status }) => of === id && status !== 'draft');
  const returnDays = (id: string, from: Day) => [from, ...returnsOf(id).map(({ date }) => date).filter((date) => date > from).sort()];
  const total = (lines: PostedDocumentLine[], returns: number) => lines.reduce((sum, one) => (one.returns === returns ? sum + one.base : sum), 0n);
  const returnedBy = (id: string, returns: number, day: Day) => returnsOf(id).filter(({ date }) => date <= day)
    .reduce((sum, { status, posted }) => sum + (status === 'reversal' ? -total(posted, returns) : total(posted, returns)), 0n);

  /** Rule 38: what a line of a receipt or delivery has left to bring back, and the returns that brought the rest. */
  const leftToReturn = ({ id, posted }: StoredDocument, returns: number) => {
    const sent = known(posted.find((one) => one.line === returns), `line ${returns} of ${id}`);
    const back = returnsOf(id).filter((one) => one.status === 'posted' && one.posted.some((line) => line.returns === returns));
    return { left: back.reduce((left, one) => left - total(one.posted, returns), sent.base), broughtBack: back.map((one) => one.id) };
  };
  /** Rule 213: what of the goods of a receipt line waits or is held, and goes back only from there. */
  const keptOf = (receipt: string, line: number) => {
    const open = stock.quality.openFor(receipt, line);
    const kept = stock.quality.keepers().filter(({ document }) => open.includes(document));
    return { kept, quantity: kept.reduce((sum, one) => sum + one.quantity, 0n) };
  };
  /** Rule 213: whether scrapped pieces of a line of a receipt are paid. Its order is confirmed or closed, or none are scrapped or taken back now. */
  const paysScrapOn = (receipt: string, line: number) => {
    const { order, orderLine } = known(documentOf(receipt).posted.find((one) => one.line === line), `line ${line} of ${receipt}`);
    const { status } = orderOf(order);
    if (status !== 'confirmed' && status !== 'closed') refuse(213, `${order} is ${status}`);
    return lineOf({ order, line: orderLine }).paysScrap;
  };
  /** Rule 213: more is left of a hold than of its receipt line, of which everything went back already. */
  const refuseNothingLeft = (hold: string, receipt: string, line: number, broughtBack: string[]) => refuse(213,
    `Nothing is left to return of line ${line} of ${receipt}, by ${broughtBack.join(', ')}. For ${hold}: reverse the return and enter what really went, *Use as Is* with a note, or *Scrap*`, { broughtBack });

  /** Rules 38 and 213. */
  const checkReturn = (document: StoredDocument, lines: PostedDocumentLine[]) => {
    const original = documentOf(document.of!);
    if (original.kind === 'return') refuse(38, `${original.id} is itself a return`);
    if (original.status !== 'posted') refuse(38, `${original.id} is ${original.status}`);
    if (document.date < original.date) refuse(38, `${document.date} is before ${original.id}, dated ${original.date}`);
    const added = lines.find(({ byHand }) => byHand);
    if (added) refuse(document.side === 'purchase' ? 214 : 38, `Line ${added.line} is not from ${original.id}: a return only has lines of the document it returns. The rest goes back on a return of its own`);
    const back = [...documents.values()].filter(({ of, status }) => of === original.id && status === 'posted').flatMap(({ posted }) => posted);
    for (const line of lines) {
      const sent = known(original.posted.find((one) => one.line === line.returns), `line ${line.returns} of ${original.id}`);
      if (isService(line.item)) refuse(38, `${line.item} is a service`);
      if ((line.batch ?? null) !== (sent.batch ?? null)) refuse(38, `${line.batch} is not the batch that was moved`);
      const brought = [...back, ...lines].reduce((sum, one) => (one.returns === line.returns ? sum + one.base : sum), 0n);
      const { left, broughtBack } = leftToReturn(original, line.returns!);
      if (line.hold !== undefined && left === 0n) refuseNothingLeft(line.hold, original.id, line.returns!, broughtBack);
      if (brought > sent.base) refuse(38, `More ${line.item} than ${original.id} moved`);
      const day = !stock.costs.installed ? undefined : returnDays(original.id, document.date).find((one) =>
        returnedBy(original.id, line.returns!, one) + brought - total(back, line.returns!) > sent.base);
      if (day !== undefined) refuse(38, `More ${line.item} than ${original.id} moved, on ${day}`, { day });
      const { status } = orderOf(line.order);
      if (status !== 'confirmed' && (status !== 'closed' || line.replacement)) refuse(38, `${line.order} is ${status}`);
      if (line.hold !== undefined) continue;
      const { kept, quantity } = keptOf(original.id, line.returns!);
      const most = left - quantity;
      if (kept.length > 0 && total(lines.filter(({ hold }) => hold === undefined), line.returns!) > most) {
        refuse(204, `Only ${formatDecimal(notBelowZero(most))} ${line.item} of line ${line.returns} of ${original.id} neither wait nor are held (${kept.map(({ document }) => document).join(', ')})`, { ...stock.keptBy(kept), fromItsHold: true });
      }
    }
  };

  /** Rule 44: what the document uses up and what is no longer open. Gives back how much that released, by item and warehouse. */
  const settle = ({ side, kind, warehouse }: StoredDocument, lines: PostedDocumentLine[], usesUp: boolean) => {
    const own = new Map<string, bigint>();
    if (side !== 'sales') return own;
    for (const one of lines) {
      const line = lineOf(refOf(one));
      if (line.warehouse === null) continue;
      const before = line.reserved;
      if (usesUp && kind === 'delivery' && line.warehouse === warehouse) set(line, { reserved: line.reserved - smaller(line.reserved, one.base) });
      cutToOpen(orderOf(one.order), line);
      const key = keyOf(line.item, line.warehouse);
      own.set(key, (own.get(key) ?? 0n) + before - line.reserved);
    }
    return own;
  };

  const post = (id: string, by: PermissionSet[]) => {
    const document = documentOf(id);
    const { side, kind, partner, warehouse, date, lines } = document;
    const servicesOnly = lines.length > 0 && lines.every((line) => isService(line.item) && workOf(line) === null);
    allow(by, side === 'purchase' ? 'post a receipt' : servicesOnly && kind === 'delivery' ? 'post a delivery of services only' : 'post a delivery');
    if (document.status !== 'draft') refuse(8, `${id} is already ${document.status}`);
    stock.checking.checkHeld(id, lines);
    stock.checkLineCount(lines);
    stock.checkDate(date);
    if (!servicesOnly && warehouse === undefined) refuse('document', 'Goods need a warehouse');
    if (warehouse !== undefined) stock.checkWarehouse(warehouse);

    const out = takesOut(document);
    const type = out ? 'issue' : 'receipt';
    const reason = kind === 'return' ? (out ? 'returned to supplier' : 'returned by customer') : (out ? 'sale' : 'purchase');
    const posted = lines.map((line): PostedDocumentLine => {
      const order = orderOf(line.order);
      if (order.partner !== partner) refuse(34, `${line.order} is of ${order.partner}`);
      if (lineOf(refOf(line)).item !== line.item) refuse(34, `Line ${line.orderLine} of ${line.order} is of another item now`);
      const work = kind === 'return' ? null : piecesOf(line);
      const takesOnlyOwed = work !== null && work.good + work.scrapped === 0n && order.status === 'closed';
      if (kind !== 'return' && order.status !== 'confirmed' && !takesOnlyOwed) refuse(34, `${line.order} is ${order.status}`);
      const shelf = stock.shelfOf(line, 'shelf', warehouse, !out);
      if (work) return { ...line, base: deliveredBy(line, work), work };
      if (kind === 'delivery' && isHeldUp(order)) refuse(85, `${partner} is on hold and ${line.order} is not approved`);
      if (kind === 'delivery') billing.checkDeposit(line.order);
      stock.checkBatchOn(line, { type, reason, date }, by);
      return { ...line, shelf, ...convert(line) };
    });
    if (kind === 'return') checkReturn(document, posted);

    set(document, { status: 'posted', posted });
    if (kind !== 'return') checkFits(lines, 35);
    const own = settle(document, posted, true);
    const changes = posted.filter(({ item }) => !isService(item)).map(({ line, item, batch, shelf, base }): Change => (
      { date, item, warehouse: warehouse!, batch: batch ?? null, ...onShelf(shelf), quantity: out ? -base : base, reason, line, reverses: null }
    ));
    const goods = posted.filter(({ item }) => !isService(item)).map(({ line, item, batch = null, shelf, base, hold }) => ({ line, item, batch, shelf, base, hold }));
    const step = stock.quality.posting({ document: id, reason, warehouse: warehouse ?? '', partner, lines: goods });
    const releases = { own, cameFor: side === 'purchase' && out ? boughtFor(posted, step.kept) : [] };
    const rows = stock.ledger.length;
    onRefusal(() => void (stock.ledger.length = rows));
    const postedAt = stock.write(id, changes, (moved) => protect(moved, releases), step.kept);
    // What is inspected is reserved when it is accepted (rule 207).
    if (kind === 'receipt') reserveReceived(warehouse, posted.filter(({ line }) => !step.inspected.includes(line)));
    const inspections = step.done();
    // Rule 276: the goods of the receipt first, then its reports.
    const reports = inTurn(posted).map(({ line, reason, batch, anyway, work, operation }) =>
      stock.outside.report({ id: `${id}/${line}`, order: operation.order, operation: operation.line, date, received: { warehouse: warehouse!, supplier: partner, receipt: id, line }, ...work, reason, batch, anyway }));
    return stock.told(
      [...stock.markLate(changes, postedAt, date), ...reports.flatMap(({ again }) => again ?? [])],
      [...inspections, ...reports.flatMap((report) => report.inspections ?? [])],
    );
  };

  /** What a line of a document is for, if it is work done outside. */
  const workOf = (line: Pick<DocumentLine, 'order' | 'orderLine'>) => lineOf(refOf(line)).operation;
  /** The good and scrapped pieces of a receipt line for work done outside, or `null`. */
  const piecesOf = (line: StoredDocumentLine) => {
    if (workOf(line) === null) return null;
    if (line.unit !== undefined && line.unit !== itemOf(line.item).unit) refuse(272, `Work done outside is received in ${itemOf(line.item).unit}`);
    const [good, scrapped] = [line.quantity, line.scrapped ?? 0].map((value) => {
      const pieces = limitDecimals(value, 1, 'The pieces');
      return pieces < 0n || pieces % stepOf(itemOf(line.item)) !== 0n ? refuse(1, `Not a number of pieces: ${value}`) : pieces;
    });
    return { good, scrapped };
  };
  /** Rule 276: what they add to *delivered*. */
  const deliveredBy = (line: StoredDocumentLine, { good, scrapped }: { good: bigint; scrapped: bigint }) => good + (lineOf(refOf(line)).paysScrap ? scrapped : 0n);
  /** The lines for work done outside, work order by work order as their first lines come on the receipt, each by number of the operation. */
  const inTurn = (lines: PostedDocumentLine[]) => lines.flatMap((line) => {
    const operation = line.work && workOf(line);
    return operation ? [{ ...line, work: line.work!, operation, number: stock.outside.operation(operation.order, operation).number, first: lines.findIndex((one) => workOf(one)?.order === operation.order) }] : [];
  }).sort((a, b) => a.first - b.first || a.number - b.number || a.line - b.line);

  /** Rule 40. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]) => {
    allow(by, 'reverse a receipt or delivery');
    const original = documentOf(id);
    notTaken(as);
    if (original.status === 'draft') refuse(18, `${id} is not posted`);
    if (original.status === 'reversed') refuse(8, `${id} is already reversed`);
    if (original.status === 'reversal') refuse(18, `${id} is itself a reversal`);
    const returned = [...documents.values()].find(({ of, status }) => of === id && status === 'posted');
    if (returned) refuse(40, `${returned.id} brings back some of ${id}`);
    if (stock.costs.installed) {
      const day = returnDays(id, date).find((one) => original.posted.some(({ line }) => returnedBy(id, line, one) > 0n));
      if (day !== undefined) refuse(40, `Some of ${id} was still brought back on ${day}`, { day });
    }
    for (const { order } of original.posted) {
      const { status } = orderOf(order);
      if (status !== 'confirmed' && status !== 'closed') refuse(40, `${order} is ${status}`);
    }
    const changes = stock.mirror(id, original.date, date);

    if (original.kind === 'delivery') {
      for (const { order, orderLine } of original.posted) {
        const base = original.posted.reduce((sum, one) => (one.order === order && one.orderLine === orderLine ? sum + one.base : sum), 0n);
        const day = billing.moreToCredit(order, orderLine, base, date);
        if (day !== undefined) refuse(40, `${id} is billed: more would be to credit on ${day}`, { day });
      }
    }
    set(original, { status: 'reversed' });
    if (original.kind === 'return') {
      // Rule 325: up to what has come back for good by then.
      for (const one of original.posted) {
        const [order, line] = [orderOf(one.order), lineOf(refOf(one))];
        const most = takesWhenConfirmed(order, line);
        if (order.status === 'confirmed' && line.confirmedFrom !== null && most > line.taken) set(line, { taken: most });
      }
    }
    // Only a wanted replacement lowers *to be replaced*.
    if (original.kind === 'return') checkFits(original.posted.filter((line) => line.replacement), 35);
    const own = settle(original, original.posted, false);
    const step = stock.quality.reversing(id);
    const releases = { own, cameFor: original.kind === 'receipt' ? boughtFor(original.posted, step.kept) : [] };
    const rows = stock.ledger.length;
    onRefusal(() => void (stock.ledger.length = rows));
    // Rule 277: the last operation first, so that no other one is without the pieces it was given.
    const again = original.kind === 'return' ? [] : inTurn(original.posted).reverse().flatMap(({ line }) => stock.outside.takeBack(`${id}/${line}`, date, `${as}/${line}`));
    const postedAt = stock.write(as, changes, (moved) => protect(moved, releases), step.kept);
    step.done();
    const lines = original.posted.map(({ base, work, hold: _, perUnit: _held, ...line }) => ({ ...line, shelf: changes.find((one) => one.line === line.line)?.shelf, unit: undefined, quantity: formatDecimal(work?.good ?? base) }));
    documents.set(as, { ...original, id: as, date, status: 'reversal', reverses: id, lines });
    if (original.side === 'purchase' && original.kind === 'return') reserveReceived(original.warehouse, original.posted.filter(({ hold }) => hold === undefined));
    return stock.told([...stock.markTakenBack(changes, postedAt), ...again], []);
  };

  const fillBatches = (id: string, by: PermissionSet[]) => {
    const document = documentOf(id);
    allow(by, WRITES[document.side].document);
    if (document.status !== 'draft') refuse(8, `${id} is already ${document.status}`);
    // Rule 385: a return to a supplier has the button where there are shelves.
    const goesBack = takesOut(document) && document.warehouse !== undefined && stock.shelves.has(document.warehouse);
    if (document.kind !== 'delivery' && !goesBack) refuse(37, 'Batches are filled in on a delivery');
    if (document.warehouse !== undefined) stock.fillIn(document, document.warehouse);
  };

  const deleteDocument = (id: string, by: PermissionSet[]) => {
    const document = documentOf(id);
    allow(by, WRITES[document.side].document);
    if (document.status !== 'draft') refuse(8, `${id} is already ${document.status}`);
    documents.delete(id);
  };

  stock.shelves.names.push((shelf) => [...documents.values()].some(({ lines }) => lines.some((line) => line.shelf === shelf)));

  // ---- What the app proposes ----

  /** Rule 36: the quantity in the order line's unit where that comes out, else in the base unit. */
  const written = (line: Pick<StoredLine, 'item' | 'unit' | 'quantity' | 'perUnit' | 'ordered'>, quantity: bigint): Pick<DocumentLine, 'quantity' | 'unit'> => {
    const item = itemOf(line.item);
    if (line.unit !== item.unit && item.units.get(line.unit) === line.perUnit) {
      if (quantity === line.ordered) return { quantity: line.quantity, unit: line.unit };
      if ((quantity * ONE) % line.perUnit! === 0n) return { quantity: formatDecimal((quantity * ONE) / line.perUnit!), unit: line.unit };
    }
    return { quantity: formatDecimal(quantity), unit: item.unit };
  };

  /** What a line of a draft holds of its order line. */
  const heldOn = (line: StoredDocumentLine) => (workOf(line) === null ? baseOf(line) ?? 0n : deliveredBy(line, piecesOf(line)!));
  /** Rule 36: Deliver or Receive, on an order or on ticked lines. The drafts are named `as-1`, `as-2` and so on. */
  const propose = (kind: TradeDocument['kind'], what: string | LineRef[], as: string, by: PermissionSet[]) => {
    const side = kind === 'delivery' ? 'sales' : 'purchase';
    allow(by, WRITES[side].document);
    const refs = typeof what === 'string' ? orderOf(what).lines.map(({ line }) => ({ order: what, line })) : what;
    const ticked = refs.map((ref) => ({ order: orderOf(ref.order), line: lineOf(ref) }))
      .sort((a, b) => a.order.number - b.order.number || a.line.line - b.line.line);
    for (const { order } of ticked) if (order.kind !== side) throw new Error(`${order.id} is no order for a ${kind}`);
    const picked = ticked.filter(({ order }) => order.status === 'confirmed');
    const passedOver = ticked.filter(({ order }) => order.status !== 'confirmed').map(({ order, line }) => ({ order: order.id, line: line.line }));

    /** The drafts to name in the answer. */
    const drafts = new Set<string>();
    /** What the drafts of this kind hold, as posting would take it now. */
    const held = [...documents.values()].filter((document) => document.status === 'draft' && document.kind === kind)
      .flatMap(({ id, warehouse, lines }) => lines.map((one) => ({ id, warehouse, line: lineOf(refOf(one)), base: heldOn(one) })));
    const heldFor = ({ line }: InOrder) => {
      const own = held.filter((one) => one.line === line);
      for (const { id } of own) drafts.add(id);
      return own.reduce((sum, { base }) => sum + base, 0n);
    };

    interface Draft { partner: string; address: string; warehouse: string | null; lines: { from: InOrder; quantity: bigint }[] }
    const made = new Map<string, Draft>();
    const put = (from: InOrder, warehouse: string | null, quantity: bigint) => {
      const { partner, address } = from.order;
      const key = keyOf(partner, side === 'sales' ? address : null, warehouse);
      const draft = made.get(key) ?? { partner, address, warehouse, lines: [] };
      draft.lines.push({ from, quantity });
      made.set(key, draft);
    };

    /** Rule 218: the inspections and holds that keep goods of which a line gets less than is open. */
    const keepers = new Set<string>();
    const blocked = new Map<string, { item: string; batch: string }>();
    /** What this press gives to the lines, each from its own warehouse. */
    const given = new Map<StoredLine, bigint>();
    /** What draft deliveries from a warehouse, and those of this press, hold for the other lines beyond what these have reserved there. */
    const heldByOthers = (line: StoredLine, warehouse: string) => {
      const from = held.filter((one) => one.warehouse === warehouse && one.line.item === line.item && one.line !== line);
      const others = new Set([...from.map((one) => one.line), ...[...given.keys()].filter((one) => one.item === line.item && one.warehouse === warehouse)]);
      let sum = 0n;
      const ids: string[] = [];
      for (const other of others) {
        const mine = from.filter((one) => one.line === other);
        const all = mine.reduce((total, { base }) => total + base, other.warehouse === warehouse ? (given.get(other) ?? 0n) - other.reserved : 0n);
        if (all <= 0n) continue;
        sum += all;
        ids.push(...mine.map(({ id }) => id));
      }
      return { sum, ids };
    };
    for (const from of picked) {
      const { order, line } = from;
      if (line.warehouse === null) continue;
      const own = heldFor(from);
      let quantity = openOf(order, line) - own;
      if (kind === 'delivery') {
        const there = notBelowZero(free(line.item, line.warehouse));
        const others = heldByOthers(line, line.warehouse);
        const wanted = smaller(quantity, line.reserved + there - own);
        quantity = smaller(quantity, line.reserved + notBelowZero(there - others.sum) - own);
        if (quantity < wanted) for (const id of others.ids) drafts.add(id);
        // Rule 218: no more than is usable less what drafts for this order hold there, also when more is reserved. Where nothing waits, is held or is blocked, all stays as it was.
        const alsoGiven = [...given].reduce((sum, [other, base]) => (other.item === line.item && other.warehouse === line.warehouse ? sum + base : sum), 0n);
        const heldForOrder = held.reduce((sum, one) => (order.lines.includes(one.line) && one.line.item === line.item && one.warehouse === line.warehouse ? sum + one.base : sum), 0n);
        if (stock.isKeptBack(line.item, line.warehouse)) quantity = smaller(quantity, usable(line.item, line.warehouse) - heldForOrder - alsoGiven);
        if (quantity < openOf(order, line) - own) {
          for (const one of stock.quality.keepers()) if (one.item === line.item && one.warehouse === line.warehouse) keepers.add(one.document);
          for (const batch of stock.blockedIn(line.item, line.warehouse)) blocked.set(keyOf(line.item, batch), { item: line.item, batch });
        }
      }
      if (quantity <= 0n) continue;
      put(from, line.warehouse, quantity);
      given.set(line, quantity);
    }
    for (const from of picked) {
      const { order, line } = from;
      if (line.warehouse !== null) continue;
      const quantity = openOf(order, line) - heldFor(from);
      if (quantity <= 0n) continue;
      const beside = [...made.values()]
        .filter((draft) => draft.warehouse !== null && draft.lines.some((one) => one.from.order === order))
        .map((draft) => draft.warehouse!).sort(compare)[0];
      if (beside !== undefined) put(from, beside, quantity);
      else if (!order.lines.some((one) => one.warehouse !== null && openOf(order, one) > 0n)) put(from, null, quantity);
    }

    const ids = [...made.values()].map(({ partner, warehouse, lines }, index) => {
      const id = `${as}-${index + 1}`;
      const sorted = lines.sort((a, b) => a.from.order.number - b.from.order.number || a.from.line.line - b.from.line.line);
      saveDocument({
        id, kind, partner, warehouse: warehouse ?? undefined,
        lines: sorted.map(({ from: { order, line }, quantity }) => ({ order: order.id, orderLine: line.line, ...written(line, quantity) })),
      }, by);
      return id;
    });
    return {
      made: ids, ...(drafts.size > 0 ? { drafts: [...drafts] } : {}), ...(passedOver.length > 0 ? { passedOver } : {}),
      ...(keepers.size > 0 ? { keptBy: [...keepers] } : {}), ...(blocked.size > 0 ? { blocked: [...blocked.values()] } : {}),
    };
  };

  /**
   * Rules 47, 49 and 128: what is still to order, to request or to make for a reorder level, and the drafts that ask for some of it: draft
   * requests, work orders never released, and lines of draft orders that were never confirmed and name no request line, because what is requested is in *projected* already. A line added to an
   * order that was reopened is one of these.
   */
  const lowQuantity = ({ item, warehouse }: { item: string; warehouse: string }) => {
    const level = known(stock.levels.get(keyOf(item, warehouse)), `the reorder level of ${item} in ${warehouse}`);
    const drafts = [
      ...allLines('purchase')
        .filter(({ order, line }) => order.status === 'draft' && !line.confirmed && line.request === null)
        .filter(({ line }) => line.item === item && line.warehouse === warehouse)
        .map(({ order, line }) => ({ id: order.id, ...stock.asks(line) })),
      ...requests.asking(item, warehouse),
      ...stock.making.asking(item, warehouse),
    ].filter(({ exact }) => exact > 0n);
    const suggested = stock.lookAt(level)?.suggested ?? null;
    // A level that is not low asks for nothing, so there is nothing that a draft asks for already.
    if (suggested === null) return { quantity: 0n, asking: [] };
    // What remains is rounded up, not the suggestion before: a draft may ask for a part of a piece.
    return { quantity: stock.leftAfter(item, suggested, drafts), asking: drafts.map(({ id }) => id) };
  };
  /** Rule 47: whoever chooses an inactive supplier for all lines hears it before anything is made. */
  const checkChosen = (chosen: string | undefined) => {
    if (chosen !== undefined && partnerOf('purchase', chosen).active === false) refuse(29, `${chosen} is inactive`);
  };
  /** Rule 47: the chosen supplier, or else the item's preferred one, if it is active. */
  const supplierFor = (item: string, chosen: string | undefined) => {
    const supplier = chosen ?? itemOf(item).supplier;
    return supplier === undefined || partnerOf('purchase', supplier).active === false ? undefined : supplier;
  };
  /** Rule 329: what the answer says of the drafts that ask for more than is left of a blanket order. */
  const saysBeyondLeft = (ids: string[]): { beyondLeft?: BeyondLeft[] } => {
    const beyond = ids.flatMap((id) => blankets.beyondLeft(orderOf(id)));
    return beyond.length > 0 ? { beyondLeft: beyond } : {};
  };
  /** Rule 47: a draft for each supplier, and a further one after 500 lines. They are named `as-1`, `as-2` and so on. */
  const saveDrafts = (wanted: { supplier: string; line: OrderLine }[], as: string, by: PermissionSet[]) => {
    const bySupplier = new Map<string, OrderLine[]>();
    for (const { supplier, line } of wanted) bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), line]);
    const parts = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / MAX_LINES) }, (_, i) => list.slice(i * MAX_LINES, (i + 1) * MAX_LINES));
    return [...bySupplier].flatMap(([partner, lines]) => parts(lines).map((some) => ({ partner, lines: some })))
      .map(({ partner, lines }, index) => saveOrder({ id: `${as}-${index + 1}`, kind: 'purchase', partner, lines }, by).id);
  };
  /** The drafts that an answer names, where there are any. */
  const named = (names: Record<'drafts' | 'partly', Set<string>>): { drafts?: string[]; partly?: string[] } =>
    Object.fromEntries(Object.entries(names).filter(([, some]) => some.size > 0).map(([name, some]) => [name, [...some]]));
  /** Rule 47: Order on ticked reorder levels. */
  const orderLow = (ticked: { item: string; warehouse: string }[], as: string, chosen: string | undefined, by: PermissionSet[]) => {
    allow(by, 'write a purchase order');
    checkChosen(chosen);
    const left: Left[] = [];
    const drafts = new Set<string>();
    const partly = new Set<string>();
    const wanted: { supplier: string; line: OrderLine }[] = [];
    for (const { item, warehouse } of ticked) {
      if (stock.planning.isPlanned(item)) {
        left.push({ item, warehouse, why: 'planned by need' });
        continue;
      }
      const { quantity, asking } = lowQuantity({ item, warehouse });
      const supplier = supplierFor(item, chosen);
      if (quantity <= 0n) {
        left.push({ item, warehouse, why: 'nothing left to order' });
        for (const id of asking) drafts.add(id);
        continue;
      }
      for (const id of asking) partly.add(id);
      if (supplier === undefined) left.push({ item, warehouse, why: 'no supplier' });
      else wanted.push({ supplier, line: { item, warehouse, quantity: formatDecimal(quantity) } });
    }
    const made = saveDrafts(wanted, as, by);
    return { made, ...named({ drafts, partly }), ...(left.length > 0 ? { left } : {}), ...saysBeyondLeft(made) };
  };

  // ---- What stage 1's rules ask ----

  Object.assign(stock.orders, {
    protect,
    reserveFor,
    itemFor: (ref: ForRef) => reserverOf(ref).item,
    unlink,
    coming: (item: string, warehouse: string) => allLines().reduce((sum, { order, line }) => {
      if (line.item !== item || line.warehouse !== warehouse) return sum;
      return order.kind === 'purchase' ? sum + openOf(order, line) : sum - openOf(order, line);
    }, requests.coming(item, warehouse)),
    reserved: reservedIn,
    names: (item: string) => allLines().some(({ line }) => line.item === item) || requests.names(item) || blankets.names(item),
    hasOpenLines: (warehouse: string) => allLines().some(({ order, line }) => line.warehouse === warehouse && openOf(order, line) > 0n) || requests.hasOpenLines(warehouse),
  } satisfies typeof stock.orders);

  stock.making.isActive = (supplier: string) => partnerOf('purchase', supplier).active !== false;
  stock.outside.lines = (id: string, operation: number) => allLines('purchase')
    .filter(({ order, line }) => order.status !== 'cancelled' && line.operation?.order === id && line.operation.line === operation)
    .map(({ order, line }) => ({
      order: order.id, number: order.number, line: line.line, due: line.due, open: openOf(order, line), canBeConfirmed: order.status === 'draft',
      waiting: order.status === 'draft' && !line.confirmed ? stock.asks(line) : NOTHING_ASKED,
    }));

  stock.outside.supplier = (code: string) => {
    const { name = code, address = null } = partnerOf('purchase', code);
    return { name, address };
  };

  const beyond = () => {
    const reservers = [...allLines('sales').map(({ line }) => line), ...stock.making.reservers()];
    const goods = new Map(reservers.flatMap(({ item, warehouse, reserved }) => (warehouse !== null && reserved > 0n ? [[keyOf(item, warehouse), { item, warehouse }] as const] : [])));
    return [...goods.values()].filter(({ item, warehouse }) => free(item, warehouse) < 0n)
      .sort((a, b) => compare(a.item, b.item) || compare(a.warehouse, b.warehouse))
      .map(({ item, warehouse }) => ({
        item, warehouse, usable: formatDecimal(usable(item, warehouse)), reserved: formatDecimal(reservedIn(item, warehouse)), orders: holders(item, warehouse),
      }));
  };

  const showLine = (order: StoredOrder, line: StoredLine) => {
    const { delivered, returned, toBeReplaced } = moved({ order: order.id, line: line.line });
    const quantities = { ordered: line.ordered, delivered, returned, toBeReplaced, net: delivered - returned, open: openOf(order, line), reserved: line.reserved };
    return Object.fromEntries(Object.entries(quantities).map(([name, value]) => [name, formatDecimal(value)])) as Record<keyof typeof quantities, string>;
  };

  /** Of work done outside: its pieces as they are by now, and how many of them the line *keeps* (rule 291 of stage 5). */
  const showWork = (id: string, line: PostedDocumentLine, { good, scrapped }: { good: bigint; scrapped: bigint }) => {
    const later = stock.quality.scrappedOf(`${id}/${line.line}`).reduce((sum, { pieces }) => sum + pieces, 0n);
    return { good: formatDecimal(good - later), scrapped: formatDecimal(scrapped + later), keeps: formatDecimal(addedBy({ id }, line)) };
  };

  const calls = {
    // ---- Master data ----

    saveCustomer: (customer: Partner, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write master data');
      billing.checkTaxRate(customer.taxRate);
      customers.set(customer.code, { ...customer });
    }),
    saveSupplier: (supplier: Partner, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write master data');
      const usedBy = supplier.active === false ? stock.making.uses('supplier', supplier.code) : undefined;
      if (usedBy !== undefined) refuse(279, `${usedBy} has work done outside by ${supplier.code}`);
      billing.checkTaxRate(supplier.taxRate);
      suppliers.set(supplier.code, { ...supplier });
    }),
    /** Adds a price. There is one for each item, unit, currency, customer and day. */
    addSalesPrice: (price: SalesPrice, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write a sales price');
      if (limitDecimals(price.price, 27, 'The price') < 0n) refuse(27, `The price is below zero: ${price.price}`);
      const key = keyOf(price.item, price.unit, price.currency, price.customer ?? null, price.from);
      if (salesPrices.has(key)) refuse('document', 'There is such a price already');
      salesPrices.set(key, { ...price });
    }),
    /** Creates or replaces what a supplier asks for an item. */
    saveSupplierItem: (offer: SupplierItem, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write a supplier item');
      if (offer.price !== undefined && limitDecimals(offer.price, 27, 'The price') < 0n) refuse(27, `The price is below zero: ${offer.price}`);
      supplierItems.set(keyOf(offer.item, offer.supplier), { ...offer });
    }),

    // ---- Orders ----

    /** Creates an order as a draft, or replaces it with all its lines: one that is no longer given is deleted. */
    saveOrder: (order: Order, by = ADMINISTRATOR) => act(() => void saveOrder(order, by)),
    /** An import of up to 200 rows, with all lines of the order: the new ones do not count each other when they look for a blanket order (rule 324). One call for each 200 rows of a file. */
    importOrder: (order: Order, by = ADMINISTRATOR) => act(() => void saveOrder(order, by, { isImport: true })),
    deleteOrder: (id: string, by = ADMINISTRATOR) => act(() => deleteOrder(id, by)),
    /** `anyway`: *Confirm anyway* is ticked (rule 46). */
    confirm: (id: string, by = ADMINISTRATOR, { anyway = false } = {}) => act(() => confirm(id, by, anyway)),
    reopen: (id: string, by = ADMINISTRATOR) => act(() => reopen(id, by)),
    closeOrder: (id: string, by = ADMINISTRATOR) => act(() => end(id, 'closed', by)),
    cancel: (id: string, by = ADMINISTRATOR) => act(() => end(id, 'cancelled', by)),
    /** Sets *promised on* or *expected on* of these lines; `null` empties it. */
    changeDates: (id: string, lines: number[], day: Day | null, by = ADMINISTRATOR) => act(() => changeDates(id, lines, day, by)),
    copyOrder: (id: string, as: string, by = ADMINISTRATOR) => act(() => copyOrder(id, as, by)),
    reserve: (id: string, by = ADMINISTRATOR) => act(() => reserve(id, by)),
    /** Of the whole order, or of ticked lines. */
    release: (id: string, { lines, by = ADMINISTRATOR }: { lines?: number[]; by?: PermissionSet[] } = {}) => act(() => release(id, lines, by)),
    /** One run of the job of rule 43. */
    shareOut: () => act(shareOut),
    /** Rule 47: Order on ticked reorder levels. */
    orderLow: (levels: { item: string; warehouse: string }[], as: string, { supplier, by = ADMINISTRATOR }: { supplier?: string; by?: PermissionSet[] } = {}) =>
      act(() => orderLow(levels, as, supplier, by)),

    // ---- Receipts, deliveries and returns ----

    saveDocument: (document: TradeDocument, by = ADMINISTRATOR) => act(() => saveDocument(document, by)),
    saveReturn: (back: Return, by = ADMINISTRATOR) => act(() => saveReturn(back, by)),
    proposeReturn: (of: string, as: string, by = ADMINISTRATOR) => act(() => proposeReturn(of, as, by)),
    deleteDocument: (id: string, by = ADMINISTRATOR) => act(() => deleteDocument(id, by)),
    /** Rule 37. */
    fillDelivery: (id: string, by = ADMINISTRATOR) => act(() => fillBatches(id, by)),
    postDocument: (id: string, by = ADMINISTRATOR) => act(() => post(id, by)),
    reverseDocument: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) =>
      act(() => reverse(id, as, date ?? dayOf(now()), by)),
    /** Rule 36, on an order or on ticked lines of several. */
    deliver: (what: string | LineRef[], as: string, by = ADMINISTRATOR) => act(() => propose('delivery', what, as, by)),
    receive: (what: string | LineRef[], as: string, by = ADMINISTRATOR) => act(() => propose('receipt', what, as, by)),

    // ---- What the rules leave behind ----

    /** An order as its reader sees it: prices only for who may see them. */
    order: (id: string, by = ADMINISTRATOR) => {
      const order = orderOf(id);
      const { kind, partner, date, currency, address, reserve, status, revision } = order;
      const amounts = order.lines.map((line) => amountOf(line, currency));
      const seesPrices = may(by, kind === 'sales' ? 'see sales prices' : 'see purchase prices');
      return {
        id, kind, partner, date, currency, address, reserve, status, revision,
        ...(billing.installed ? { terms: order.terms } : {}),
        ...(billing.installed && seesPrices ? { deposit: order.deposit, approved: order.approved !== null } : {}),
        ...(seesPrices ? { total: formatDecimal(amounts.reduce<bigint>((sum, amount) => sum + (amount ?? 0n), 0n)), withoutPrice: amounts.filter((amount) => amount === null).length } : {}),
        lines: order.lines.map((line, index) => ({
          line: line.line, item: line.item, quantity: line.quantity, unit: line.unit, warehouse: line.warehouse, due: line.due, for: line.for, request: line.request,
          confirmed: line.confirmed,
          ...(line.blanket ? { blanket: line.blanket, confirmedFor: line.confirmedFrom !== null, takes: formatDecimal(takes(order, line)) } : {}),
          ...(line.operation ? { operation: { order: line.operation.order, number: stock.outside.numberOf(line.operation) }, paysScrap: line.paysScrap } : {}),
          ...(billing.installed ? { billed: formatDecimal(billing.billed({ order: id, line: line.line })), ...(seesPrices ? { taxRate: line.taxRate } : {}) } : {}),
          ...(seesPrices ? {
            price: line.price === null ? null : formatDecimal(line.price),
            discount: formatDecimal(line.discount),
            amount: amounts[index] === null ? null : formatDecimal(amounts[index]!),
          } : {}),
          ...showLine(order, line),
        })),
      };
    },
    orders: () => [...orders.keys()],
    /** Rule 46: who confirmed the order anyway at its last Confirm, when, and what the message named. */
    confirmedAnyway: (id: string) => structuredClone(orderOf(id).confirmedAnyway),
    document: (id: string) => {
      const { posted, lines, lastLine: _, ...head } = documentOf(id);
      return {
        ...head,
        lines: lines.map(({ quantity, ...line }) => {
          const its = posted.find((one) => one.line === line.line);
          return {
            ...line, quantity: String(quantity), unit: line.unit ?? itemOf(line.item).unit, ...(its ? { baseQuantity: formatDecimal(its.base) } : {}),
            ...(its?.work && head.status === 'posted' ? { work: showWork(id, its, its.work) } : {}),
          };
        }),
      };
    },
    documents: () => [...documents.keys()],
    /** Of an item in a warehouse now. *Free* can be below zero. */
    available: (item: string, warehouse: string) => ({
      usable: formatDecimal(usable(item, warehouse)),
      reserved: formatDecimal(reservedIn(item, warehouse)),
      free: formatDecimal(free(item, warehouse)),
      projected: formatDecimal(stock.project(item, warehouse)),
    }),
    /** The list *Reserved beyond stock*, with the orders that hold reservations. */
    reservedBeyond: beyond,
    /** The hourly check of rule 42: what has come onto that list since the last one. */
    checkReserved: () => {
      const list = beyond();
      const keys = list.map(({ item, warehouse }) => keyOf(item, warehouse));
      const found = list.filter((_, index) => !beyondNoticed.has(keys[index]));
      beyondNoticed.clear();
      for (const key of keys) beyondNoticed.add(key);
      return found;
    },
  };
  return {
    calls,
    /** For `requests.ts`, `missing.ts`, `bills.ts`, `money.ts` and `quality.ts`. */
    inside: {
      requests, blankets, takes, saysBeyondLeft, free, saveDrafts, checkChosen, supplierFor, lowQuantity, named,
      customers, suppliers, supplierItems, saveOrder, orders, documents, orderOf, lineOf, asConfirmed, partnerOf, notTaken, allLines, moved, movedOn, isLive, openOf, findPrice, findTaxRate, amountOf, written, fits,
      reserveReceived, saveReturn, leftToReturn, refuseNothingLeft, reserverOf, addedBy, paysScrapOn, checkFits,
    },
  };
}
