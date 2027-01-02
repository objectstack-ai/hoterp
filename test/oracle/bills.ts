/**
 * Bills and credits on both sides: rules 51 to 61, 67, 69 to 72 and 85 of docs/stages/03/design.md, written from the design alone. What
 * they leave open is in `money.ts`. ⛔ A card that writes posting code does not edit it.
 *
 * *Billed* is added up from the posted documents when it is asked for, as *delivered* is in `trade.ts`.
 */
import { isDeepStrictEqual } from 'node:util';
import type { Approval, ApprovalAmounts, ApprovalState, Approvals, Asked } from './approvals';
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import { addDays, cent, type Exchange, type MoneyData } from './money-data';
import type { Owed, Side } from './money';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import { divide, share } from './sharing';
import { compare, keyOf, Refusal, refuse, Tried, type Day, type Decimal, type Done, type Goods, type Stock } from './stock';
import type { StoredOrder, Trade } from './trade';
import type { Undo } from './undo';

export interface BillLine {
  /** Its number, which the system gives. When a draft is saved again, it says which line this is; without one the line is new. */
  line?: number;
  /** What a line of a bill bills. Freight and the like, and a goodwill credit, have a category instead. */
  goods?: Goods;
  category?: string;
  /** What a line of a credit corrects. With a quantity it gives back goods; without, it is *price only* and has an amount. */
  credits?: { bill: string; line: number };
  /** *For goods sent back*, on a supplier's credit. */
  forGoodsSentBack?: boolean;
  /** 1 when left out on a line without goods. */
  quantity?: Decimal;
  unit?: string;
  /** Not on a sales bill's line of an order: the order says it. Left out, it is proposed, or stays as it is. */
  price?: Decimal;
  discount?: Decimal;
  taxRate?: string | null;
  /** Of a *price only* credit; on a supplier's document typed over; on *settled outside* what was billed there. */
  amount?: Decimal;
  /** Rule 51: saved although nothing is changed in it. Without this such a line goes on from what its unit held. */
  savedAnew?: true;
}
export interface Bill {
  id: string;
  side: Side;
  kind: 'bill' | 'credit' | 'opening' | 'settled outside';
  partner: string;
  /** Today when left out. */
  date?: Day;
  currency?: string;
  /** The partner's when left out; `null` for none. */
  terms?: string | null;
  /** Left out, it is worked out from the date and the terms, and again when one of these changes (rule 54). Of an opening balance, its date. */
  due?: Day;
  /** On when left out. */
  useDeposits?: boolean;
  /** On the sales side: the customer's order number, or the number that an *opening* document had before. */
  reference?: string;
  /** The supplier's bill number, also of an *opening* document, and the total on the paper. */
  number?: string;
  paper?: Decimal;
  /** *Another paper* (rule 69), on a supplier's document: it lets a number through that is alike. It stays when left out, but for a save that changes the number or the supplier. */
  anotherPaper?: boolean;
  /** The tax of a rate, typed over. */
  taxes?: Record<string, Decimal>;
  /** Of an opening balance, which has no lines. */
  amount?: Decimal;
  lines?: BillLine[];
}

interface StoredBillLine {
  line: number;
  goods: Goods | null;
  category: string | null;
  credits: { bill: string; line: number } | null;
  forGoodsSentBack: boolean;
  item: string | null;
  quantity: string | null;
  unit: string | null;
  /** How much its unit held when the line was saved; `null` without goods, without a quantity, and in a unit that the item has lost. */
  held: bigint | null;
  price: bigint | null;
  discount: bigint;
  taxRate: string | null;
  typed: string | null;
}
export interface PostedBillLine extends StoredBillLine {
  /** In the base unit; 0 without goods and for *price only*. */
  base: bigint;
  /** How much its unit held when it was posted; `null` without goods. */
  perUnit: bigint | null;
  amount: bigint;
  /** The line's share of the tax of its rate. */
  tax: bigint;
  /** What a credit takes of the tax of the bill line it names. Tax typed over changes `tax`, not this (rule 72). */
  taken: bigint;
  company: bigint;
}
export interface BillTax { rate: string; percent: string; taxed: bigint; tax: bigint }
/** Something that needs *Accept difference* (rule 71), and by how much it goes beyond, as a fraction. */
interface Difference {
  what: string;
  over: [bigint, bigint];
}

interface StoredBill extends Required<Omit<Bill, 'lines' | 'amount' | 'taxes' | 'due' | 'paper' | 'number' | 'reference'>> {
  due: Day | null;
  reference: string | null;
  number: string | null;
  paper: string | null;
  opening: bigint;
  typedTaxes: Record<string, Decimal>;
  lines: StoredBillLine[];
  lastLine: number;
  /** The differences that *Accept difference* was given for (rule 71), or `null` when nobody pressed it since the draft was saved. */
  accepted: Difference[] | null;
  /** Rule 95. */
  approval: Approval | null;
  approvalState: ApprovalState;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses: string | null;
  /** Whether *Correct* made it: rule 408 has a word of its own about the units of its lines. */
  corrects: boolean;
  /** From here on written by posting. */
  posted: PostedBillLine[];
  taxes: BillTax[];
  net: bigint;
  total: bigint;
  company: bigint;
  exchange: Exchange | null;
  /** The sequence in which documents were posted. */
  turn: number;
}

const ONE = 10n ** BigInt(PLACES);
const HUNDRED = 100n * ONE;
const MAX_LINES = 500;
const FOREVER = '9999-12-31';
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
const size = (value: bigint) => (value < 0n ? -value : value);
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
const isSame = (a: Goods | null, b: Goods | null) => a !== null && b !== null && nameOf(a) === nameOf(b);
const nameOf = (goods: Goods) => ('order' in goods ? keyOf('order', goods.order, String(goods.line)) : keyOf('movement', goods.movement, String(goods.line)));
const say = (goods: Goods) => `line ${goods.line} of ${'order' in goods ? goods.order : goods.movement}`;

const READ = { sales: 'read a sales bill', purchase: 'read a purchase bill' } as const satisfies Record<Side, Act>;
const WRITE = { sales: 'write a sales bill', purchase: 'write a purchase bill' } as const satisfies Record<Side, Act>;

/** A posted document as the costs of part 3C read it. `rate` is that of its date, and `tax` the line's share (rule 53). */
export interface BillFigures {
  id: string;
  side: Side;
  kind: 'bill' | 'credit' | 'settled outside';
  partner: string;
  date: Day;
  rate: Exchange;
  /** The document that reverses it, and the one that it reverses. */
  reversedBy: string | null;
  reverses: string | null;
  lines: {
    line: number;
    goods?: Goods;
    credits?: { bill: string; line: number };
    /** In the base unit; left out on a line without goods and on *price only*. */
    quantity?: bigint;
    amount: bigint;
    tax: bigint;
    taxIsCost: boolean;
    category?: string;
    forGoodsSentBack: boolean;
  }[];
}

export type Bills = ReturnType<typeof createBills>;

