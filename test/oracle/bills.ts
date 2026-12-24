/**
 * Bills and credits on both sides: rules 51 to 61, 67, 69 to 72 and 85 of docs/stages/03/design.md, written from the design alone. What
 * they leave open is in `money.ts`. ⛔ A card that writes posting code does not edit it.
 *
 * *Billed* is added up from the posted documents when it is asked for, as *delivered* is in `trade.ts`.
 */
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import { addDays, cent, type Exchange, type MoneyData } from './money-data';
import type { Owed, Side } from './money';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import { divide, share } from './sharing';
import { compare, keyOf, refuse, type Day, type Decimal, type Goods, type Stock } from './stock';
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
  /** Worked out from the terms when left out. */
  due?: Day;
  /** On when left out. */
  useDeposits?: boolean;
  /** The supplier's bill number and the total on the paper. */
  number?: string;
  paper?: Decimal;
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
  price: bigint | null;
  discount: bigint;
  taxRate: string | null;
  typed: string | null;
}
export interface PostedBillLine extends StoredBillLine {
  /** In the base unit; 0 without goods and for *price only*. */
  base: bigint;
  amount: bigint;
  /** The line's share of the tax of its rate. */
  tax: bigint;
  company: bigint;
}
export interface BillTax { rate: string; percent: string; taxed: bigint; tax: bigint }
interface StoredBill extends Required<Omit<Bill, 'lines' | 'amount' | 'taxes' | 'due' | 'paper' | 'number'>> {
  due: Day | null;
  number: string | null;
  paper: string | null;
  opening: bigint;
  typedTaxes: Record<string, Decimal>;
  lines: StoredBillLine[];
  lastLine: number;
  accepted: boolean;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses: string | null;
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

export function createBills(stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], money: Owed['inside'], { set, act }: Undo, homeCurrency: string) {
  const { allow, known, convert, itemOf, movements, billing } = stock;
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
    return parseDecimal(known(movement.postedLines?.find((one) => one.line === line.line), say(goods)).baseQuantity)!;
  };
  /** What a document in force adds to *billed*. */
  const billedBy = ({ kind, posted }: StoredBill, goods: Goods) =>
    sum(posted.filter((line) => isSame(line.goods, goods)).map(({ base }) => (kind === 'credit' ? -base : base)));
  const billed = (goods: Goods) => sum(allBills().filter(({ status }) => status === 'posted').map((bill) => billedBy(bill, goods)));
  /** The same from the documents dated through a day. */
  const billedThrough = (goods: Goods, through: Day) => sum(allBills().filter(({ status, date }) => status !== 'draft' && date <= through)
    .map((bill) => (bill.status === 'reversal' ? -billedBy(bill, goods) : billedBy(bill, goods))));
  const toBill = (goods: Goods) => (partnerOn(goods) === undefined ? 0n : notBelowZero(net(goods) - billed(goods)));
  /** Rule 58. */
  const toCredit = (goods: Goods) => {
    if (!('order' in goods)) return notBelowZero(billed(goods) - net(goods));
    const waiting = smaller(trade.moved(goods).toBeReplaced, trade.openOf(orderOf(goods.order), lineOf(goods)));
    return notBelowZero(billed(goods) - net(goods) - waiting);
  };

  // ---- Prices ----

  const perUnitOf = (item: string, unit: string) => (unit === itemOf(item).unit ? ONE : itemOf(item).units.get(unit) ?? null);
  /** How much the unit of an order line holds. A reopened order may have a new unit on a line, which Confirm fixes later. */
  const holdsOn = ({ item, unit, perUnit }: { item: string; unit: string; perUnit: bigint | null }) => perUnit ?? perUnitOf(item, unit)!;
  /** Rule 51: the order's price for the unit of the bill line. */
  const priceFrom = (goods: Goods, unit: string, { side, partner, currency, date }: Pick<StoredBill, 'side' | 'partner' | 'currency' | 'date'>) => {
    const item = itemOn(goods);
    if (!('order' in goods)) return trade.findPrice({ kind: side, partner, currency, date }, { item, unit, perUnit: null });
    const line = lineOf(goods);
    const perUnit = perUnitOf(item, unit);
    if (line.price === null || perUnit === null) return null;
    const ofOrder = holdsOn(line);
    return unit === line.unit && perUnit === ofOrder ? line.price : divide(line.price * perUnit, ofOrder);
  };
  const discountFrom = (goods: Goods) => ('order' in goods ? lineOf(goods).discount : 0n);
  const taxRateFrom = (goods: Goods, side: Side, partner: string) => ('order' in goods ? lineOf(goods).taxRate : trade.findTaxRate(side, partner, itemOn(goods)));

  // ---- Drafts ----

  /** Rule 54. */
  const dueBy = (date: Day, terms: string | null): Day => {
    if (terms === null) return date;
    const { days, fromMonthEnd = false } = data.termsOf(terms);
    const [year, month] = date.split('-').map(Number);
    return addDays(fromMonthEnd ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) : date, days);
  };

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
    const terms = given.terms !== undefined ? given.terms : before ? before.terms : usualTerms ?? null;
    const due = kind === 'credit' || kind === 'settled outside' ? null : given.due ?? dueBy(date, terms);
    if (kind === 'bill' && due! < date) refuse(54, `${due} is before the bill date ${date}`);
    if (!data.exchangeOn(currency, date)) refuse(55, `There is no exchange rate for ${currency} on ${date}`);
    if ((kind === 'opening') !== (given.amount !== undefined) || (kind === 'opening' && given.lines?.length)) throw new Error('An opening balance has an amount and no lines, and nothing else has');

    const head = { side, partner, currency, date };
    const { lines: numbered, lastLine } = stock.numbered(given.lines ?? [], before);
    const lines = numbered.map((line): StoredBillLine => {
      const old = before?.lines.find((one) => one.line === line.line);
      const common = { line: line.line, forGoodsSentBack: line.forGoodsSentBack ?? false, typed: line.amount === undefined ? null : String(line.amount) };
      const quantity = line.quantity === undefined ? null : formatDecimal(stock.limitDecimals(line.quantity, 1, 'The quantity'));
      if (line.credits) {
        if (kind !== 'credit' || line.goods || line.category) throw new Error('Only a line of a credit names the line of a bill, and that line alone');
        const wanted = line.credits;
        const bill = billOf(wanted.bill);
        const credited = known(bill.posted.find((one) => one.line === wanted.line), `line ${wanted.line} of ${wanted.bill}`);
        if (quantity === null && line.amount === undefined) throw new Error('A line of a credit has a quantity or an amount');
        if (side === 'sales' && quantity !== null && line.amount !== undefined) refuse(57, 'The amount follows from the quantity');
        const unit = quantity === null || credited.item === null ? null : line.unit ?? itemOf(credited.item).unit;
        if (unit !== null) stock.checkUnits([{ line: line.line, item: credited.item!, unit }], old?.unit ? [{ line: old.line, item: old.item!, unit: old.unit }] : []);
        return { ...common, goods: credited.goods, category: credited.category, credits: { ...wanted }, item: credited.item, quantity, unit, price: null, discount: 0n, taxRate: credited.taxRate };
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
        const taxRate = line.taxRate !== undefined ? line.taxRate : old?.taxRate ?? null;
        if (taxRate !== null) data.taxRateOf(taxRate);
        return { ...common, goods: null, category: line.category, credits: null, item: null, quantity: quantity ?? '1', unit: null, price: price ?? old?.price ?? null, discount: discount ?? old?.discount ?? 0n, taxRate };
      }
      const goods = line.goods!;
      if (kind === 'credit') refuse(57, 'A credit names the line of a bill, not goods');
      if ('order' in goods ? orderOf(goods.order).kind !== side : movementLine(goods).movement.reason !== (side === 'sales' ? 'sale' : 'purchase')) {
        throw new Error(`${say(goods)} is not on the ${side} side`);
      }
      const item = itemOn(goods);
      if (quantity === null) throw new Error('A goods line has a quantity');
      if (quantity.startsWith('-')) refuse(51, 'The quantity of a goods line is not below zero');
      const unit = line.unit ?? itemOf(item).unit;
      stock.checkUnits([{ line: line.line, item, unit }], old?.item ? [{ line: old.line, item: old.item, unit: old.unit! }] : []);
      const isKept = isSame(old?.goods ?? null, goods);
      const byOrder = side === 'sales' && 'order' in goods;
      if (byOrder && (price !== undefined || discount !== undefined || line.taxRate !== undefined)) refuse(51, 'Price, discount and tax rate are those of the order');
      const taxRate = line.taxRate !== undefined ? line.taxRate : isKept ? old!.taxRate : taxRateFrom(goods, side, partner);
      if (taxRate !== null) data.taxRateOf(taxRate);
      return {
        ...common, goods: { ...goods }, category: null, credits: null, item, quantity, unit,
        price: price ?? (isKept && old!.unit === unit ? old!.price : priceFrom(goods, unit, head)),
        discount: discount ?? (isKept ? old!.discount : discountFrom(goods)),
        taxRate,
      };
    });
    put({
      id, side, kind, partner, date, currency, terms, due, lines, lastLine,
      useDeposits: given.useDeposits ?? before?.useDeposits ?? true,
      number: given.number === undefined ? null : given.number.trim().toUpperCase(),
      paper: given.paper === undefined ? null : String(given.paper),
      opening: given.amount === undefined ? 0n : amountIn(currency, given.amount, 60),
      typedTaxes: { ...given.taxes },
      accepted: false, status: 'draft', reverses: null, posted: [], taxes: [], net: 0n, total: 0n, company: 0n, exchange: null, turn: 0,
    });
  };

  // ---- What a document comes to ----

  /** Rule 53: the tax of each rate, typed or worked out, and the share of every line in it. */
  const taxed = (lines: { amount: bigint; taxRate: string | null }[], currency: string, typed: Record<string, Decimal> = {}) => {
    const rates = [...new Set(lines.flatMap(({ taxRate }) => (taxRate === null ? [] : [taxRate])))];
    const shares = lines.map(() => 0n);
    const beyond: string[] = [];
    const taxes = rates.map((rate): BillTax => {
      const mine = lines.flatMap((line, index) => (line.taxRate === rate ? [index] : []));
      const amounts = mine.map((index) => lines[index].amount);
      const worked = data.taxOn(sum(amounts), rate, currency);
      const tax = typed[rate] === undefined ? worked : amountIn(currency, typed[rate], 69);
      const off = size(tax - worked);
      // Rule 69: up to five of the smallest units or 1 percent, whichever is more.
      if (off > 5n * cent(currency) && off * 100n > size(worked)) beyond.push(`the tax of ${rate}`);
      share(tax, amounts, cent(currency)).forEach((part, index) => (shares[mine[index]] = part));
      return { rate, percent: formatDecimal(data.taxRateOf(rate).percent), taxed: sum(amounts), tax };
    });
    const total = sum(lines.map(({ amount }) => amount)) + sum(taxes.map(({ tax }) => tax));
    return { taxes, shares, total, beyond };
  };

  /** What posted credits have left of a bill line. Without a day: now, those that are reversed left out. */
  const leftOf = (bill: StoredBill, line: PostedBillLine, through?: Day) => {
    const left = { amount: line.amount, base: line.base };
    for (const credit of allBills()) {
      if (credit.kind !== 'credit' || credit.status === 'draft') continue;
      if (through === undefined ? credit.status !== 'posted' : credit.date > through) continue;
      const sign = credit.status === 'reversal' ? 1n : -1n;
      for (const one of credit.posted) {
        if (one.credits?.bill !== bill.id || one.credits.line !== line.line) continue;
        left.amount += sign * one.amount;
        left.base += sign * one.base;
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
      if (kind === 'bill' && !order.taxed) refuse(53, `${goods.order} has to be confirmed again: it has no tax rates yet`);
    } else {
      const { movement } = movementLine(goods);
      if (movement.status !== 'posted') refuse(rule, `${goods.movement} is ${movement.status}`);
      if (movement.partner !== partner) refuse(rule, `${goods.movement} is of ${movement.partner ?? 'nobody'}`);
    }
  };

  /** The lines of a bill or of *settled outside* as they are posted, and what needs *Accept difference* (rule 71). */
  const workOutBill = (bill: StoredBill) => {
    const { kind, side, currency, partner, date } = bill;
    const differs: string[] = [];
    const asked = new Map<string, { goods: Goods; base: bigint; line: number }>();
    const lines = bill.lines.map((line) => {
      if (line.price === null && line.typed === null) refuse(27, `Line ${line.line} has no price`);
      const worked = trade.amountOf({ quantity: line.quantity!, price: line.price, discount: line.discount }, currency);
      const amount = line.typed === null ? worked! : amountIn(currency, line.typed, 69);
      if (line.goods === null) {
        if (parseDecimal(line.quantity!) === 0n) refuse(1, `Line ${line.line} has no quantity`);
        if (line.typed !== null && size(amount - worked!) > 5n * cent(currency)) differs.push(`the amount of line ${line.line}`);
        return { ...line, base: 0n, amount };
      }
      const { goods, unit } = line;
      checkBehind(goods, bill);
      const { base, perUnit } = convert({ item: line.item!, quantity: line.quantity!, unit: unit! });
      const all = asked.get(nameOf(goods)) ?? { goods, base: 0n, line: line.line };
      all.base += base;
      asked.set(nameOf(goods), all);
      if (side === 'sales' && 'order' in goods && line.typed === null) {
        const isOld = line.price !== priceFrom(goods, unit!, { side, partner, currency, date }) || line.discount !== discountFrom(goods);
        if (isOld || line.taxRate !== lineOf(goods).taxRate) refuse(52, `Line ${line.line} has an old price, discount or tax rate: delete it and press Bill again`, { billLine: line.line });
      }
      if (side === 'purchase' && kind === 'bill') {
        if (line.typed !== null && (worked === null || size(amount - worked) > 5n * cent(currency))) differs.push(`the amount of line ${line.line}`);
        if ('order' in goods) {
          const ordered = lineOf(goods);
          // After discount and per base unit, without rounding.
          const isDearer = ordered.price === null ||
            line.price! * (HUNDRED - line.discount) * ordered.perUnit! > ordered.price * (HUNDRED - ordered.discount) * perUnit;
          if (isDearer) differs.push(`the price of line ${line.line}`);
        }
      }
      return { ...line, base, amount };
    });
    for (const { goods, base, line } of asked.values()) {
      const already = billed(goods);
      if (side === 'sales') {
        const most = smaller(net(goods), net(goods, date)) - already;
        if (base > most) {
          const toBill = formatDecimal(notBelowZero(most));
          refuse(52, `${formatDecimal(base)} asked of ${say(goods)}, ${toBill} to bill`, { billLine: line, asked: formatDecimal(base), toBill });
        }
      } else if ('order' in goods ? !fitsOrder(goods, already + base) : already + base > net(goods)) differs.push(`the quantity of line ${line}`);
    }
    return { lines, differs };
  };
  /** Rule 35, for what is billed instead of received. */
  const fitsOrder = (goods: Extract<Goods, { order: string }>, base: bigint) => {
    const item = itemOf(itemOn(goods));
    const step = stock.stepOf(item);
    return base <= (lineOf(goods).ordered * (HUNDRED + parseDecimal(item.mayExceed ?? 0)!)) / HUNDRED / step * step;
  };

  /** Rules 57, 58 and 72. */
  const workOutCredit = (credit: StoredBill) => {
    const { side, currency, partner, date } = credit;
    const differs: string[] = [];
    const named = new Map<string, { bill: StoredBill; line: PostedBillLine; amount: bigint; base: bigint }>();
    const back = new Map<string, { goods: Goods; base: bigint }>();
    const lines = credit.lines.map((line) => {
      if (line.credits === null) {
        if (line.price === null) refuse(27, `Line ${line.line} has no price`);
        const amount = trade.amountOf({ quantity: line.quantity!, price: line.price, discount: line.discount }, currency)!;
        if (amount <= 0n) refuse(56, 'The amounts on a credit are above zero');
        return { ...line, base: 0n, amount };
      }
      const bill = billOf(line.credits.bill);
      const billLine = bill.posted.find((one) => one.line === line.credits!.line)!;
      if (bill.status !== 'posted' || bill.kind === 'credit') refuse(57, `${bill.id} is ${bill.status === 'posted' ? 'a credit' : bill.status}`);
      if (bill.side !== side || bill.partner !== partner || bill.currency !== currency) refuse(57, `${bill.id} is not a bill of ${partner} in ${currency}`);
      if (date < bill.date) refuse(57, `${date} is before ${bill.id}, dated ${bill.date}`);
      if (side === 'purchase' && stock.costs.names(bill.id, billLine.line, date)) refuse(76, `A cost entry names line ${billLine.line} of ${bill.id}`);
      if (billLine.goods) checkBehind(billLine.goods, credit);

      const key = keyOf(bill.id, String(billLine.line));
      const sofar = named.get(key) ?? { bill, line: billLine, amount: 0n, base: 0n };
      const now = leftOf(bill, billLine);
      const left = { amount: now.amount - sofar.amount, base: now.base - sofar.base };
      let [amount, base] = [0n, 0n];
      if (line.quantity === null) {
        amount = amountIn(currency, line.typed!, 57);
        if (amount <= 0n) refuse(56, 'The amounts on a credit are above zero');
      } else {
        if (billLine.goods === null) refuse(57, `Line ${billLine.line} of ${bill.id} has no goods to give back`);
        const goods = billLine.goods!;
        if (side === 'sales' && (isService(line.item!) || !('order' in goods))) refuse(58, 'A service, and goods sold without an order, are credited price only');
        base = convert({ item: line.item!, quantity: line.quantity, unit: line.unit! }).base;
        if (base > left.base) refuse(57, `${formatDecimal(base)} asked of line ${billLine.line} of ${bill.id}, ${formatDecimal(left.base)} left`);
        amount = line.typed === null ? divide(left.amount * base, left.base, cent(currency)) : amountIn(currency, line.typed, 69);
        if (amount < 0n) refuse(56, 'The amounts on a credit are not below zero');
        const sent = back.get(nameOf(goods)) ?? { goods, base: 0n };
        sent.base += base;
        back.set(nameOf(goods), sent);
      }
      if (amount > left.amount) refuse(57, `${formatDecimal(amount)} asked of line ${billLine.line} of ${bill.id}, ${formatDecimal(left.amount)} left`);
      sofar.amount += amount;
      sofar.base += base;
      named.set(key, sofar);
      return { ...line, base, amount };
    });
    // Enough is left on the credit's own date and on every later day.
    const days = [date, ...allBills().filter((one) => one.kind === 'credit' && one.status !== 'draft' && one.date > date).map((one) => one.date)];
    for (const { bill, line, amount, base } of named.values()) {
      for (const day of days) {
        const left = leftOf(bill, line, day);
        if (amount > left.amount || base > left.base) refuse(57, `Less of line ${line.line} of ${bill.id} is left on ${day}`, { day });
      }
    }
    for (const { goods, base } of back.values()) {
      const most = side === 'sales' ? toCredit(goods) : notBelowZero(billed(goods) - net(goods));
      if (base > most) refuse(side === 'sales' ? 58 : 72, `${formatDecimal(base)} asked of ${say(goods)}, ${formatDecimal(most)} to credit`);
    }
    return { lines, differs };
  };

  // ---- Posting ----

  const checkRole = ({ side, kind }: StoredBill, by: PermissionSet[]) =>
    allow(by, kind === 'opening' || kind === 'settled outside' ? 'post an opening or settled outside' : WRITE[side]);

  const isTaken = ({ id, side, kind, partner, number }: StoredBill) => allBills().some((one) =>
    one.id !== id && one.side === side && one.partner === partner && one.number === number && one.status === 'posted' && (one.kind === 'credit') === (kind === 'credit'));

  const post = (id: string, by: PermissionSet[]) => {
    const bill = billOf(id);
    const { side, kind, partner, currency, date } = bill;
    checkRole(bill, by);
    if (bill.status !== 'draft') refuse(8, `${id} is already ${bill.status}`);
    money.checkDay(date);
    const exchange = data.exchangeOn(currency, date) ?? refuse(55, `There is no exchange rate for ${currency} on ${date}`);
    if (kind === 'opening') {
      if (bill.opening === 0n) refuse(60, 'An opening balance is above or below zero');
      finish(bill, { posted: [], taxes: [], net: 0n, total: bill.opening, exchange });
      return;
    }
    if (bill.lines.length < 1 || bill.lines.length > MAX_LINES) refuse('document', `A bill is posted with 1 to ${MAX_LINES} lines, not ${bill.lines.length}`);
    const { lines, differs } = kind === 'credit' ? workOutCredit(bill) : workOutBill(bill);
    const { taxes, shares, total, beyond } = taxed(lines, currency, bill.typedTaxes);
    if (total < 0n) refuse(56, `The total is below zero: ${formatDecimal(total)}`);
    if (side === 'purchase' && kind !== 'settled outside') {
      if (!bill.number) refuse(69, "The supplier's number is missing");
      if (isTaken(bill)) refuse(69, `${partner} has a ${kind} ${bill.number} already`);
      if (bill.paper === null || parseDecimal(bill.paper) !== total) refuse(69, `The paper says ${bill.paper ?? 'nothing'}, the bill comes to ${formatDecimal(total)}`);
      const all = [...differs, ...beyond];
      if (all.length > 0 && !bill.accepted) refuse(71, `Somebody has to accept ${all.join(', ')}`);
    }
    for (const { rate } of taxes) set(data.taxRateOf(rate), { used: true });
    finish(bill, {
      posted: lines.map((line, index) => ({ ...line, tax: shares[index], company: data.toCompany(line.amount, exchange) })),
      taxes, net: sum(lines.map(({ amount }) => amount)), total, exchange,
    });
    if (kind === 'bill' && bill.useDeposits) takeDeposits(billOf(id));
    // Rule 57: with the bills its lines name, in line order.
    if (kind === 'credit') for (const line of lines) if (line.credits && total > 0n && money.books.items.has(line.credits.bill)) money.match(line.credits.bill, id);
  };
  /** Rules 55 and 56. */
  const finish = (bill: StoredBill, result: Pick<StoredBill, 'posted' | 'taxes' | 'net' | 'total'> & { exchange: Exchange }) => {
    const { id, side, kind, partner, currency, date, due } = bill;
    const { total, exchange } = result;
    set(books, { turn: books.turn + 1 });
    put({ ...bill, ...result, company: data.toCompany(total, exchange), status: 'posted', turn: books.turn });
    if (kind === 'settled outside' || total === 0n) return;
    const amount = kind === 'credit' ? -total : total;
    money.addItem({ id, side, partner, currency, document: id, kind, date, due: amount > 0n ? due : null, order: null, reversed: false, amount });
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

  /** Rule 59. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]) => {
    allow(by, 'reverse a bill or payment');
    const bill = billOf(id);
    money.notTaken(as);
    if (bill.status !== 'posted') refuse(bill.status === 'reversed' ? 8 : 59, `${id} is ${bill.status}`);
    if (date < bill.date) refuse(59, `${date} is before ${id}, dated ${bill.date}`);
    money.checkDay(date);
    const credit = allBills().find((one) => one.kind === 'credit' && one.status === 'posted' && one.posted.some((line) => line.credits?.bill === id));
    if (credit) refuse(59, `${credit.id} names ${id}: reverse it first`);
    if (bill.posted.some(({ line }) => stock.costs.names(id, line, date))) refuse(76, `A cost entry names a line of ${id}`);
    for (const { goods } of bill.posted) {
      if (goods && 'order' in goods && !['confirmed', 'closed'].includes(orderOf(goods.order).status)) refuse(30, `${goods.order} is ${orderOf(goods.order).status}`);
    }
    set(books, { turn: books.turn + 1 });
    put({ ...bill, id: as, date, due: null, status: 'reversal', reverses: id, turn: books.turn });
    set(bill, { status: 'reversed' });
    if (money.books.items.has(id)) money.takeBack([id], id, as, date);
  };

  // ---- What the app proposes ----

  /** Rule 36's way to write a quantity, for a goods line. */
  const written = (goods: Goods, quantity: bigint) => {
    if ('order' in goods) return trade.written(lineOf(goods), quantity);
    const { movement, line } = movementLine(goods);
    const posted = movement.postedLines!.find((one) => one.line === line.line)!;
    return trade.written(
      { item: posted.item, unit: posted.unit!, quantity: String(posted.quantity), perUnit: parseDecimal(posted.baseUnitsPerUnit), ordered: parseDecimal(posted.baseQuantity)! }, quantity,
    );
  };
  /** Orders and movements stand for all their lines. In order of document number, as the app writes them: PO, SM, SO. */
  const goodsOf = (what: (string | Goods)[], side: Side): Goods[] => {
    const all = what.flatMap((one): Goods[] => {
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
      .flatMap(({ id, lines }) => lines.filter((line) => isSame(line.goods, goods) && line.quantity !== null)
        .map((line) => ({ id, credits: line.credits, base: stock.baseOf({ item: line.item!, quantity: line.quantity!, unit: line.unit! }) ?? 0n })));
    return { all: sum(holding.map(({ base }) => base)), holding };
  };

  /** Rule 51. The drafts are named `as-1`, `as-2` and so on. */
  const proposeBill = (side: Side, what: (string | Goods)[], as: string, by: PermissionSet[]) => {
    allow(by, WRITE[side]);
    const drafts = new Set<string>();
    const passedOver: { order: string; line: number }[] = [];
    const made: { partner: string; currency: string; lines: BillLine[] }[] = [];
    for (const goods of goodsOf(what, side)) {
      if ('order' in goods) {
        const order = orderOf(goods.order);
        if (order.kind !== side) throw new Error(`${goods.order} is not on the ${side} side`);
        if (order.status !== 'confirmed' && order.status !== 'closed') {
          passedOver.push(goods);
          continue;
        }
        if (!order.taxed) refuse(53, `${goods.order} has to be confirmed again: it has no tax rates yet`);
      }
      const partner = partnerOn(goods);
      if (partner === undefined) continue;
      if (!('order' in goods) && movementLine(goods).movement.status !== 'posted') continue;
      const { all, holding } = heldBy(['bill', 'settled outside'], goods);
      const quantity = toBill(goods) - all;
      if (all > 0n) for (const { id } of holding) drafts.add(id);
      if (quantity <= 0n) continue;
      const currency = 'order' in goods ? orderOf(goods.order).currency : partnerOf(side, partner).currency ?? homeCurrency;
      let draft = made.filter((one) => one.partner === partner && one.currency === currency).at(-1);
      if (!draft || draft.lines.length === MAX_LINES) made.push((draft = { partner, currency, lines: [] }));
      draft.lines.push({ goods, ...written(goods, quantity) });
    }
    const ids = made.map(({ partner, currency, lines }, index) => {
      const id = `${as}-${index + 1}`;
      saveBill({ id, side, kind: 'bill', partner, currency, lines }, by);
      return id;
    });
    return { made: ids, ...(drafts.size > 0 ? { drafts: [...drafts] } : {}), ...(passedOver.length > 0 ? { passedOver } : {}) };
  };

  /** Rule 58: *Credit* on ticked orders, newest bill line first. */
  const proposeCredit = (orders: string[], as: string, by: PermissionSet[]) => {
    const side = orderOf(orders[0]).kind;
    allow(by, WRITE[side]);
    const passedOver: { order: string; line: number }[] = [];
    const made = new Map<string, { partner: string; currency: string; lines: BillLine[] }>();
    for (const goods of goodsOf(orders, side)) {
      const { partner, currency, status } = orderOf((goods as { order: string }).order);
      if (status !== 'confirmed' && status !== 'closed') {
        passedOver.push(goods as { order: string; line: number });
        continue;
      }
      const { all, holding } = heldBy(['credit'], goods);
      let wanted = toCredit(goods) - all;
      const billLines = allBills().filter((bill) => bill.status === 'posted' && bill.kind !== 'credit').sort((a, b) => b.turn - a.turn)
        .flatMap((bill) => bill.posted.filter((line) => isSame(line.goods, goods)).reverse().map((line) => ({ bill, line })));
      for (const { bill, line } of billLines) {
        const held = sum(holding.filter(({ credits }) => credits?.bill === bill.id && credits.line === line.line).map(({ base }) => base));
        const quantity = smaller(wanted, leftOf(bill, line).base - held);
        if (quantity <= 0n) continue;
        wanted -= quantity;
        const draft = made.get(keyOf(partner, currency)) ?? { partner, currency, lines: [] };
        draft.lines.push({ credits: { bill: bill.id, line: line.line }, quantity: formatDecimal(quantity) });
        made.set(keyOf(partner, currency), draft);
      }
    }
    const ids = [...made.values()].map(({ partner, currency, lines }, index) => {
      const id = `${as}-${index + 1}`;
      saveBill({ id, side, kind: 'credit', partner, currency, lines }, by);
      return id;
    });
    return { made: ids, ...(passedOver.length > 0 ? { passedOver } : {}) };
  };

  // ---- Orders and credit ----

  /** Tax and total with tax of an order, or of a part of it: `base` gives how much of a line, in the base unit. */
  const worth = ({ lines, currency }: StoredOrder, base?: (line: StoredOrder['lines'][number]) => bigint) => {
    const amounts = lines.map((line) => {
      const { price, discount, taxRate } = line;
      const exact = base === undefined ? trade.amountOf(line, currency)
        : price === null ? null : divide(base(line) * price * (HUNDRED - discount), holdsOn(line) * HUNDRED, cent(currency));
      return { amount: exact ?? 0n, taxRate };
    });
    const { taxes, total } = taxed(amounts, currency);
    return { tax: sum(taxes.map(({ tax }) => tax)), total };
  };

  /** Rule 85: everything that counts against the limit, in company currency at today's rate. */
  const exposure = (customer: string) => {
    const inCompany = (amount: bigint, currency: string) => {
      if (amount === 0n) return 0n;
      return data.toCompany(amount, data.exchangeOn(currency, today()) ?? refuse(55, `There is no exchange rate for ${currency} today`));
    };
    const currencies = [...new Set([...money.books.items.values()].filter(({ side, partner }) => side === 'sales' && partner === customer).map(({ currency }) => currency))];
    const owed = sum(currencies.map((currency) => inCompany(money.balance('sales', customer, currency), currency)));
    const ordered = [...trade.orders.values()].filter(({ kind, partner }) => kind === 'sales' && partner === customer).map((order) => inCompany(
      worth(order, (line) => toBill({ order: order.id, line: line.line }) + (order.status === 'confirmed' ? trade.openOf(order, line) : 0n)).total, order.currency,
    ));
    const currency = partnerOf('sales', customer).currency ?? homeCurrency;
    const plain = [...movements.values()].filter(({ partner, reason, status }) => partner === customer && reason === 'sale' && status === 'posted')
      .flatMap(({ id, lines }) => lines.map(({ line }): Goods => ({ movement: id, line })))
      .map((goods) => {
        const price = priceFrom(goods, itemOf(itemOn(goods)).unit, { side: 'sales', partner: customer, currency, date: today() }) ?? 0n;
        const amount = divide(toBill(goods) * price, ONE, cent(currency));
        return inCompany(taxed([{ amount, taxRate: taxRateFrom(goods, 'sales', customer) }], currency).total, currency);
      });
    return owed + sum(ordered) + sum(plain);
  };

  Object.assign(billing, {
    billed, toCredit,
    names: (goods: Goods) => allBills().some(({ lines }) => lines.some((line) => isSame(line.goods, goods))),
    onHold: (customer: string) => credits.get(customer)?.onHold ?? false,
    totalWithTax: (order: string) => worth(orderOf(order)).total,
    checkCredit: (id: string) => {
      const { partner } = orderOf(id);
      const { limit = null, onHold = false } = credits.get(partner) ?? {};
      if (onHold) refuse(85, `${partner} is on hold`);
      if (limit === null) return;
      const all = exposure(partner);
      if (all > limit) refuse(85, `${partner} would owe ${formatDecimal(all)}, above the limit of ${formatDecimal(limit)}`);
    },
  } satisfies Omit<typeof billing, 'installed'>);

  /** Rule 67: deposits of orders that are over, or have nothing left to deliver or bill. */
  const depositsToGiveBack = (side: Side) => [...money.books.items.values()].filter((item) => {
    if (item.kind !== 'deposit' || item.side !== side || item.reversed || money.open(item.id) >= 0n) return false;
    const order = orderOf(item.order!);
    return order.status === 'closed' || order.status === 'cancelled' ||
      order.lines.every((line) => trade.openOf(order, line) === 0n && toBill({ order: order.id, line: line.line }) === 0n);
  }).map(({ id }) => ({ item: id, open: formatDecimal(money.open(id)) }));

  // ---- What is read ----

  const showLine = ({ price, discount, base, amount, tax, company, ...line }: StoredBillLine & Partial<PostedBillLine>, sign = 1n) => ({
    ...line, price: price === null ? null : formatDecimal(price), discount: formatDecimal(discount),
    ...Object.fromEntries(Object.entries({ base, amount, tax, company }).flatMap(([name, value]) => (value === undefined ? [] : [[name, formatDecimal(sign * value)]]))) as
      { base?: string; amount?: string; tax?: string; company?: string },
  });
  const creditedNow = ({ item, quantity, unit, credits: { bill: id, line } }: { item: string | null; quantity: string; unit: string | null; credits: { bill: string; line: number } }, currency: string) => {
    const bill = billOf(id);
    const left = leftOf(bill, bill.posted.find((one) => one.line === line)!);
    const base = item === null ? null : stock.baseOf({ item, quantity, unit: unit! });
    return base === null || base <= 0n || left.base < base ? null : divide(left.amount * base, left.base, cent(currency));
  };
  /** What a draft comes to as it stands, as far as that can be said. */
  const comesTo = (bill: StoredBill) => {
    const lines = bill.lines.flatMap((line) => {
      const amount = line.typed !== null ? parseDecimal(line.typed) : line.quantity === null ? null
        : line.credits ? creditedNow({ ...line, credits: line.credits, quantity: line.quantity }, bill.currency) : trade.amountOf({ ...line, quantity: line.quantity }, bill.currency);
      return amount === null ? [] : [{ amount, taxRate: line.taxRate }];
    });
    return taxed(lines, bill.currency, bill.typedTaxes).total;
  };

  const calls = {
    /** Creates a draft or replaces it with all its lines. */
    saveBill: (bill: Bill, by = ADMINISTRATOR) => act(() => saveBill(bill, by)),
    postBill: (id: string, by = ADMINISTRATOR) => act(() => post(id, by)),
    reverseBill: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) => act(() => reverse(id, as, date ?? today(), by)),
    deleteBill: (id: string, by = ADMINISTRATOR) => act(() => {
      const { side, status } = billOf(id);
      allow(by, WRITE[side]);
      if (status !== 'draft') refuse(8, `${id} is already ${status}`);
      books.bills.delete(id);
    }),
    /** Rule 51, on orders, stock movements or single lines of them. */
    bill: (side: Side, what: (string | Goods)[], as: string, by = ADMINISTRATOR) => act(() => proposeBill(side, what, as, by)),
    /** Rule 58, on orders of one side. */
    credit: (orders: string[], as: string, by = ADMINISTRATOR) => act(() => proposeCredit(orders, as, by)),
    /** Rule 71. It is gone when the draft is saved again. */
    acceptDifference: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'accept a difference');
      const bill = billOf(id);
      if (bill.status !== 'draft') refuse(8, `${id} is already ${bill.status}`);
      set(bill, { accepted: true });
    }),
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
      const order = orderOf(id);
      if (order.kind !== 'sales') throw new Error(`${id} is not a sales order`);
      set(order, { approved: worth(order).total });
    }),

    /**
     * A bill as it stands. Amounts and taxes are there once it is posted; a draft shows the total it comes to for now. A reversal has the
     * opposite amounts and base quantities.
     */
    showBill: (id: string) => {
      const sign = billOf(id).status === 'reversal' ? -1n : 1n;
      const { lines, posted, lastLine: _, typedTaxes: _typed, exchange, opening: _opening, net: before, total, company, taxes, turn: _turn, ...head } = billOf(id);
      return {
        ...head, net: formatDecimal(sign * before), total: formatDecimal(head.status === 'draft' ? comesTo(billOf(id)) : sign * total), company: formatDecimal(sign * company),
        exchange: exchange === null ? null : `${exchange.digits}/${exchange.scale}`,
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
    /** Tax, total with tax and deposit of an order (rules 53 and 61). */
    orderTotals: (id: string) => {
      const order = orderOf(id);
      const { tax, total } = worth(order);
      const deposit = order.deposit === null ? null : divide(total * parseDecimal(order.deposit)!, HUNDRED, cent(order.currency));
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
        line, amount, tax, taxIsCost: taxRate !== null && data.taxRateOf(taxRate).isCost, forGoodsSentBack,
        ...(goods === null ? {} : { goods }), ...(named === null ? {} : { credits: named }), ...(category === null ? {} : { category }),
        ...(goods === null || quantity === null ? {} : { quantity: base }),
      })),
    }));
  return { calls, inside: { books, billOf, allBills, net, billed, billedThrough, priceFrom, holdsOn, itemOn, partnerOn, billFigures } };
}