export function createBills(stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], money: Owed['inside'], approvals: Approvals['inside'], { set, act }: Undo, homeCurrency: string) {
  const { allow, known, convert, itemOf, movements, billing, now } = stock;
  const { orderOf, lineOf, partnerOf } = trade;
  const { today, amountIn } = money;

  const books = { bills: new Map<string, StoredBill>(), turn: 0 };
  const credits = new Map<string, { limit: bigint | null; onHold: boolean }>();
  const billOf = (id: string) => known(books.bills.get(id), `the bill ${id}`);
  const allBills = () => [...books.bills.values()];
  const put = (bill: StoredBill) => set(books, { bills: new Map(books.bills).set(bill.id, bill) });
  money.alsoTaken.push((id) => books.bills.has(id));

  // ---- Goods lines ----

  const movementLine = ({ movement, line }: Extract<Goods, { movement: string }>) => {
    const known_ = known(movements.get(movement), `the movement ${movement}`);
    return { movement: known_, line: known(known_.lines.find((one) => one.line === line), `line ${line} of ${movement}`) };
  };
  const postedOf = (goods: Extract<Goods, { movement: string }>) =>
    known(movementLine(goods).movement.postedLines?.find((one) => one.line === goods.line), say(goods));
  /** An order line as it was last confirmed. That is what is billed, whatever has been typed on the order since (rule 32). */
  const agreedOn = (goods: Extract<Goods, { order: string }>) => trade.asConfirmed(lineOf(goods));
  const itemOn = (goods: Goods) => ('order' in goods ? lineOf(goods).item : movementLine(goods).line.item);
  const partnerOn = (goods: Goods) => ('order' in goods ? orderOf(goods.order).partner : movementLine(goods).movement.partner);
  const isService = (item: string) => itemOf(item).kind === 'service';

  /** Net delivered or received, by the documents in force or by those dated through a day. */
  const net = (goods: Goods, through = FOREVER) => {
    if ('order' in goods) {
      const { delivered, returned } = trade.moved(goods, through);
      return delivered - returned;
    }
    const { movement, line } = movementLine(goods);
    const back = [...movements.values()].find(({ reverses }) => reverses === movement.id);
    if (movement.status === 'draft' || movement.reverses || movement.date > through || (back && back.date <= through)) return 0n;
    return parseDecimal(postedOf(goods).baseQuantity)!;
  };
  /** What would be *to credit* at the end of a day with `less` of the goods delivered. */
  const toCreditOn = (goods: Extract<Goods, { order: string }>, day: Day, less = 0n) => {
    const order = orderOf(goods.order);
    const { delivered, returned, toBeReplaced } = trade.moved(goods, day);
    const open = trade.isLive(order) ? notBelowZero(lineOf(goods).ordered - (delivered - less) + toBeReplaced) : 0n;
    return notBelowZero(billedThrough(goods, day) - (delivered - less - returned) - smaller(toBeReplaced, open));
  };
  /** What a document in force adds to *billed*. */
  const billedBy = ({ kind, posted }: StoredBill, goods: Goods) =>
    sum(posted.filter((line) => isSame(line.goods, goods)).map(({ base }) => (kind === 'credit' ? -base : base)));
  const billed = (goods: Goods) => sum(allBills().filter(({ status }) => status === 'posted').map((bill) => billedBy(bill, goods)));
  /** The same from the documents dated through a day. */
  const billedThrough = (goods: Goods, through: Day) => sum(allBills().filter(({ status, date }) => status !== 'draft' && date <= through)
    .map((bill) => (bill.status === 'reversal' ? -billedBy(bill, goods) : billedBy(bill, goods))));
  const toBill = (goods: Goods) => (partnerOn(goods) === undefined ? 0n : notBelowZero(net(goods) - billed(goods)));
  /** Rule 58, and rule 72 for a supplier: goods that are still to come are not *to credit*. */
  const toCredit = (goods: Goods) => {
    if (!('order' in goods)) return notBelowZero(billed(goods) - net(goods));
    const order = orderOf(goods.order);
    const open = trade.openOf(order, lineOf(goods));
    const waiting = order.kind === 'sales' ? smaller(trade.moved(goods).toBeReplaced, open) : open;
    return notBelowZero(billed(goods) - net(goods) - waiting);
  };
  /** The days from one through today on which something about the goods changes, that one and today included. */
  const daysOf = (goods: Goods, from: Day): Day[] => {
    const dates = [
      ...allBills().filter(({ status, posted }) => status !== 'draft' && posted.some((line) => isSame(line.goods, goods))).map(({ date }) => date),
      ...('order' in goods ? trade.movedOn(goods) : [...movements.values()].filter(({ id, reverses }) => id === goods.movement || reverses === goods.movement).map(({ date }) => date)),
    ];
    return [...new Set([from, ...dates.filter((date) => date > from), ...(today() > from ? [today()] : [])])].sort();
  };

  // ---- Prices ----

  const perUnitOf = (item: string, unit: string) => (unit === itemOf(item).unit ? ONE : itemOf(item).units.get(unit) ?? null);
  /** How much the unit of an order line holds. A line that was never confirmed has only what its unit holds now. */
  const holdsOn = ({ item, unit, perUnit }: { item: string; unit: string; perUnit: bigint | null }) => perUnit ?? perUnitOf(item, unit)!;
  /** What a line of a bill names, or that of a credit: a line of an order or of a movement, or that of a bill. */
  type Named = Pick<StoredBillLine, 'goods' | 'credits'>;
  /** The unit of the line that a line names, and how much it held there. */
  const unitOfNamed = ({ goods, credits: of }: Named): { item: string; unit: string; perUnit: bigint } | null => {
    if (of) {
      const { unit, perUnit, item } = billOf(of.bill).posted.find((one) => one.line === of.line)!;
      return unit === null ? null : { item: item!, unit, perUnit: perUnit ?? perUnitOf(item!, unit)! };
    }
    if (goods === null) return null;
    const item = itemOn(goods);
    if ('order' in goods) return { item, unit: agreedOn(goods).unit, perUnit: holdsOn(agreedOn(goods)) };
    const { unit, baseUnitsPerUnit } = postedOf(goods);
    return { item, unit: unit!, perUnit: parseDecimal(baseUnitsPerUnit)! };
  };
  /**
   * Rule 408: on what *Correct* made, the unit of the line that is named holds what it held there. `undefined` on any other draft and in any
   * other unit: then it holds what it holds now. A unit that the item has lost is refused as on any draft.
   */
  const holdsAsNamed = (named: Named, unit: string | null, corrects: boolean) => {
    const its = corrects ? unitOfNamed(named) : null;
    return its !== null && its.unit === unit && perUnitOf(its.item, unit) !== null ? its.perUnit : undefined;
  };
  /** Rule 51: the order's price for the unit of the bill line. */
  const priceFrom = (goods: Goods, unit: string, { side, partner, currency, corrects }: Pick<StoredBill, 'side' | 'partner' | 'currency' | 'corrects'>) => {
    const item = itemOn(goods);
    const asNamed = holdsAsNamed({ goods, credits: null }, unit, corrects);
    const perUnit = asNamed ?? perUnitOf(item, unit);
    if (!('order' in goods)) {
      // Rule 51: with the date of the movement. Rule 69: the receipt's unit cost comes first, which is in the company currency.
      const { movement: { date }, line } = movementLine(goods);
      if (side === 'purchase' && currency === homeCurrency && line.unitCost !== undefined && perUnit !== null) {
        const { unit: ofReceipt, baseUnitsPerUnit } = postedOf(goods);
        const holds = parseDecimal(baseUnitsPerUnit)!;
        return unit === ofReceipt && perUnit === holds ? parseDecimal(line.unitCost)! : divide(parseDecimal(line.unitCost)! * perUnit, holds);
      }
      return trade.findPrice({ kind: side, partner, currency, date }, { item, unit, perUnit: asNamed ?? null });
    }
    const line = agreedOn(goods);
    if (line.price === null || perUnit === null) return null;
    const ofOrder = holdsOn(line);
    return unit === line.unit && perUnit === ofOrder ? line.price : divide(line.price * perUnit, ofOrder);
  };
  /** What so much of a plain line comes to, in the unit and at the price that *Bill* gives it, and nothing without a price. */
  const amountOfPlain = (goods: Goods, base: bigint, { partner, currency }: Pick<StoredBill, 'partner' | 'currency'>) => {
    if (base <= 0n) return 0n;
    const { quantity, unit } = written(goods, base);
    return trade.amountOf({ quantity: String(quantity), price: priceFrom(goods, unit!, { side: 'sales', partner, currency, corrects: false }), discount: 0n }, currency) ?? 0n;
  };
  /** What so much of an order line comes to for rules 85 and 89, in the unit and at the price that *Bill* gives it (rule 51). */
  const amountToBill = (goods: Extract<Goods, { order: string }>, base: bigint, currency: string) => {
    // A line that was never confirmed counts nothing, and its unit may be gone.
    if (base <= 0n) return 0n;
    const line = agreedOn(goods);
    const { quantity, unit } = written(goods, base);
    const price = priceFrom(goods, unit!, { side: 'sales', partner: orderOf(goods.order).partner, currency, corrects: false });
    return trade.amountOf({ quantity: String(quantity), price, discount: line.discount }, currency) ?? 0n;
  };
  const discountFrom = (goods: Goods) => ('order' in goods ? agreedOn(goods).discount : 0n);
  /** *Settled outside* can name an order from before the tax: its line gets the rate that a new line would get. */
  const isBeforeTax = (goods: Goods) => 'order' in goods && orderOf(goods.order).isBeforeTax;
  const taxRateFrom = (goods: Goods, side: Side, partner: string) =>
    ('order' in goods && !isBeforeTax(goods) ? agreedOn(goods).taxRate : trade.findTaxRate(side, partner, itemOn(goods)));

  /** Rule 53: one that is emptied stays empty. A new line, or one for something else, gets the usual one unless one is entered with it. */
  const rateOf = (line: BillLine, old: StoredBillLine | undefined, usual: () => string | null) => {
    // An inactive one stays where it is, or comes from the line of the order, and is chosen nowhere.
    if (line.taxRate !== old?.taxRate) billing.checkTaxRate(line.taxRate);
    return line.taxRate ?? (old === undefined ? usual() : line.taxRate === null ? null : old.taxRate);
  };

  // ---- Drafts ----

  /** Rule 54. */
  const dueBy = (date: Day, terms: string | null): Day => {
    if (terms === null) return date;
    const { days, fromMonthEnd = false } = data.termsOf(terms);
    const [year, month] = date.split('-').map(Number);
    return addDays(fromMonthEnd ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) : date, days);
  };

  const numberOn = ({ number }: Bill) => number?.trim().toUpperCase() || null;
  const saveBill = (given: Bill, by: PermissionSet[]) => {
    const { id, side, kind, partner } = given;
    allow(by, WRITE[side]);
    const before = books.bills.get(id);
    if (!before) money.notTaken(id);
    else if (before.status !== 'draft') refuse(8, `${id} is already ${before.status}`);
    if (before && (before.side !== side || before.kind !== kind)) throw new Error(`${id} is another kind of bill`);
    const { currency: ofPartner, terms: usualTerms } = partnerOf(side, partner);
    const firstGoods = given.lines?.find((line) => line.goods && 'order' in line.goods)?.goods as { order: string } | undefined;
    const currency = given.currency ?? before?.currency ?? (firstGoods ? orderOf(firstGoods.order).currency : ofPartner ?? homeCurrency);
    const date = given.date ?? before?.date ?? today();
    if (before && before.lines.length > 0 && currency !== before.currency) refuse(94, 'The currency stays once the bill has lines');
    const terms = given.terms !== undefined ? given.terms : before?.partner === partner ? before.terms : usualTerms ?? null;
    const isAsBefore = before !== undefined && before.date === date && before.terms === terms;
    const due = kind === 'credit' || kind === 'settled outside' ? null
      : kind === 'opening' && amountIn(currency, given.amount!, 60) <= 0n ? null
      : given.due ?? (kind === 'opening' ? before?.due ?? null : isAsBefore ? before.due : dueBy(date, terms));
    if (kind === 'bill' && due! < date) refuse(54, `${due} is before the bill date ${date}`);
    if (!data.exchangeOn(currency, date)) refuse(55, `There is no exchange rate for ${currency} on ${date}`);
    if ((kind === 'opening') !== (given.amount !== undefined) || (kind === 'opening' && given.lines?.length)) throw new Error('An opening balance has an amount and no lines, and nothing else has');

    /** The amount of a line is worked out from it, so what does not come out is refused at once (rule 51). Post refuses a unit that was lost since. */
    const checkComesOut = (item: string, unit: string, quantity: string, asNamed?: bigint) => {
      const isAboveZero = quantity !== '0' && !quantity.startsWith('-');
      if (isAboveZero && (unit === itemOf(item).unit || itemOf(item).units.has(unit))) convert({ item, quantity, unit }, asNamed);
    };
    const corrects = before?.corrects ?? false;
    const head = { side, partner, currency, date, corrects };
    const { lines: numbered, lastLine } = stock.numbered(given.lines ?? [], before);
    const lines = numbered.map((line): StoredBillLine => {
      const old = before?.lines.find((one) => one.line === line.line);
      const common = { line: line.line, forGoodsSentBack: line.credits !== undefined && line.forGoodsSentBack === true, typed: line.amount === undefined ? null : String(line.amount) };
      const quantity = line.quantity === undefined ? null : formatDecimal(stock.limitDecimals(line.quantity, 1, 'The quantity'));
      /** Rule 51: a line in which nothing is changed is not saved with its bill, and goes on from what its unit held. */
      const asItStood = (saved: StoredBillLine): StoredBillLine => (old && !line.savedAnew && isDeepStrictEqual({ ...saved, held: old.held }, old) ? old : saved);
      if (line.credits) {
        if (kind !== 'credit' || line.goods || line.category) throw new Error('Only a line of a credit names the line of a bill, and that line alone');
        const wanted = line.credits;
        const bill = billOf(wanted.bill);
        const credited = known(bill.posted.find((one) => one.line === wanted.line), `line ${wanted.line} of ${wanted.bill}`);
        if (side === 'sales' && quantity !== null && line.amount !== undefined) refuse(57, 'The amount follows from the quantity');
        const unit = quantity === null || credited.item === null ? null : line.unit ?? credited.unit!;
        if (unit !== null) stock.checkUnits([{ line: line.line, item: credited.item!, unit }], old?.unit ? [{ line: old.line, item: old.item!, unit: old.unit }] : []);
        const asNamed = holdsAsNamed({ goods: null, credits: wanted }, unit, corrects);
        if (unit !== null) checkComesOut(credited.item!, unit, quantity!, asNamed);
        // Rule 72: no other line can have the mark.
        const forGoodsSentBack = common.forGoodsSentBack && side === 'purchase' && quantity === null && credited.item !== null && itemOf(credited.item).kind !== 'service';
        return asItStood({ ...common, forGoodsSentBack, goods: credited.goods, category: credited.category, credits: { ...wanted }, item: credited.item, quantity, unit, held: unit === null ? null : asNamed ?? perUnitOf(credited.item!, unit), price: null, discount: 0n, taxRate: credited.taxRate });
      }
      if ((line.goods === undefined) === (line.category === undefined)) throw new Error('A line names goods or a category');
      const price = line.price === undefined ? undefined : stock.limitDecimals(line.price, 27, 'The price');
      const discount = line.discount === undefined ? undefined : parseDecimal(line.discount);
      if (price !== undefined && price < 0n) refuse(27, `The price is below zero: ${line.price}`);
      if (discount !== undefined && (discount === null || discount % 1000n !== 0n || discount < 0n || discount > HUNDRED)) refuse(27, `Not a discount: ${line.discount}`);
      if (line.amount !== undefined && side === 'sales' && kind !== 'settled outside') refuse(51, 'The amount of a sales bill follows from quantity and price');

      if (line.category !== undefined) {
        if (kind === 'settled outside') refuse(60, 'Settled outside has goods lines only');
        data.categoryOf(line.category);
        const taxRate = rateOf(line, old?.category && before!.partner === partner ? old : undefined, () => trade.findTaxRate(side, partner, null));
        if (taxRate !== null) data.taxRateOf(taxRate);
        return { ...common, goods: null, category: line.category, credits: null, item: null, quantity: quantity ?? '1', unit: null, held: null, price: price ?? old?.price ?? null, discount: discount ?? old?.discount ?? 0n, taxRate };
      }
      const goods = line.goods!;
      if (kind === 'credit') refuse(57, 'A credit names the line of a bill, not goods');
      if ('order' in goods ? orderOf(goods.order).kind !== side : movementLine(goods).movement.reason !== (side === 'sales' ? 'sale' : 'purchase')) {
        throw new Error(`${say(goods)} is not on the ${side} side`);
      }
      const item = itemOn(goods);
      if (quantity === null) throw new Error('A goods line has a quantity');
      if (quantity.startsWith('-')) refuse(51, 'The quantity of a goods line is not below zero');
      // As on a delivery that is entered by hand: from the line that it names (stage 2).
      const unit = line.unit ?? ('order' in goods ? agreedOn(goods).unit : postedOf(goods).unit!);
      stock.checkUnits([{ line: line.line, item, unit }], old?.item ? [{ line: old.line, item: old.item, unit: old.unit! }] : []);
      const asNamed = holdsAsNamed({ goods, credits: null }, unit, corrects);
      checkComesOut(item, unit, quantity, asNamed);
      const isKept = isSame(old?.goods ?? null, goods);
      const byOrder = side === 'sales' && 'order' in goods;
      if (byOrder && (price !== undefined || discount !== undefined || (line.taxRate !== undefined && !isBeforeTax(goods)))) refuse(51, 'Price, discount and tax rate are those of the order');
      const taxRate = rateOf(line, isKept ? old : undefined, () => taxRateFrom(goods, side, partner));
      if (taxRate !== null) data.taxRateOf(taxRate);
      const saved = asItStood({
        ...common, goods: { ...goods }, category: null, credits: null, item, quantity, unit, held: asNamed ?? perUnitOf(item, unit),
        price: price ?? (isKept && old!.unit === unit ? old!.price : priceFrom(goods, unit, head)),
        discount: discount ?? (isKept ? old!.discount : discountFrom(goods)),
        taxRate,
      });
      // The order's price is per unit of the order: with what the unit of the bill holds, it is another too.
      return byOrder && isKept && saved !== old && saved.held !== null && saved.held !== old!.held ? { ...saved, price: priceFrom(goods, unit, head) } : saved;
    });
    const draft: StoredBill = {
      id, side, kind, partner, date, currency, terms, due, lines, lastLine,
      useDeposits: given.useDeposits ?? before?.useDeposits ?? true,
      reference: given.reference?.trim() || null, number: numberOn(given),
      paper: given.paper === undefined ? null : String(given.paper),
      anotherPaper: before !== undefined && before.partner === partner && before.number === numberOn(given) && (given.anotherPaper ?? before.anotherPaper),
      opening: given.amount === undefined ? 0n : amountIn(currency, given.amount, 60),
      typedTaxes: { ...given.taxes },
      accepted: null, approval: null, approvalState: 'not needed',
      status: 'draft', reverses: null, corrects, posted: [], taxes: [], net: 0n, total: 0n, company: 0n, exchange: null, turn: 0,
    };
    // Rule 95: the save takes the approval off that makes the amount higher, or the supplier or the currency another.
    if (before?.approval && before.partner === partner && before.currency === currency && withoutGoods(draft) <= before.approval.amount) draft.approval = before.approval;
    draft.approvalState = approvals.stateOf(draft.approval, askedOf(draft));
    if (!isDeepStrictEqual(before, draft)) put(draft);
  };

  // ---- What a document comes to ----

  /**
   * Rule 53: the tax of each rate, typed or worked out, and the share of every line in it. `tax` is there on a line that names the line
   * of a bill (rule 57): what it takes of the tax there.
   */
  const taxed = (lines: { amount: bigint; taxRate: string | null; tax?: bigint }[], currency: string, typed: Record<string, Decimal> = {}) => {
    const rates = [...new Set(lines.flatMap(({ taxRate }) => (taxRate === null ? [] : [taxRate])))];
    const shares = lines.map(() => 0n);
    const beyond: Difference[] = [];
    const taxes = rates.map((rate): BillTax => {
      const mine = lines.flatMap((line, index) => (line.taxRate === rate ? [index] : []));
      const amounts = mine.map((index) => lines[index].amount);
      const own = mine.filter((index) => lines[index].tax === undefined);
      const taken = mine.map((index) => lines[index].tax ?? 0n);
      const onOwn = data.taxOn(sum(own.map((index) => lines[index].amount)), rate, currency);
      const worked = sum(taken) + onOwn;
      const tax = typed[rate] === undefined ? worked : amountIn(currency, typed[rate], 69);
      const off = size(tax - worked);
      // Rule 69: up to five of the smallest units or 1 percent, whichever is more.
      if (off > 5n * cent(currency) && off * 100n > size(worked)) beyond.push({ what: `the tax of ${rate}`, over: [off, 1n] });
      if (tax === worked) {
        mine.forEach((index, at) => (shares[index] = taken[at]));
        shareTax(onOwn, own.map((index) => lines[index].amount), rate, currency).forEach((part, index) => (shares[own[index]] = part));
      } else shareTax(tax, amounts, rate, currency).forEach((part, index) => (shares[mine[index]] = part));
      return { rate, percent: formatDecimal(data.taxRateOf(rate).percent), taxed: sum(amounts), tax };
    });
    const total = sum(lines.map(({ amount }) => amount)) + sum(taxes.map(({ tax }) => tax));
    return { taxes, shares, total, beyond };
  };

  /** Lines above and below zero share the tax apart: those below have what their own sum gives, the others the rest. */
  const shareTax = (tax: bigint, amounts: bigint[], rate: string, currency: string) => {
    const [above, below] = [amounts.map(notBelowZero), amounts.map((amount) => amount - notBelowZero(amount))];
    const taxBelow = above.some((amount) => amount > 0n) ? data.taxOn(sum(below), rate, currency) : tax;
    const [ofAbove, ofBelow] = [share(tax - taxBelow, above, cent(currency)), share(taxBelow, below, cent(currency))];
    return amounts.map((_, index) => ofAbove[index] + ofBelow[index]);
  };

  /** What posted credits have left of a bill line. Without a day: now, those that are reversed left out. */
  const leftOf = (bill: StoredBill, line: PostedBillLine, through?: Day) => {
    const left = { amount: line.amount, base: line.base, tax: line.tax };
    for (const credit of allBills()) {
      if (credit.kind !== 'credit' || credit.status === 'draft') continue;
      if (through === undefined ? credit.status !== 'posted' : credit.date > through) continue;
      const sign = credit.status === 'reversal' ? 1n : -1n;
      for (const one of credit.posted) {
        if (one.credits?.bill !== bill.id || one.credits.line !== line.line) continue;
        left.amount += sign * one.amount;
        left.base += sign * one.base;
        left.tax += sign * one.taken;
      }
    }
    return left;
  };

  /** Rules 30, 52 and 69: the order or movement behind a goods line, for a document that is posted now. */
  const checkBehind = (goods: Goods, { kind, side, partner, currency }: StoredBill) => {
    const rule = side === 'sales' ? 52 : 69;
    if ('order' in goods) {
      const order = orderOf(goods.order);
      if (order.status !== 'confirmed' && order.status !== 'closed') refuse(30, `${goods.order} is ${order.status}`);
      if (order.partner !== partner || order.currency !== currency) refuse(rule, `${goods.order} is of ${order.partner} in ${order.currency}`);
      if (kind === 'bill' && order.isBeforeTax) refuse(53, `${goods.order} has to be confirmed again: it has no tax rates yet`);
    } else {
      const { movement } = movementLine(goods);
      // A purchase may have been taken back since it was billed (rule 52), and is credited then.
      if (movement.status !== 'posted' && kind !== 'credit') refuse(rule, `${goods.movement} is ${movement.status}`);
      if (movement.partner !== partner) refuse(rule, `${goods.movement} is of ${movement.partner ?? 'nobody'}`);
    }
  };

  /** A line as it is posted. `tax` is there where it is taken from the line of a bill. */
  type Worked = StoredBillLine & Pick<PostedBillLine, 'base' | 'perUnit' | 'amount'> & { tax?: bigint };

  /** Rule 69: an amount that is typed over by more than five of the smallest units, or where there is no price to compare it with. */
  const typedOver = ({ line, typed }: StoredBillLine, amount: bigint, worked: bigint | null, currency: string): Difference[] => {
    const over = size(amount - (worked ?? 0n));
    return typed !== null && (worked === null || over > 5n * cent(currency)) ? [{ what: `the amount of line ${line}`, over: [over, 1n] }] : [];
  };

  /** The lines of a bill or of *settled outside* as they are posted, and what needs *Accept difference* (rule 71). */
  const workOutBill = (bill: StoredBill) => {
    const { kind, side, currency, partner, date, corrects } = bill;
    const differs: Difference[] = [];
    const asked = new Map<string, { goods: Goods; base: bigint; line: number }>();
    const lines = bill.lines.map((line): Worked => {
      if (line.price === null && line.typed === null) refuse(27, `Line ${line.line} has no price`);
      const worked = trade.amountOf({ quantity: line.quantity!, price: line.price, discount: line.discount }, currency);
      const amount = line.typed === null ? worked! : amountIn(currency, line.typed, 69);
      if (line.goods === null) {
        if (parseDecimal(line.quantity!) === 0n) refuse(1, `Line ${line.line} has no quantity`);
        differs.push(...typedOver(line, amount, worked, currency));
        return { ...line, base: 0n, perUnit: null, amount };
      }
      const { goods, unit } = line;
      checkBehind(goods, bill);
      checkHolds(line, unitOfNamed(line)!.unit, corrects);
      const { base, perUnit } = convert({ item: line.item!, quantity: line.quantity!, unit: unit! }, holdsAsNamed(line, unit, corrects));
      const all = asked.get(nameOf(goods)) ?? { goods, base: 0n, line: line.line };
      all.base += base;
      asked.set(nameOf(goods), all);
      if (side === 'sales' && 'order' in goods && line.typed === null) {
        const isOld = line.price !== priceFrom(goods, unit!, bill) || line.discount !== discountFrom(goods);
        if (isOld || (!isBeforeTax(goods) && line.taxRate !== agreedOn(goods).taxRate)) refuse(52, `Line ${line.line} has an old price, discount or tax rate: delete it and press Bill again`, { billLine: line.line });
      }
      if (side === 'purchase' && kind === 'bill') {
        differs.push(...typedOver(line, amount, worked, currency));
        // After discount and per base unit, without rounding. For a plain line the price that *Bill* gives it stands for the order's.
        const byBill = { price: priceFrom(goods, unit!, bill), discount: discountFrom(goods), holds: perUnit };
        const expected = 'order' in goods ? { ...agreedOn(goods), holds: holdsOn(agreedOn(goods)) } : byBill;
        if (line.price === null || expected.price === null) differs.push({ what: `line ${line.line} without a price`, over: [0n, 1n] });
        else {
          const isAboveOrder = line.price * (HUNDRED - line.discount) * expected.holds > expected.price * (HUNDRED - expected.discount) * perUnit;
          // One that only the rounding of *Bill* to the bill's unit made higher needs nobody. What is accepted is measured from there too.
          const over = line.price * (HUNDRED - line.discount) - byBill.price! * (HUNDRED - byBill.discount);
          if (isAboveOrder && over > 0n) differs.push({ what: `the price of line ${line.line}`, over: [over, 1n] });
        }
      }
      return { ...line, base, perUnit, amount };
    });
    for (const { goods, base, line } of asked.values()) {
      const already = billed(goods);
      if (side === 'sales') {
        const leftOn = (day: Day) => net(goods, day) - billedThrough(goods, day);
        const days = daysOf(goods, date);
        const most = days.map(leftOn).reduce(smaller);
        if (base > most) {
          const toBill = formatDecimal(notBelowZero(most));
          refuse(52, `${formatDecimal(base)} asked of ${say(goods)}, ${toBill} to bill`, { billLine: line, asked: formatDecimal(base), toBill, day: days.find((day) => base > leftOn(day)) });
        }
      } else {
        // Rule 71: what came and was kept, and what is still to come. Of a plain line nothing more comes.
        const over = already + base - net(goods) - ('order' in goods ? trade.openOf(orderOf(goods.order), lineOf(goods)) : 0n);
        if (over > 0n) differs.push({ what: `the quantity of line ${line}`, over: [over, 1n] });
      }
    }
    return { lines, differs };
  };
  /**
   * Rule 51: the paper says so many of a unit that by now holds something else. That of the line it names may, and the base unit always is one.
   * Rule 408: on what *Correct* made, that of the line it names holds what it holds there, until the order is confirmed with another number.
   */
  const checkHolds = (billLine: StoredBillLine, ofNamed: string, corrects: boolean) => {
    const { line, item, unit, held } = billLine;
    const asNamed = holdsAsNamed(billLine, unit, corrects);
    const holds = asNamed ?? perUnitOf(item!, unit!);
    if ((unit === ofNamed && asNamed === undefined) || unit === itemOf(item!).unit || held === null || holds === null || held === holds) return;
    refuse(51, `Line ${line} is in ${unit}, which held ${formatDecimal(held)} ${itemOf(item!).unit} when it was saved and holds ${formatDecimal(holds)} now: save it with its quantity anew`, { billLine: line });
  };
  /** Rule 57: what a credit takes of the tax that is left on a bill line, over what is left of its amount. */
  const taxPart = (left: { amount: bigint; tax: bigint }, amount: bigint, currency: string) =>
    (left.amount === 0n ? 0n : divide(left.tax * amount, left.amount, cent(currency)));

  /** Rules 57, 58 and 72. */
  const workOutCredit = (credit: StoredBill) => {
    const { side, currency, partner, date, corrects } = credit;
    const differs: Difference[] = [];
    const named = new Map<string, { bill: StoredBill; line: PostedBillLine; amount: bigint; base: bigint; tax: bigint }>();
    const back = new Map<string, { goods: Goods; base: bigint }>();
    const lines = credit.lines.map((line): Worked => {
      if (line.credits === null) {
        if (line.price === null && line.typed === null) refuse(27, `Line ${line.line} has no price`);
        const worked = trade.amountOf({ quantity: line.quantity!, price: line.price, discount: line.discount }, currency);
        // A supplier's paper is matched as that of a bill (rules 69 and 71).
        const amount = line.typed === null ? worked! : amountIn(currency, line.typed, 69);
        differs.push(...typedOver(line, amount, worked, currency));
        if (amount <= 0n) refuse(56, 'The amounts on a credit are above zero');
        return { ...line, base: 0n, perUnit: null, amount };
      }
      const bill = billOf(line.credits.bill);
      const billLine = bill.posted.find((one) => one.line === line.credits!.line)!;
      if (bill.status !== 'posted' || bill.kind === 'credit') refuse(57, `${bill.id} is ${bill.status === 'posted' ? 'a credit' : bill.status}`);
      if (bill.side !== side || bill.partner !== partner || bill.currency !== currency) refuse(57, `${bill.id} is not a bill of ${partner} in ${currency}`);
      if (date < bill.date) refuse(57, `${date} is before ${bill.id}, dated ${bill.date}`);
      if (side === 'purchase' && stock.costs.names(bill.id, billLine.line, date)) refuse(76, `A cost entry names line ${billLine.line} of ${bill.id}`);
      if (billLine.goods) checkBehind(billLine.goods, credit);

      const key = keyOf(bill.id, String(billLine.line));
      const sofar = named.get(key) ?? { bill, line: billLine, amount: 0n, base: 0n, tax: 0n };
      const now = leftOf(bill, billLine);
      const left = { amount: now.amount - sofar.amount, base: now.base - sofar.base, tax: now.tax - sofar.tax };
      let [amount, base] = [0n, 0n];
      if (line.quantity === null) {
        amount = amountIn(currency, line.typed ?? refuse(57, `Line ${line.line} has no amount`), 57);
        if (amount <= 0n) refuse(56, 'The amounts on a credit are above zero');
      } else {
        if (billLine.goods === null) refuse(57, `Line ${billLine.line} of ${bill.id} has no goods to give back`);
        const goods = billLine.goods!;
        if (side === 'sales' && (isService(line.item!) || !('order' in goods))) refuse(58, 'A service, and goods sold without an order, are credited price only');
        checkHolds(line, billLine.unit!, corrects);
        base = convert({ item: line.item!, quantity: line.quantity, unit: line.unit! }, holdsAsNamed(line, line.unit, corrects)).base;
        if (base > left.base) refuse(57, `${formatDecimal(base)} asked of line ${billLine.line} of ${bill.id}, ${formatDecimal(left.base)} left`);
        amount = line.typed === null ? divide(left.amount * base, left.base, cent(currency)) : amountIn(currency, line.typed, 69);
        if (amount < 0n) refuse(56, 'The amounts on a credit are not below zero');
        const sent = back.get(nameOf(goods)) ?? { goods, base: 0n };
        sent.base += base;
        back.set(nameOf(goods), sent);
      }
      if (amount > left.amount) refuse(57, `${formatDecimal(amount)} asked of line ${billLine.line} of ${bill.id}, ${formatDecimal(left.amount)} left`);
      const tax = taxPart(left, amount, currency);
      sofar.amount += amount;
      sofar.base += base;
      sofar.tax += tax;
      named.set(key, sofar);
      return { ...line, base, perUnit: null, amount, tax };
    });
    // Enough is left on the credit's own date and on every later day.
    const days = [date, ...allBills().filter((one) => one.kind === 'credit' && one.status !== 'draft' && one.date > date).map((one) => one.date)];
    for (const { bill, line, amount, base, tax } of named.values()) {
      for (const day of days) {
        const left = leftOf(bill, line, day);
        if (amount > left.amount || base > left.base || tax > left.tax) refuse(57, `Less of line ${line.line} of ${bill.id} is left on ${day}`, { day });
      }
    }
    for (const { goods, base } of back.values()) {
      const most = side === 'sales' ? toCredit(goods) : notBelowZero(billed(goods) - net(goods));
      if (base > most) refuse(side === 'sales' ? 58 : 72, `${formatDecimal(base)} asked of ${say(goods)}, ${formatDecimal(most)} to credit`);
      // Not dated before the goods came back.
      const day = side === 'sales' ? daysOf(goods, date).find((one) => billedThrough(goods, one) - base < net(goods, one)) : undefined;
      if (day !== undefined) refuse(58, `${formatDecimal(base)} of ${say(goods)} had not come back on ${day}`, { day });
    }
    return { lines, differs };
  };

  // ---- Posting ----

  const checkRole = ({ side, kind }: StoredBill, by: PermissionSet[]) =>
    allow(by, kind === 'opening' || kind === 'settled outside' ? 'post an opening or settled outside' : WRITE[side]);

  /** The number that a document had elsewhere: at the supplier, or in the old system (rules 60 and 69). */
  const formerNumber = ({ side, number, reference }: StoredBill) => (side === 'purchase' ? number : reference?.toUpperCase() ?? null);
  /** What a supplier's number counts among: an *opening* document stands for a bill or, below zero, for a credit. */
  const countsAs = ({ kind, opening }: StoredBill) => (kind === 'opening' ? (opening < 0n ? 'credit' : 'bill') : kind);
  /** The documents in force that a number is compared with. */
  const besides = (bill: StoredBill) => allBills().filter((one) => one.id !== bill.id && one.side === bill.side && one.partner === bill.partner && one.status === 'posted'
    && ((bill.kind === 'opening' && one.kind === 'opening') || (bill.side === 'purchase' && countsAs(one) === countsAs(bill))));
  const isTaken = (bill: StoredBill) => besides(bill).some((one) => formerNumber(one) === formerNumber(bill));
  /** Rule 69: a supplier's number without what is neither a letter nor a digit. */
  const bare = (number: string) => number.replace(/[^\p{L}\p{Nd}]/gu, '');
  const checkAlike = (bill: StoredBill) => {
    if (bill.side !== 'purchase' || bill.anotherPaper || bare(bill.number!) === '') return;
    const alike = besides(bill).filter(({ number }) => number !== null && bare(number) === bare(bill.number!)).sort((a, b) => b.turn - a.turn).at(0);
    if (alike) refuse(69, `${bill.partner} has ${alike.number} of ${alike.date} already, ${formatDecimal(alike.total)}: is ${bill.number} another paper?`, { alike: alike.id });
  };

  const post = (id: string, by: PermissionSet[]) => {
    const bill = billOf(id);
    const { side, kind, partner, currency, date } = bill;
    checkRole(bill, by);
    if (bill.status !== 'draft') refuse(8, `${id} is already ${bill.status}`);
    money.checkDay(date);
    const exchange = data.exchangeOn(currency, date) ?? refuse(55, `There is no exchange rate for ${currency} on ${date}`);
    if (kind === 'opening') {
      if (bill.opening === 0n) refuse(60, 'An opening balance is above or below zero');
      if (formerNumber(bill) === null) refuse(60, `Which number did ${id} have before?`);
      if (isTaken(bill)) refuse(60, `${partner} has ${formerNumber(bill)} already`);
      checkAlike(bill);
      finish({ ...bill, due: bill.opening > 0n ? bill.due ?? date : null }, { posted: [], taxes: [], net: 0n, total: bill.opening, exchange });
      return;
    }
    if (bill.lines.length < 1 || bill.lines.length > MAX_LINES) refuse('document', `A bill is posted with 1 to ${MAX_LINES} lines, not ${bill.lines.length}`);
    const { lines, differs } = kind === 'credit' ? workOutCredit(bill) : workOutBill(bill);
    const { taxes, shares, total, beyond } = taxed(lines, currency, bill.typedTaxes);
    if (total < 0n) refuse(56, `The total is below zero: ${formatDecimal(total)}`);
    if (side === 'purchase' && kind !== 'settled outside') {
      if (!bill.number) refuse(69, "The supplier's number is missing");
      if (isTaken(bill)) refuse(69, `${partner} has a ${kind} ${bill.number} already`);
      checkAlike(bill);
      if (bill.paper === null || parseDecimal(bill.paper) !== total) refuse(69, `The paper says ${bill.paper ?? 'nothing'}, the bill comes to ${formatDecimal(total)}`);
      // An acceptance holds for what is as big as it was then, or smaller.
      const holds = ({ what, over }: Difference) => bill.accepted?.some((one) => one.what === what && over[0] * one.over[1] <= one.over[0] * over[1]);
      const open = [...differs, ...beyond].filter((one) => !holds(one));
      if (open.length > 0) refuse(71, `Somebody has to accept ${open.map(({ what }) => what).join(', ')}`);
    }
    approvals.check(bill.approval, askedOf(bill));
    for (const { rate } of taxes) set(data.taxRateOf(rate), { used: true });
    finish(bill, {
      posted: lines.map((line, index) => ({ ...line, tax: shares[index], taken: line.tax ?? 0n, company: data.toCompany(line.amount, exchange) })),
      taxes, net: sum(lines.map(({ amount }) => amount)), total, exchange,
    });
    if (kind === 'bill' && bill.useDeposits) takeDeposits(billOf(id));
    // Rule 57: each bill that its lines name, in line order, with what these lines come to.
    if (kind !== 'credit' || total === 0n) return;
    for (const named of new Set(lines.flatMap(({ credits: of }) => (of ? [of.bill] : [])))) {
      const most = sum(lines.map((line, index) => (line.credits?.bill === named ? line.amount + shares[index] : 0n)));
      if (money.books.items.has(named)) money.match(named, id, { most });
    }
  };
  /** What a draft differs in as it stands now (rule 71). One that cannot be posted anyway shows nothing yet. */
  const differencesOf = (bill: StoredBill): Difference[] => {
    try {
      const { lines, differs } = bill.kind === 'credit' ? workOutCredit(bill) : workOutBill(bill);
      return [...differs, ...taxed(lines, bill.currency, bill.typedTaxes).beyond];
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return [];
    }
  };
  /** Rules 55 and 56. */
  const finish = (bill: StoredBill, result: Pick<StoredBill, 'posted' | 'taxes' | 'net' | 'total'> & { exchange: Exchange }) => {
    const { id, side, kind, partner, currency, date, due } = bill;
    const { total, exchange } = result;
    set(books, { turn: books.turn + 1 });
    put({ ...bill, ...result, company: data.toCompany(total, exchange), status: 'posted', turn: books.turn });
    if (kind === 'settled outside' || total === 0n) return;
    const amount = kind === 'credit' ? -total : total;
    money.addItem({ id, side, partner, currency, document: id, kind, date, due: amount > 0n ? due : null, order: null, reversed: false, amount, reference: side === 'purchase' ? bill.number : bill.reference });
  };

  /** Rule 67. */
  const takeDeposits = ({ id, posted }: StoredBill) => {
    const orders = [...new Set(posted.flatMap(({ goods }) => (goods && 'order' in goods ? [goods.order] : [])))];
    for (const order of orders) {
      const mine = posted.filter(({ goods }) => (goods === null ? orders.length === 1 : 'order' in goods && goods.order === order));
      let left = sum(mine.map(({ amount, tax }) => amount + tax));
      const deposits = [...money.books.items.values()].filter((item) => item.kind === 'deposit' && item.order === order && !item.reversed && money.open(item.id) < 0n)
        .sort((a, b) => compare(a.date, b.date) || compare(a.document, b.document));
      for (const deposit of deposits) {
        if (left <= 0n || !money.books.items.has(id)) break;
        left -= money.match(id, deposit.id, { most: left })?.amount ?? 0n;
      }
    }
  };

  /** Rule 59: a credit is not taken back when more would be billed than was delivered, what came back not taken off. */
  const checkBilledAgain = (credit: StoredBill, date: Day) => {
    for (const { goods, base } of credit.posted) {
      if (goods === null || !('order' in goods) || base === 0n) continue;
      const again = -billedBy(credit, goods);
      const day = daysOf(goods, date).find((one) => billedThrough(goods, one) + again > trade.moved(goods, one).delivered);
      if (day !== undefined) refuse(59, `More of ${say(goods)} would be billed than was delivered on ${day}`, { day });
    }
  };

  /** Rule 59. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]) => {
    allow(by, 'reverse a bill or payment');
    const bill = billOf(id);
    money.notTaken(as);
    if (bill.status !== 'posted') refuse(bill.status === 'reversed' ? 8 : 59, `${id} is ${bill.status}`);
    if (date < bill.date) refuse(59, `${date} is before ${id}, dated ${bill.date}`);
    money.checkDay(date);
    for (const { goods } of bill.posted) {
      if (goods && 'order' in goods && !['confirmed', 'closed'].includes(orderOf(goods.order).status)) refuse(30, `${goods.order} is ${orderOf(goods.order).status}`);
    }
    const naming = allBills().filter((one) => one.kind === 'credit' && one.posted.some((line) => line.credits?.bill === id));
    const credit = naming.find(({ status }) => status === 'posted');
    if (credit) refuse(59, `${credit.id} names ${id}: reverse it first`);
    // Until a credit is reversed it has taken from what is billed.
    const until = naming.find((one) => one.status === 'reversal' && one.date > date);
    if (until) refuse(59, `${until.reverses} held until ${until.date}`, { day: until.date });
    if (bill.posted.some(({ line }) => stock.costs.names(id, line, date))) refuse(76, `A cost entry names a line of ${id}`);
    const taken = bill.posted.find(({ credits: of }) => of && stock.costs.names(of.bill, of.line, date));
    if (taken) refuse(76, `A cost entry names line ${taken.credits!.line} of ${taken.credits!.bill}`);
    if (bill.side === 'sales' && bill.kind === 'credit') checkBilledAgain(bill, date);
    // It takes the rate of the original with it, whatever the list of rates says by now.
    set(books, { turn: books.turn + 1 });
    put({ ...bill, id: as, date, due: null, approval: null, status: 'reversal', reverses: id, turn: books.turn });
    set(bill, { status: 'reversed' });
    if (money.books.items.has(id)) money.takeBack([id], id, as, date);
  };

  // ---- What the app proposes ----

  /** Rule 36's way to write a quantity, for a goods line. */
  const written = (goods: Goods, quantity: bigint) => {
    if ('order' in goods) return trade.written(agreedOn(goods), quantity);
    const posted = postedOf(goods);
    return trade.written(
      { item: posted.item, unit: posted.unit!, quantity: String(posted.quantity), perUnit: parseDecimal(posted.baseUnitsPerUnit), ordered: parseDecimal(posted.baseQuantity)! }, quantity,
    );
  };
  /** Orders, movements and receipts stand for all their lines. In order of document number, as the app writes them: PO, SM, SO. */
  const goodsOf = (what: (string | Goods)[], side: Side): Goods[] => {
    const all = what.flatMap((one): Goods[] => {
      if (typeof one === 'string' && trade.documents.has(one)) return trade.documents.get(one)!.lines.map(({ order, orderLine }) => ({ order, line: orderLine }));
      if (typeof one !== 'string') return [one];
      if (trade.orders.has(one)) return orderOf(one).lines.map(({ line }) => ({ order: one, line }));
      return known(movements.get(one), `${one} to bill`).lines.map(({ line }) => ({ movement: one, line }));
    });
    const place = (goods: Goods) => ('order' in goods ? (side === 'sales' ? 1 : -1) : 0);
    const numberOf = (goods: Goods) => ('order' in goods ? String(orderOf(goods.order).number).padStart(9, '0') : goods.movement);
    return [...new Map(all.map((goods) => [nameOf(goods), goods])).values()]
      .sort((a, b) => place(a) - place(b) || compare(numberOf(a), numberOf(b)) || a.line - b.line);
  };
  /** What drafts of this kind hold of goods, as posting would take it now. */
  const heldBy = (kinds: Bill['kind'][], goods: Goods) => {
    const holding = allBills().filter(({ status, kind }) => status === 'draft' && kinds.includes(kind))
      .flatMap(({ id, lines, corrects }) => lines.filter((line) => isSame(line.goods, goods) && line.quantity !== null)
        .map((line) => ({ id, credits: line.credits, base: stock.baseOf({ item: line.item!, quantity: line.quantity!, unit: line.unit! }, holdsAsNamed(line, line.unit, corrects)) ?? 0n })));
    return { all: sum(holding.map(({ base }) => base)), holding };
  };

  /** Rule 218. */
  const isNotSettled = (goods: Goods) => {
    if (!('order' in goods)) return stock.quality.openFor(goods.movement, goods.line).length > 0;
    return [...trade.documents.values()].some(({ id, lines }) =>
      lines.some(({ order, orderLine, line }) => order === goods.order && orderLine === goods.line && stock.quality.openFor(id, line).length > 0));
  };

  /** Rule 69: which of the ticked receipts count, and what they brought and still keep of the lines of orders that are not ticked themselves. */
  const receiptsOf = (what: (string | Goods)[], side: Side) => {
    const isReceipt = (one: string | Goods): one is string => typeof one === 'string' && trade.documents.has(one);
    const passedOver: string[] = [];
    const counts: (string | Goods)[] = [];
    for (const one of new Set(what)) {
      const document = isReceipt(one) ? trade.documents.get(one)! : undefined;
      if (document && (side !== 'purchase' || document.side !== side)) throw new Error(`${one} is not a receipt`);
      const movement = side === 'purchase' && typeof one === 'string' ? movements.get(one) : undefined;
      if (document ? document.kind !== 'receipt' || document.status !== 'posted' : movement?.status === 'reversed') passedOver.push(one as string);
      else counts.push(one);
    }
    const whole = new Set(goodsOf(counts.filter((one) => !isReceipt(one)), side).map(nameOf));
    const kept = new Map<string, bigint>();
    for (const id of counts.filter(isReceipt)) {
      const back = [...trade.documents.values()].filter((one) => one.of === id && one.status === 'posted').flatMap(({ posted }) => posted);
      for (const { order, orderLine, line, base } of trade.documents.get(id)!.posted) {
        const name = nameOf({ order, line: orderLine });
        const keeps = base - sum(back.filter(({ returns }) => returns === line).map((one) => one.base));
        if (!whole.has(name)) kept.set(name, (kept.get(name) ?? 0n) + keeps);
      }
    }
    return { counts, kept, passedOver };
  };

  /** Rule 51, and *Settled Outside* beside it. The drafts are named `as-1`, `as-2` and so on. */
  const proposeBill = (side: Side, what: (string | Goods)[], as: string, by: PermissionSet[], kind: 'bill' | 'settled outside' = 'bill') => {
    allow(by, kind === 'bill' ? WRITE[side] : 'post an opening or settled outside');
    const drafts = new Set<string>();
    const passedOver: { order: string; line: number }[] = [];
    /** Rule 218: the lines of which something waits for inspection or is held. */
    const notSettled: Goods[] = [];
    /** `terms`: those of the orders on it, or of the partner where an order has none. */
    const made: { partner: string; currency: string; terms: Set<string | null>; lines: BillLine[] }[] = [];
    const receipts = receiptsOf(what, side);
    for (const goods of goodsOf(receipts.counts, side)) {
      if ('order' in goods) {
        const order = orderOf(goods.order);
        if (order.kind !== side) throw new Error(`${goods.order} is not on the ${side} side`);
        if (order.status !== 'confirmed' && order.status !== 'closed') {
          passedOver.push(goods);
          continue;
        }
        if (kind === 'bill' && order.isBeforeTax) refuse(53, `${goods.order} has to be confirmed again: it has no tax rates yet`);
      }
      const partner = partnerOn(goods);
      if (partner === undefined) continue;
      if (!('order' in goods) && movementLine(goods).movement.status !== 'posted') continue;
      const { all, holding } = heldBy(['bill', 'settled outside'], goods);
      const quantity = smaller(toBill(goods) - all, receipts.kept.get(nameOf(goods)) ?? toBill(goods));
      if (all > 0n) for (const { id } of holding) drafts.add(id);
      if (quantity <= 0n) continue;
      const currency = 'order' in goods ? orderOf(goods.order).currency : partnerOf(side, partner).currency ?? homeCurrency;
      const usualTerms = partnerOf(side, partner).terms ?? null;
      const terms = 'order' in goods ? orderOf(goods.order).terms ?? usualTerms : usualTerms;
      // One paper of a supplier may be for orders with different terms, so there they do not split drafts (rule 69).
      const splits = side === 'sales' && kind === 'bill';
      let draft = made.filter((one) => one.partner === partner && one.currency === currency && (!splits || one.terms.has(terms))).at(-1);
      if (!draft || draft.lines.length === MAX_LINES) made.push((draft = { partner, currency, terms: new Set(), lines: [] }));
      draft.terms.add(terms);
      draft.lines.push({ goods, ...written(goods, quantity) });
      if (side === 'purchase' && isNotSettled(goods)) notSettled.push(goods);
    }
    const ids = made.map(({ partner, currency, terms, lines }, index) => {
      const id = `${as}-${index + 1}`;
      saveBill({ id, side, kind, partner, currency, lines, ...(terms.size === 1 ? { terms: [...terms][0] } : {}) }, by);
      return id;
    });
    return {
      made: ids, ...(drafts.size > 0 ? { drafts: [...drafts] } : {}), ...(passedOver.length > 0 ? { passedOver } : {}),
      ...(receipts.passedOver.length > 0 ? { receiptsPassedOver: receipts.passedOver } : {}), ...(notSettled.length > 0 ? { notSettled } : {}),
    };
  };

  /** The lines of bills in force that bill the goods, the newest first: by the date of the bill, then its number, then that of the line (rule 58). */
  const billLinesOf = (goods: Goods) => allBills().filter((bill) => bill.status === 'posted' && bill.kind !== 'credit')
    .sort((a, b) => compare(b.date, a.date) || compare(b.id, a.id))
    .flatMap((bill) => bill.posted.filter((line) => isSame(line.goods, goods)).sort((a, b) => b.line - a.line).map((line) => ({ bill, line })));

  /** Rule 58: *Credit* on ticked orders, newest bill line first, or on one posted bill, for its goods alone. */
  const proposeCredit = (orders: string[] | StoredBill, as: string, by: PermissionSet[]) => {
    const ofBill = Array.isArray(orders) ? undefined : orders;
    const side = Array.isArray(orders) ? orderOf(orders[0]).kind : orders.side;
    allow(by, WRITE[side]);
    if (ofBill) checkCredited(ofBill);
    // Goods sold without an order are credited price only.
    const all = Array.isArray(orders) ? goodsOf(orders, side) : goodsOf(orders.posted.flatMap(({ goods }) => (goods && (side === 'purchase' || 'order' in goods) ? [goods] : [])), side);
    const passedOver: { order: string; line: number }[] = [];
    const deductions = new Set<string>();
    const drafts = new Set<string>();
    const made = new Map<string, { partner: string; currency: string; lines: BillLine[] }>();
    for (const goods of all) {
      if ('order' in goods && !['confirmed', 'closed'].includes(orderOf(goods.order).status)) {
        passedOver.push(goods);
        continue;
      }
      const { all: held, holding } = heldBy(['credit'], goods);
      for (const { id } of holding) drafts.add(id);
      let wanted = toCredit(goods) - held;
      for (const { bill, line } of billLinesOf(goods)) {
        if (ofBill && bill.id !== ofBill.id) continue;
        const { partner, currency } = bill;
        const ofLine = sum(holding.filter(({ credits }) => credits?.bill === bill.id && credits.line === line.line).map(({ base }) => base));
        const quantity = smaller(wanted, leftOf(bill, line).base - ofLine);
        if (quantity <= 0n) continue;
        wanted -= quantity;
        if (bill.posted.some(({ amount }) => amount < 0n)) deductions.add(bill.id);
        const draft = made.get(keyOf(partner, currency)) ?? { partner, currency, lines: [] };
        // In the unit of the bill where that comes out, so that both papers say the same: rule 36, with the line of the bill for that of the order.
        const { item, unit, perUnit, base } = line;
        const inUnit = trade.written({ item: item!, unit: unit!, quantity: line.quantity!, perUnit, ordered: base }, quantity);
        draft.lines.push({ credits: { bill: bill.id, line: line.line }, ...inUnit });
        made.set(keyOf(partner, currency), draft);
      }
    }
    const ids = [...made.values()].map(({ partner, currency, lines }, index) => {
      const id = `${as}-${index + 1}`;
      saveBill({ id, side, kind: 'credit', partner, currency, lines }, by);
      return id;
    });
    return { made: ids, ...(drafts.size > 0 ? { drafts: [...drafts] } : {}), ...(passedOver.length > 0 ? { passedOver } : {}), ...(deductions.size > 0 ? { deductions: [...deductions] } : {}) };
  };

  const checkCredited = ({ id, status, kind }: StoredBill) => {
    if (status !== 'posted' || kind === 'credit' || kind === 'opening') refuse(57, `${id} is ${status === 'posted' ? `of the kind ${kind}` : status}`);
  };
  /** Rule 58: *Credit* with *Price Only*: every line of a posted bill that has something left. The amounts are entered on the draft. */
  const proposePriceOnly = (bill: StoredBill, as: string, by: PermissionSet[]) => {
    const { id, side, partner, currency, posted } = bill;
    allow(by, WRITE[side]);
    checkCredited(bill);
    const lines = posted.filter((line) => leftOf(bill, line).amount > 0n).map(({ line }) => ({ credits: { bill: id, line } }));
    if (lines.length === 0) return { made: [] };
    saveBill({ id: `${as}-1`, side, kind: 'credit', partner, currency, lines }, by);
    return { made: [`${as}-1`] };
  };

  /** Rule 70: what of a bill has not come. What the receipts keep is laid on the bills posted first, each less what was credited on it (rule 74). */
  const notHereOf = (id: string) => {
    const missing = new Map<string, bigint>();
    for (const goods of new Map(billOf(id).posted.flatMap(({ goods }) => (goods && !isService(itemOn(goods)) ? [[nameOf(goods), goods] as const] : []))).values()) {
      let came = net(goods);
      const inTurn = allBills().filter((one) => one.status === 'posted' && one.kind !== 'credit').sort((a, b) => a.turn - b.turn);
      for (const { bill, line } of inTurn.flatMap((bill) => bill.posted.filter((line) => isSame(line.goods, goods)).map((line) => ({ bill, line })))) {
        const { base } = leftOf(bill, line);
        const here = smaller(came, base);
        came -= here;
        if (bill.id === id && base > here) missing.set(itemOn(goods), (missing.get(itemOn(goods)) ?? 0n) + base - here);
      }
    }
    return [...missing].map(([item, quantity]) => ({ bill: id, item, quantity: formatDecimal(quantity) }));
  };
  /** *Pay* on ticked payables: a draft for each supplier and currency that pays all that is open, less what is ticked below zero. None for a supplier whose payments are on hold (rule 95a). */
  const proposePayment = (ticked: string[], as: string, account: string, by: PermissionSet[]) => {
    allow(by, 'write a payment');
    const made = new Map<string, { partner: string; currency: string; items: string[] }>();
    for (const id of new Set(ticked)) {
      const { side, partner, currency } = money.itemOf(id);
      if (side !== 'purchase') throw new Error(`${id} is not a payable`);
      if (money.open(id) === 0n) continue;
      const draft = made.get(keyOf(partner, currency)) ?? { partner, currency, items: [] };
      draft.items.push(id);
      made.set(keyOf(partner, currency), draft);
    }
    const wanted = [...made.values()].filter(({ items }) => sum(items.map((id) => money.open(id))) > 0n);
    const [held, drafts] = [true, false].map((isHeld) => wanted.filter(({ partner }) => (approvals.holdOn(partner) !== null) === isHeld));
    const passedSuppliers = [...new Set(held.map(({ partner }) => partner))].map((supplier) => ({ supplier, reason: approvals.holdOn(supplier)!.reason }));
    const ids = drafts.map(({ partner, currency, items }, index) => {
      const id = `${as}-${index + 1}`;
      const lines = items.map((item) => ({ item, amount: formatDecimal(size(money.open(item))) }));
      money.savePayment({ id, kind: 'paid', partner, currency, account, amount: formatDecimal(sum(items.map((item) => money.open(item)))), lines }, by);
      return id;
    });
    const notHere = drafts.flatMap(({ items }) => items).filter((id) => books.bills.has(id)).flatMap(notHereOf);
    return { made: ids, ...(notHere.length > 0 ? { notHere } : {}), ...(passedSuppliers.length > 0 ? { passedSuppliers } : {}) };
  };

  // ---- Orders and credit ----

  /** Tax and total with tax of an order as it stands, or of a part of what was confirmed, as *Bill* would write it: `base` gives how much of a line, in the base unit. */
  const worth = ({ id, lines, currency }: StoredOrder, base?: (line: StoredOrder['lines'][number]) => bigint) => {
    const amounts = lines.map((one) => {
      const line = base === undefined ? one : trade.asConfirmed(one);
      return { amount: (base === undefined ? trade.amountOf(line, currency) : amountToBill({ order: id, line: one.line }, base(line), currency)) ?? 0n, taxRate: line.taxRate };
    });
    const { taxes, total } = taxed(amounts, currency);
    return { tax: sum(taxes.map(({ tax }) => tax)), total };
  };

  /**
   * Rule 85: the total of a sales order for an approval, as a Confirm now would leave the order. What a bill line in force still bills counts at
   * its own price and tax where *Bill* would give it a lower price or percentage; the rest of the line counts as the order has it.
   */
  const worthToApprove = ({ id, lines, currency }: StoredOrder) => {
    type Part = { over: bigint; by: bigint; taxRate: string | null };
    const percentOf = (rate: string | null) => (rate === null ? 0n : data.taxRateOf(rate).percent);
    const counted = lines.flatMap((line) => {
      const goods = { order: id, line: line.line };
      const usual = { amount: trade.amountOf(line, currency) ?? 0n, taxRate: line.taxRate };
      const holds = line.perUnit ?? perUnitOf(line.item, line.unit) ?? ONE;
      const dearer: (Part & { base: bigint })[] = [];
      for (const { bill, line: billLine } of billLinesOf(goods)) {
        const { base } = leftOf(bill, billLine);
        if (base <= 0n || billLine.price === null) continue;
        // In the unit of the bill line and with what that held when it was posted, because its price is for so much.
        const perUnit = billLine.perUnit!;
        const now = line.price === null ? 0n : billLine.unit === line.unit && perUnit === holds ? line.price : divide(line.price * perUnit, holds);
        const own = billLine.price * (HUNDRED - billLine.discount);
        if (now * (HUNDRED - line.discount) >= own && percentOf(line.taxRate) >= percentOf(billLine.taxRate)) continue;
        // All of a bill line is its quantity, also where what its unit holds was rounded.
        const [over, by] = base === billLine.base ? [parseDecimal(billLine.quantity!)! * own, ONE * HUNDRED] : [base * own, perUnit * HUNDRED];
        dearer.push({ base, over, by, taxRate: billLine.taxRate });
      }
      if (dearer.length === 0) return [usual];
      const rest = notBelowZero((stock.baseOf(line, line.perUnit ?? undefined) ?? 0n) - sum(dearer.map(({ base }) => base)));
      const parts: Part[] = [...dearer, { over: rest * (line.price ?? 0n) * (HUNDRED - line.discount), by: holds * HUNDRED, taxRate: line.taxRate }];
      const add = (some: Part[]) => some.reduce((all, { over, by }) => ({ over: all.over * by + over * all.by, by: all.by * by }), { over: 0n, by: 1n });
      // The parts are added up exactly and the line is rounded once. Where it has two rates, what rounding changes is on the last one.
      const rates = [...new Set(parts.filter(({ over }) => over > 0n).map(({ taxRate }) => taxRate))];
      const whole = add(parts);
      let left = divide(whole.over, whole.by, cent(currency));
      return rates.map((taxRate, index) => {
        const { over, by } = add(parts.filter((part) => part.taxRate === taxRate));
        const amount = index === rates.length - 1 ? left : divide(over, by, cent(currency));
        left -= amount;
        return { amount, taxRate };
      });
    });
    return taxed(counted, currency).total;
  };

  /**
   * What the bills ask, with tax, for goods of a line that are billed and not delivered (rule 85), newest bill line first. No more than is
   * open on the line: what came back for good is owed until it is credited.
   */
  const billedAhead = (goods: Goods, open: bigint, currency: string) => {
    let ahead = smaller(notBelowZero(billed(goods) - net(goods)), open);
    return sum(billLinesOf(goods).map(({ bill, line }) => {
      const left = leftOf(bill, line);
      const base = smaller(ahead, left.base);
      if (base <= 0n) return 0n;
      ahead -= base;
      const amount = divide(left.amount * base, left.base, cent(currency));
      return amount + taxPart(left, amount, currency);
    }));
  };
  /** Rule 85: everything that counts against the limit, in company currency at today's rate. Each currency is added up and converted once. */
  const exposure = (customer: string) => {
    const sums = new Map<string, bigint>();
    const add = (currency: string, amount: bigint) => sums.set(currency, (sums.get(currency) ?? 0n) + amount);
    for (const { id, side, partner, currency } of money.books.items.values()) if (side === 'sales' && partner === customer) add(currency, money.open(id));
    for (const order of trade.orders.values()) {
      if (order.kind !== 'sales' || order.partner !== customer) continue;
      const goodsOn = ({ line }: { line: number }) => ({ order: order.id, line });
      add(order.currency, worth(order, (line) => toBill(goodsOn(line))).total);
      if (order.status !== 'confirmed') continue;
      // Taxed apart from what is to bill, because it will be on another bill.
      add(order.currency, worth(order, (line) => trade.openOf(order, line)).total);
      add(order.currency, -sum(order.lines.map((line) => billedAhead(goodsOn(line), trade.openOf(order, line), order.currency))));
    }
    const currency = partnerOf('sales', customer).currency ?? homeCurrency;
    for (const { id, partner, reason, status, lines } of movements.values()) {
      if (partner !== customer || reason !== 'sale' || status !== 'posted') continue;
      // Taxed together, as an order is.
      add(currency, taxed(lines.map(({ line }) => {
        const goods = { movement: id, line };
        return { amount: amountOfPlain(goods, toBill(goods), { partner: customer, currency }), taxRate: taxRateFrom(goods, 'sales', customer) };
      }), currency).total);
    }
    return sum([...sums].map(([of, amount]) => {
      if (amount === 0n) return 0n;
      return data.toCompany(amount, data.exchangeOn(of, today()) ?? refuse(55, `There is no exchange rate for ${of} today`));
    }));
  };

  // ---- Deposits before goods (rules 61 and 61a) ----

  const depositFirst = { isOn: false };
  /** Rule 61: what an order asks for in advance, by its percentage and by what was confirmed, once something was (rule 32). `null` without a percentage. */
  const depositOf = (order: StoredOrder) => {
    if (order.deposit === null) return null;
    // An order confirmed before stage 3 kept no total: its lines still say what was confirmed.
    const confirmed = order.firstConfirmedAt === null ? order.lines : order.lines.filter(({ agreed }) => agreed !== null).map(trade.asConfirmed);
    return divide((order.confirmedTotal ?? worth({ ...order, lines: confirmed }).total) * parseDecimal(order.deposit)!, HUNDRED, cent(order.currency));
  };
  /** Rule 61a: of the deposits that name the order, what is still open and what bills of this order have used. */
  const collectedFor = (id: string) => {
    const isOfOrder = (document: string) => books.bills.get(document)?.posted.some(({ goods }) => goods !== null && 'order' in goods && goods.order === id) ?? false;
    const deposits = [...money.books.items.values()].filter((item) => item.kind === 'deposit' && item.side === 'sales' && item.order === id && !item.reversed);
    return sum(deposits.map((item) => -money.open(item.id) + sum(money.books.matches
      .filter(({ items, undone, reason }) => undone === null && reason === null && items.includes(item.id) && items.some((one) => isOfOrder(money.itemOf(one).document)))
      .map(({ amount }) => amount))));
  };
  const missingFor = (order: StoredOrder) => notBelowZero((order.askedDeposit ?? 0n) - collectedFor(order.id));
  const salesOrderOf = (id: string) => {
    const order = orderOf(id);
    return order.kind === 'sales' ? order : refuse(61, `${id} is not a sales order`);
  };

  Object.assign(billing, {
    billed, toCredit,
    depositOf: (order: string) => depositOf(orderOf(order)),
    totalOf: (order: string) => worth(orderOf(order)).total,
    checkDeposit: (id: string) => {
      const order = orderOf(id);
      if (!depositFirst.isOn || order.withoutDeposit !== null || missingFor(order) === 0n) return;
      refuse(61, `The deposit of ${id} is not in yet: the accounts manager lets it through`);
    },
    moreToCredit: (order: string, line: number, base: bigint, date: Day) => {
      const goods = { order, line };
      return daysOf(goods, date).find((day) => toCreditOn(goods, day, base) > toCreditOn(goods, day));
    },
    billedFrom: (goods: Goods, date: Day) => daysOf(goods, date).find((day) => billedThrough(goods, day) > 0n),
    names: (goods: Goods) => allBills().some(({ lines }) => lines.some((line) => isSame(line.goods, goods))),
    onHold: (customer: string) => credits.get(customer)?.onHold ?? false,
    totalToApprove: (order: string) => worthToApprove(orderOf(order)),
    confirmed: (order: string) => {
      for (const { taxRate } of orderOf(order).lines) if (taxRate !== null) data.taxRateOf(taxRate).used = true;
    },
    checkCredit: (id: string) => {
      const { partner } = orderOf(id);
      const { limit = null, onHold = false } = credits.get(partner) ?? {};
      if (onHold) refuse(85, `${partner} is on hold`);
      if (limit === null) return;
      const all = exposure(partner);
      if (all > limit) refuse(85, `${partner} would owe ${formatDecimal(all)}, above the limit of ${formatDecimal(limit)}`);
    },
  } satisfies Omit<typeof billing, 'installed' | 'checkTaxRate' | 'isTaxRateActive'>);

  /** Rule 67: deposits of orders that are over, or have nothing left to deliver or bill. */
  const depositsToGiveBack = (side: Side) => [...money.books.items.values()].filter((item) => {
    if (item.kind !== 'deposit' || item.side !== side || item.reversed || money.open(item.id) >= 0n) return false;
    const order = orderOf(item.order!);
    return order.status === 'closed' || order.status === 'cancelled' ||
      order.lines.every((line) => trade.openOf(order, line) === 0n && toBill({ order: order.id, line: line.line }) === 0n);
  }).map(({ id }) => ({ item: id, open: formatDecimal(money.open(id)) }));

  // ---- What is read ----

  const showLine = ({ price, discount, base, perUnit: _perUnit, held: _held, amount, tax, taken: _, company, ...line }: StoredBillLine & Partial<PostedBillLine>, sign = 1n) => ({
    ...line, price: price === null ? null : formatDecimal(price), discount: formatDecimal(discount),
    ...Object.fromEntries(Object.entries({ base, amount, tax, company }).flatMap(([name, value]) => (value === undefined ? [] : [[name, formatDecimal(sign * value)]]))) as
      { base?: string; amount?: string; tax?: string; company?: string },
  });
  /** What a draft and its lines come to as they stand, as far as that can be said. A line whose amount cannot be said is left out. */
  const workedSoFar = (bill: StoredBill) => {
    const { currency } = bill;
    const lefts = new Map<string, ReturnType<typeof leftOf>>();
    const lines = bill.lines.flatMap(({ goods, credits: of, item, quantity, unit, price, discount, typed, taxRate }) => {
      const typedAmount = typed === null ? null : parseDecimal(typed);
      if (of === null) {
        const amount = typedAmount ?? (quantity === null ? null : trade.amountOf({ quantity, price, discount }, currency));
        return amount === null ? [] : [{ goods, amount, taxRate }];
      }
      const named = billOf(of.bill);
      const key = keyOf(of.bill, String(of.line));
      const left = lefts.get(key) ?? leftOf(named, named.posted.find((one) => one.line === of.line)!);
      const base = item === null || quantity === null ? 0n : stock.baseOf({ item, quantity, unit: unit! }, holdsAsNamed({ goods, credits: of }, unit, bill.corrects)) ?? 0n;
      const amount = typedAmount ?? (base <= 0n || base > left.base ? null : divide(left.amount * base, left.base, cent(currency)));
      if (amount === null) return [];
      const tax = taxPart(left, amount, currency);
      lefts.set(key, { amount: left.amount - amount, base: left.base - base, tax: left.tax - tax });
      return [{ goods, amount, taxRate, tax }];
    });
    return { lines, ...taxed(lines, currency, bill.typedTaxes) };
  };
  const comesTo = (bill: StoredBill) => (bill.kind === 'opening' ? bill.opening : workedSoFar(bill).total);

  // ---- Rule 95 ----

  /** What the lines without goods come to, with their share of the tax. */
  const withoutGoods = (bill: StoredBill) => {
    const { lines, shares } = workedSoFar(bill);
    return sum(lines.map(({ goods, amount }, index) => (goods === null ? amount + shares[index] : 0n)));
  };
  /** What a supplier's bill asks to be let through. `null` for what nobody has to approve. */
  const askedOf = (bill: StoredBill): Asked | null => {
    const { id, side, kind, currency, date } = bill;
    if (side !== 'purchase' || kind !== 'bill' || approvals.amounts.bills === null) return null;
    return { id, against: 'bills', currency, date, amount: withoutGoods(bill), leftOver: 0n, advances: [], hold: null };
  };
  /**
   * What is to bill and what is open, less what is billed and not here, as the part that it is of the line's amount as last confirmed, with
   * one tax for all, less the open deposits.
   */
  money.advance.leftOn = (id) => {
    const order = orderOf(id);
    const { total } = taxed(order.lines.map((line) => {
      const goods = { order: id, line: line.line };
      const open = trade.openOf(order, line);
      const left = toBill(goods) + open - smaller(notBelowZero(billed(goods) - net(goods)), open);
      const agreed = trade.asConfirmed(line);
      const amount = trade.amountOf(agreed, order.currency);
      return { amount: amount === null || line.ordered === 0n ? 0n : divide(amount * left, line.ordered, cent(order.currency)), taxRate: agreed.taxRate };
    }), order.currency);
    const deposits = [...money.books.items.values()].filter((item) => item.kind === 'deposit' && item.order === id && !item.reversed);
    return notBelowZero(total + sum(deposits.map((item) => money.open(item.id))));
  };
  const { approve, page: billPage, takeBack: takeBillApprovalBack } = approvals.buttons(billOf, askedOf);

  const calls = {
    /** Creates a draft or replaces it with all its lines. */
    saveBill: (bill: Bill, by = ADMINISTRATOR) => act(() => saveBill(bill, by)),
    postBill: (id: string, by = ADMINISTRATOR) => approvals.postingOf(() => billOf(id), () => act(() => post(id, by))),
    reverseBill: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) => act(() => reverse(id, as, date ?? today(), by)),
    deleteBill: (id: string, by = ADMINISTRATOR) => act(() => {
      const { side, status } = billOf(id);
      allow(by, WRITE[side]);
      if (status !== 'draft') refuse(8, `${id} is already ${status}`);
      books.bills.delete(id);
    }),
    /** Rule 51, on orders, stock movements or single lines of them, and on the purchase side also on receipts (rule 69). */
    bill: (side: Side, what: (string | Goods)[], as: string, by = ADMINISTRATOR) => act(() => proposeBill(side, what, as, by)),
    /** *Settled Outside*, on the same (*Upgrading*). */
    settleOutside: (side: Side, what: (string | Goods)[], as: string, by = ADMINISTRATOR) => act(() => proposeBill(side, what, as, by, 'settled outside')),
    /**
     * The import of *opening* balances: an answer for each row. A row whose partner and number are on a draft changes that draft, another
     * makes one, named `as-1`, `as-2` and so on by the place of its row.
     */
    importOpening: (rows: Omit<Bill, 'id' | 'lines'>[], as: string, by = ADMINISTRATOR) => rows.map((row, index) => act(() => {
      const { side, partner, kind } = row;
      if (kind !== 'opening') refuse(60, `Only opening balances are imported, not a ${kind}`);
      const formerOf = (one: typeof row) => (one.side === 'purchase' ? one.number : one.reference)?.trim().toUpperCase();
      const former = formerOf(row);
      if (!former) refuse(60, 'The number that it had before is missing');
      if (!row.date) refuse(60, `${former} has no date`);
      const drafts = allBills().filter((one) => one.status === 'draft' && one.side === side && one.partner === partner && formerNumber(one) === former);
      if (rows.some((one) => one !== row && one.side === side && one.partner === partner && formerOf(one) === former)) refuse(60, `${former} is in another row too`);
      const ours = drafts.filter((one) => one.kind === 'opening');
      if (ours.length > 1) refuse(60, `${ours.map((one) => one.id).join(' and ')} have the number ${former}`);
      // The reference of an ordinary bill to a customer is often the number of the customer's own order.
      const other = side === 'purchase' ? drafts.find((one) => one.kind !== 'opening') : undefined;
      if (other) refuse(60, `${other.id} is a draft with the number ${former}, and no opening balance`);
      const id = ours[0]?.id ?? `${as}-${index + 1}`;
      saveBill({ ...row, id }, by);
      return { made: [id] };
    })),
    /** Rule 58, on orders of one side. */
    credit: (orders: string[], as: string, by = ADMINISTRATOR) => act(() => proposeCredit(orders, as, by)),
    /** The same on a posted bill, for its goods, or *price only* for all its lines, without an amount. */
    creditBill: (id: string, as: string, { priceOnly = false, by = ADMINISTRATOR }: { priceOnly?: boolean; by?: PermissionSet[] } = {}) =>
      act(() => (priceOnly ? proposePriceOnly : proposeCredit)(billOf(id), as, by)),
    /** *Pay* on open items of suppliers. `notHere`: the bills whose goods are not all here (rule 70). */
    pay: (items: string[], as: string, { account, by = ADMINISTRATOR }: { account: string; by?: PermissionSet[] }) => act(() => proposePayment(items, as, account, by)),
    /** The same on a posted bill. */
    payBill: (id: string, as: string, { account, by = ADMINISTRATOR }: { account: string; by?: PermissionSet[] }) => act(() => {
      allow(by, 'write a payment');
      const hold = approvals.holdOn(billOf(id).partner);
      if (billOf(id).side === 'purchase' && hold) refuse(95, `Payments to ${hold.supplier} are on hold: ${hold.reason}. A payment that is entered by hand waits for the accounts manager`);
      return proposePayment([id], as, account, by);
    }),
    /** Rule 95a: **Hold payments** to a supplier, with the reason, or another reason for the hold that there is. `null` takes the hold off. */
    holdPayments: (supplier: string, reason: string | null, by = ADMINISTRATOR) => act(() => {
      allow(by, 'hold payments to a supplier');
      partnerOf('purchase', supplier);
      approvals.setHold(supplier, reason);
    }),
    /** What the page of a supplier says of it. `null` when payments to them are not on hold. */
    paymentHold: (supplier: string) => approvals.holdOn(supplier),
    /** Rule 71, for the differences there are now. It is gone when the draft is saved again. */
    acceptDifference: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'accept a difference');
      const bill = billOf(id);
      if (bill.status !== 'draft') refuse(8, `${id} is already ${bill.status}`);
      set(bill, { accepted: differencesOf(bill) });
    }),
    /** Rule 95: the two amounts in Settings. */
    setApprovalAmounts: ({ payments, bills }: ApprovalAmounts, by = ADMINISTRATOR) => act(() => {
      allow(by, 'set the amounts for approvals');
      const [ofPayments, ofBills] = [payments, bills].map((value) => (value === null ? null : amountIn(homeCurrency, value, 95)));
      if ((ofPayments ?? 0n) < 0n || (ofBills ?? 0n) < 0n) refuse(95, 'The amounts are not below zero');
      set(approvals.amounts, { payments: ofPayments, bills: ofBills });
    }),
    /** Rule 95: *Approve* on a draft, which says `needsNone` where nobody has to, and *Take Approval Back*. */
    approveBill: approve,
    billPage,
    takeBillApprovalBack,
    /** Rule 54, on a posted bill. */
    changeDue: (id: string, due: Day, by = ADMINISTRATOR) => act(() => {
      allow(by, 'change a due date');
      const item = money.itemOf(id);
      if (item.due === null || item.reversed) refuse(54, `${id} has no due date to change`);
      if (item.kind === 'bill' && due < item.date) refuse(54, `${due} is before the bill date ${item.date}`);
      set(item, { due });
      set(billOf(id), { due });
    }),
    /** Rule 85. A limit of `null` is none. */
    setCredit: (customer: string, { limit = null, onHold = false }: { limit?: Decimal | null; onHold?: boolean }, by = ADMINISTRATOR) => act(() => {
      allow(by, 'set a credit limit');
      partnerOf('sales', customer);
      credits.set(customer, { limit: limit === null ? null : amountIn(homeCurrency, limit, 85), onHold });
    }),
    approveCredit: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'approve credit');
      stock.approval.checkFree(id);
      const order = orderOf(id);
      if (order.kind !== 'sales') throw new Error(`${id} is not a sales order`);
      if (order.status !== 'draft' && order.status !== 'confirmed') refuse(85, `${id} is ${order.status}`);
      // *Upgrading*: Confirm gives an order from before the tax the rates of a new one.
      const lines = order.lines.map((line) => (order.isBeforeTax && line.taxRate === null ? { ...line, taxRate: trade.findTaxRate(order.kind, order.partner, line.item) } : line));
      set(order, { approved: worthToApprove({ ...order, lines }) });
    }),
    /** Rule 85: from then on nobody has approved the order. */
    takeApprovalBack: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'take an approval back');
      stock.approval.checkFree(id);
      const order = orderOf(id);
      if (order.kind !== 'sales') throw new Error(`${id} is not a sales order`);
      if (order.status === 'cancelled') refuse(85, `${id} is cancelled`);
      if (order.approved === null) refuse(85, `${id} has no approval to take back`);
      set(order, { approved: null });
    }),

    /** Rule 61a: the switch *deliver only after the deposit* in Settings. */
    setDepositFirst: (isOn: boolean, by = ADMINISTRATOR) => act(() => {
      allow(by, 'deliver only after the deposit');
      set(depositFirst, { isOn });
    }),
    /** *Deliver without Deposit*, which says `depositIsIn` where it is, and writes nothing then. */
    deliverWithoutDeposit: (id: string, by = ADMINISTRATOR) => act((): Done | void => {
      allow(by, 'let an order through without its deposit');
      const order = salesOrderOf(id);
      if (!depositFirst.isOn) refuse(61, 'Nothing waits for a deposit');
      if (order.status !== 'confirmed') refuse(61, `${id} is ${order.status}`);
      if (!order.askedDeposit) refuse(61, `${id} asks for no deposit`);
      if (missingFor(order) === 0n) return { depositIsIn: true };
      set(order, { withoutDeposit: { by: [...by], at: now(), deposit: order.askedDeposit! } });
    }),
    /** *Ask for the Deposit Again*, in every state of the order. */
    askForDepositAgain: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'let an order through without its deposit');
      const order = salesOrderOf(id);
      if (order.withoutDeposit === null) refuse(61, `Nobody let ${id} through without its deposit`);
      set(order, { withoutDeposit: null });
    }),
    /**
     * What the page of an order says of its deposit, whether the switch is on or not: that of the last Confirm, and on a reopened order the one
     * that the page shows (`orderTotals`). `null` where that is none, and for whoever may not see it.
     */
    depositState: (id: string, by = ADMINISTRATOR) => {
      const order = orderOf(id);
      const asked = order.status === 'draft' && order.firstConfirmedAt !== null ? depositOf(order) : order.askedDeposit;
      if (order.kind !== 'sales' || !asked || !may(by, 'see whether a deposit is in')) return null;
      return {
        asked: formatDecimal(asked), missing: formatDecimal(notBelowZero(asked - collectedFor(id))),
        letThrough: order.withoutDeposit && { ...order.withoutDeposit, deposit: formatDecimal(order.withoutDeposit.deposit) },
      };
    },

    /**
     * A bill as it stands. Amounts and taxes are there once it is posted; a draft shows the total it comes to for now. A reversal has the
     * opposite amounts and base quantities.
     */
    showBill: (id: string) => {
      const sign = billOf(id).status === 'reversal' ? -1n : 1n;
      const { lines, posted, lastLine: _, typedTaxes: _typed, exchange, accepted, opening: _opening, net: before, total, company, taxes, turn: _turn, corrects: _corrects, approval, approvalState, ...head } = billOf(id);
      return {
        ...head, approval: approvals.show(approval),
        /** As of the last save of the draft. */
        approvalState: head.status === 'draft' ? approvalState : null,
        accepted: accepted !== null, net: formatDecimal(sign * before), total: formatDecimal(head.status === 'draft' ? comesTo(billOf(id)) : sign * total), company: formatDecimal(sign * company),
        /** The rate that it was posted with, exactly and as it was entered. */
        exchange: exchange === null ? null : `${exchange.digits}/${exchange.scale}`,
        rate: exchange === null ? null : String(exchange.buys),
        taxes: taxes.map(({ taxed: amount, tax, ...rate }) => ({ ...rate, taxed: formatDecimal(sign * amount), tax: formatDecimal(sign * tax) })),
        lines: head.status === 'draft' ? lines.map((line) => showLine(line)) : posted.map((line) => showLine(line, sign)),
      };
    },
    bills: () => [...books.bills.keys()],
    billed: (goods: Goods) => formatDecimal(billed(goods)),
    toBill: (goods: Goods) => formatDecimal(toBill(goods)),
    toCredit: (goods: Goods) => formatDecimal(toCredit(goods)),
    /** What is billed and has not come (rule 70). */
    billedNotHere: (goods: Goods) => formatDecimal(notBelowZero(billed(goods) - net(goods))),
    /** How far an order of either kind is billed: *all* once what was kept and what is still to come is (*Documents*). */
    howFarBilled: (id: string): 'nothing' | 'partly' | 'all' => {
      const order = orderOf(id);
      const goods = order.lines.map((line) => ({ line, of: { order: id, line: line.line } }));
      if (goods.every(({ of }) => billed(of) === 0n)) return 'nothing';
      return goods.every(({ line, of }) => billed(of) >= net(of) + trade.openOf(order, line)) ? 'all' : 'partly';
    },
    /** Tax and total with tax of an order as it stands, and its deposit (rules 53 and 61). */
    orderTotals: (id: string) => {
      const order = orderOf(id);
      const { tax, total } = worth(order);
      const deposit = depositOf(order);
      return { tax: formatDecimal(tax), total: formatDecimal(total), deposit: deposit === null ? null : formatDecimal(deposit) };
    },
    /** Rule 85: what counts against a customer's limit, in company currency. */
    exposure: (customer: string) => formatDecimal(exposure(customer)),
    depositsToGiveBack,
    /** Rule 85: what orders of customers on hold still have reserved. */
    heldOnHold: () => trade.allLines('sales').filter(({ order, line }) => line.reserved > 0n && (credits.get(order.partner)?.onHold ?? false))
      .map(({ order, line }) => ({ order: order.id, line: line.line, reserved: formatDecimal(line.reserved) })),
    mayRead: (side: Side, by: PermissionSet[]) => may(by, READ[side]),
  };
  /** In the order in which they were posted, those that are reversed and their reversals too. */
  const billFigures = (): BillFigures[] => allBills()
    .flatMap((bill) => (bill.status === 'draft' || bill.kind === 'opening' ? [] : [{ ...bill, kind: bill.kind }])).sort((a, b) => a.turn - b.turn)
    .map(({ id, side, kind, partner, date, exchange, reverses, posted }) => ({
      id, side, kind, partner, date, rate: exchange!, reverses, reversedBy: allBills().find((one) => one.reverses === id)?.id ?? null,
      lines: posted.map(({ line, goods, credits: named, quantity, category, forGoodsSentBack, base, amount, tax, taxRate }) => ({
        line, amount, tax, taxIsCost: side === 'purchase' && taxRate !== null && data.taxRateOf(taxRate).isCost, forGoodsSentBack,
        ...(goods === null ? {} : { goods }), ...(named === null ? {} : { credits: named }), ...(category === null ? {} : { category }),
        ...(goods === null || quantity === null ? {} : { quantity: base }),
      })),
    }));
  /** Rule 409: whether Reverse would go through on that day. Nothing of it stays. */
  const tryReverse = (id: string, date: Day, by: PermissionSet[]) => act(() => {
    reverse(id, `${id}, tried`, date, by);
    throw new Tried();
  });
  return { calls, inside: { tryReverse, put, askedOf, priceFrom, holdsAsNamed, dueBy, taxRateFrom, books, totalOf: (order: StoredOrder) => worth(order).total, billOf, allBills, net, billed, billedThrough, amountToBill, amountOfPlain, agreedOn, itemOn, partnerOn, billFigures } };
}
