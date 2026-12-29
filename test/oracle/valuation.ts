/**
 * What every movement of goods was worth, from the documents dated through a day: rules 73 to 79 of docs/stages/03/design.md, and for
 * conversions rules 363 to 370 of docs/stages/07/design.md, written from the design alone. ⛔ A card that writes posting code does not edit it.
 *
 * It works everything out from the beginning each time and keeps nothing. The value ledger is the difference between one day and the
 * next, so what is worked out here for each day is also what the rows of the app must add up to (rule 73).
 */
import { parseDecimal, PLACES } from './decimal';
import type { BillFigures } from './bills';
import { fraction, knots, plus, solve, times, type Fraction } from './fractions';
import { addDays, cent, type Exchange, type MoneyData } from './money-data';
import { divide, share } from './sharing';
import { compare, isTransfer, keyOf, type Day, type Goods, type Stock } from './stock';
import type { Trade } from './trade';

type Row = Stock['inside']['ledger'][number];

type BillLineFigures = BillFigures['lines'][number];

/** What an order line is expected to cost from a day on. Without an amount or without a rate the line has no cost. */
export interface OrderCost { day: Day; amount: bigint | null; ordered: bigint; currency: string; confirmedOn: Day; rate: Exchange | null }
export interface CostEntryLine {
  document: string;
  line: number;
  /** *Set cost*: per base unit. *Added cost*: the line's share. */
  amount: bigint;
}
export interface PostedCostEntry { id: string; kind: 'added cost' | 'set cost'; date: Day; bill?: { bill: string; line: number }; lines: CostEntryLine[]; reversedOn?: Day }

/** One row of the stock ledger, valued. The first three are its rows of the kinds *price* and *added*, the last three of the kind *average*. */
export interface RowValue {
  final: bigint;
  expected: bigint;
  added: bigint;
  /** What came in at the average because it went back to the supplier or was reversed. */
  gone: bigint;
  /** What came in at the average because it has no cost of its own. */
  costless: bigint;
  /** Everything else at the average, and what comes back at what it had left at. */
  average: bigint;
  /** What a conversion brought in, in force or reversed since. */
  converted: bigint;
  /** How much of the row has no cost of its own, and whether only an exchange rate is missing. */
  costlessQuantity: bigint;
  wantsRate: boolean;
  /** It came in at zero because there was neither stock nor a last known cost. */
  hadNoAverage: boolean;
  /** Rule 77, of a row that takes back what came in before: what that came in at. */
  cameInAt?: bigint;
}
export const worthOf = (value: RowValue | undefined) =>
  value ? value.final + value.expected + value.added + value.gone + value.costless + value.average + value.converted : 0n;
interface Average { value: bigint; quantity: bigint }
export interface ItemState extends Average {
  /** The average of the last day on which there was any. */
  known: Average | null;
}
export interface Valuation {
  /** By position in the stock ledger, from 0. Transfers have none. */
  rows: Map<number, RowValue>;
  items: Map<string, ItemState>;
  billedNotHere: bigint;
  /** Rule 74: what lines still cost although all their quantity is credited. It is on no value row and not *billed, not here*. */
  creditedShort: { bill: string; line: number; amount: bigint }[];
  /** Rule 365: the conversions of empty rings. */
  costNotKnown: Set<string>;
}
/** A posted conversion, or the reversal of one, as the valuation looks at it. */
export interface ConvertedLines { how: 'quantity' | 'typed shares'; lines: { line: number; side: 'out' | 'in'; share: bigint | null }[] }

export interface Sources {
  stock: Stock['inside'];
  trade: Trade['inside'];
  data: MoneyData['inside'];
  /** In the order they were posted, reversed ones and reversals too. */
  bills: () => BillFigures[];
  entries: PostedCostEntry[];
  /** By order line, oldest first. */
  orderCosts: Map<string, OrderCost[]>;
  homeCurrency: string;
  /** Stage 4: the work order that an issue, a return, a report or the reversal of one is for. */
  workOrderOf: (document: string) => string | undefined;
  /** Part 7D. */
  conversionOf: (document: string) => ConvertedLines | undefined;
}

const ONE = 10n ** BigInt(PLACES);
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
export const goodsKey = (goods: Goods) => ('order' in goods ? keyOf('order', goods.order, String(goods.line)) : keyOf('movement', goods.movement, String(goods.line)));
const NOTHING: RowValue = { final: 0n, expected: 0n, added: 0n, gone: 0n, costless: 0n, average: 0n, converted: 0n, costlessQuantity: 0n, wantsRate: false, hadNoAverage: false };

export function createValuation({ stock, trade, data: { toCompany }, bills, entries, orderCosts, homeCurrency, workOrderOf, conversionOf }: Sources) {
  const step = cent(homeCurrency);
  const { ledger, movements } = stock;
  const { documents } = trade;

  // ---- Which row belongs to which ----

  /** The rows that reverse a row or bring back some of what it moved. Worked out once for each ledger length. */
  let known: { length: number; reversedBy: Map<number, number>; returned: Map<number, number[]>; rowOf: Map<string, number> } | undefined;
  const links = () => {
    if (known?.length === ledger.length) return known;
    const reversedBy = new Map<number, number>();
    const returned = new Map<number, number[]>();
    const rowOf = new Map<string, number>();
    ledger.forEach((row, index) => {
      if (row.reverses !== null) return void reversedBy.set(row.reverses - 1, index);
      if (isTransfer(row)) return;
      rowOf.set(keyOf(row.document, String(row.line)), index);
      const document = documents.get(row.document);
      if (document?.kind !== 'return') return;
      const { returns } = document.lines.find(({ line }) => line === row.line)!;
      const original = rowOf.get(keyOf(document.of!, String(returns)))!;
      returned.set(original, [...(returned.get(original) ?? []), index]);
    });
    return (known = { length: ledger.length, reversedBy, returned, rowOf });
  };
  const rowOf = (document: string, line: number) => links().rowOf.get(keyOf(document, String(line)));
  const isReversed = (index: number, day: Day) => {
    const by = links().reversedBy.get(index);
    return by !== undefined && ledger[by].date <= day;
  };
  /** Rule 74: what a receipt line keeps of its quantity. */
  const keeps = (index: number, day: Day) => {
    if (isReversed(index, day)) return 0n;
    const back = (links().returned.get(index) ?? []).filter((one) => ledger[one].date <= day && !isReversed(one, day));
    return ledger[index].quantity + sum(back.map((one) => ledger[one].quantity));
  };
  /** The order line that a row of a receipt or delivery is for. */
  const orderLineOf = ({ document, line }: Row) => {
    const found = documents.get(document)?.lines.find((one) => one.line === line);
    return found && { order: found.order, line: found.orderLine };
  };

  /** Rule 129: goods that a return brings back from a work order. What it gets them from is known by order, item and batch. */
  const isMaterialBack = ({ quantity, reason, reverses, document }: Row) => quantity > 0n && reason === 'brought back' && reverses === null && workOrderOf(document) !== undefined;
  const usedBy = ({ document, item, batch }: Row) => JSON.stringify([workOrderOf(document), item, batch]);

  /** The item of a goods line. */
  const itemOn = (goods: Goods) => ('order' in goods ? trade.lineOf(goods).item
    : stock.known(movements.get(goods.movement)?.lines.find(({ line }) => line === goods.line), `line ${goods.line} of ${goods.movement}`).item);
  const isStock = (goods: Goods) => stock.itemOf(itemOn(goods)).kind !== 'service';

  // ---- Bills ----

  const reversalDay = ({ reversedBy }: BillFigures) => (reversedBy === null ? undefined : bills().find(({ id }) => id === reversedBy)!.date);
  /** Posted, and neither reversed by that day nor itself a reversal. */
  const billsInForce = (day: Day, side: BillFigures['side']) => bills().filter((bill) => {
    if (bill.side !== side || bill.reverses !== null || bill.date > day) return false;
    const until = reversalDay(bill);
    return until === undefined || until > day;
  });

  /** `before`: what the line cost before any credit. */
  interface BillCost { quantity: bigint; cost: bigint; before: bigint; bill: BillFigures; line: BillLineFigures; rateDifference: bigint; creditedForGoodsSentBack: bigint }
  /** Rule 74: the lines that bill goods, each with what its credits left of its quantity and cost. */
  const billCosts = (day: Day, side: BillFigures['side'] = 'purchase'): BillCost[] => {
    const inForce = billsInForce(day, side);
    const credits = inForce.filter(({ kind }) => kind === 'credit').flatMap((credit) => credit.lines.map((line) => ({ credit, line })));
    return inForce.filter(({ kind }) => kind !== 'credit').flatMap((bill) => bill.lines.map((line) => {
      const cost = (of: BillFigures, { amount, tax, taxIsCost }: BillLineFigures) => toCompany(amount, of.rate) + (taxIsCost ? toCompany(tax, of.rate) : 0n);
      const found: BillCost = { quantity: line.quantity ?? 0n, cost: 0n, before: cost(bill, line), bill, line, rateDifference: 0n, creditedForGoodsSentBack: 0n };
      let [open, net, tax] = [line.amount, toCompany(line.amount, bill.rate), line.taxIsCost ? toCompany(line.tax, bill.rate) : 0n];
      for (const { credit, line: back } of credits) {
        if (back.credits?.bill !== bill.id || back.credits.line !== line.line) continue;
        if (back.forGoodsSentBack) {
          found.creditedForGoodsSentBack += cost(credit, back);
          continue;
        }
        const part = (left: bigint) => (open === 0n ? 0n : divide(left * back.amount, open, step));
        const [netPart, taxPart] = [part(net), part(tax)];
        net -= netPart;
        tax -= taxPart;
        open -= back.amount;
        found.quantity -= back.quantity ?? 0n;
        found.rateDifference += netPart + taxPart - cost(credit, back);
      }
      found.cost = net + tax;
      return found;
    }));
  };

  /** Rule 74: lays the bills of a goods line on what its receipt lines keep. */
  const lay = (costs: BillCost[], goods: Goods, kept: bigint[]) => {
    const key = goodsKey(goods);
    const open = [...kept];
    const final = kept.map(() => 0n);
    let notHere = 0n;
    for (const { quantity, cost, line } of costs) {
      if (!line.goods || goodsKey(line.goods) !== key) continue;
      const parts: { at: number | null; quantity: bigint }[] = [];
      let left = quantity;
      open.forEach((room, at) => {
        const part = smaller(room, left);
        if (part <= 0n) return;
        parts.push({ at, quantity: part });
        open[at] -= part;
        left -= part;
      });
      if (left > 0n) parts.push({ at: null, quantity: left });
      share(cost, parts.map((part) => part.quantity), step).forEach((amount, index) => {
        const { at } = parts[index];
        if (at === null) notHere += amount;
        else final[at] += amount;
      });
    }
    return { final, open, notHere };
  };

  // ---- What came in with a cost of its own ----

  const entriesInForce = (day: Day, kind: PostedCostEntry['kind']) =>
    entries.filter((entry) => entry.kind === kind && entry.date <= day && (entry.reversedOn === undefined || entry.reversedOn > day));
  /** Rule 75: the cost that was set for a line. Of several the one with the latest date, and of one day the one posted last. */
  const setCost = (day: Day, document: string, line: number) => entriesInForce(day, 'set cost')
    .flatMap((entry) => entry.lines.filter((one) => one.document === document && one.line === line).map(({ amount }) => ({ date: entry.date, amount })))
    .sort((a, b) => compare(a.date, b.date)).at(-1)?.amount;
  /** The cost set for a line, for the part of what it keeps that is not billed. */
  const atSetCost = (open: bigint, kept: bigint, set: bigint) => divide(divide(kept * set, ONE, step) * open, kept, step);
  const orderCost = (day: Day, order: string, line: number) => {
    const found = orderCosts.get(keyOf(order, String(line))) ?? [];
    return found.filter((one) => one.day <= day).at(-1) ?? found[0];
  };

  /** Rule 74: what receipt lines of an order line are worth that keep so much, and whether the order line has a price and a rate for it. */
  const costOnOrder = (day: Day, costs: BillCost[], goods: Goods & { order: string }, kept: bigint[]) => {
    const { final, open, notHere } = lay(costs, goods, kept);
    const expected = open.map(() => 0n);
    const cost = orderCost(day, goods.order, goods.line);
    const hasPrice = cost !== undefined && cost.amount !== null && cost.ordered > 0n;
    const hasCost = hasPrice && cost.rate !== null;
    const all = sum(open);
    if (hasCost && all > 0n) {
      const whole = divide(cost.amount! * all * cost.rate!.scale, cost.ordered * cost.rate!.digits, step);
      const named = open.flatMap((quantity, at) => (quantity > 0n ? [at] : []));
      share(whole, named.map((at) => open[at]), step).forEach((amount, index) => (expected[named[index]] = amount));
    }
    return { final, expected, open, notHere, hasPrice, hasCost };
  };

  /** Rules 74 to 76: the parts of every row that brought goods in and has a cost of its own, and what has none. */
  const priced = (day: Day) => {
    const values = new Map<number, RowValue>();
    const costs = billCosts(day);
    let billedNotHere = 0n;
    const receiptsOf = new Map<string, { goods: Goods & { order: string }; rows: number[] }>();
    const rowsThrough = ledger.flatMap((row, index) => (row.date <= day && row.quantity > 0n && row.reverses === null && !isTransfer(row) ? [index] : []));

    for (const index of rowsThrough) {
      const row = ledger[index];
      const document = documents.get(row.document);
      if (document?.kind === 'return' || isMaterialBack(row)) continue;
      if (conversionOf(row.document)) {
        values.set(index, { ...NOTHING });
        continue;
      }
      if (document) {
        const goods = orderLineOf(row)!;
        const found = receiptsOf.get(goodsKey(goods)) ?? { goods, rows: [] };
        found.rows.push(index);
        receiptsOf.set(goodsKey(goods), found);
        continue;
      }
      // A receipt of stage 1, or goods found in a count.
      const value = { ...NOTHING };
      values.set(index, value);
      const movement = movements.get(row.document);
      const isPurchase = row.reason === 'purchase';
      const kept = isReversed(index, day) ? 0n : row.quantity;
      const { final: [final], open: [open], notHere } = isPurchase
        ? lay(costs, { movement: row.document, line: row.line }, [kept]) : { final: [0n], open: [kept], notHere: 0n };
      billedNotHere += notHere;
      value.final = final;
      if (open === 0n) continue;
      const line = movement?.lines.find((one) => one.line === row.line);
      const set = setCost(day, row.document, row.line);
      let own: bigint | undefined;
      if (set !== undefined) own = atSetCost(open, kept, set);
      else if (line?.unitCost !== undefined) {
        const whole = divide(parseDecimal(line.quantity)! * parseDecimal(line.unitCost)!, ONE, step);
        own = divide(whole * open, row.quantity, step);
      }
      if (own === undefined) value.costlessQuantity = open;
      else if (isPurchase && movement!.partner !== undefined) value.expected = own;
      else value.final += own;
    }

    // Bills may name order lines of which nothing has come.
    for (const { line: { goods } } of costs) {
      if (goods && 'order' in goods && isStock(goods) && !receiptsOf.has(goodsKey(goods))) receiptsOf.set(goodsKey(goods), { goods, rows: [] });
    }
    // The bill of a plain line may be dated before its receipt: until then the goods are not here (rules 73 and 75).
    const toCome = new Map(costs.flatMap(({ line: { goods } }) =>
      (goods && 'movement' in goods && isStock(goods) && ledger[rowOf(goods.movement, goods.line)!].date > day ? [[goodsKey(goods), goods] as const] : [])));
    for (const goods of toCome.values()) billedNotHere += lay(costs, goods, []).notHere;
    for (const { goods, rows } of receiptsOf.values()) {
      const kept = rows.map((index) => keeps(index, day));
      const { final, expected, open, notHere, hasPrice, hasCost } = costOnOrder(day, costs, goods, kept);
      billedNotHere += notHere;
      rows.forEach((index, at) => {
        const value = { ...NOTHING, final: final[at], expected: expected[at] };
        values.set(index, value);
        if (open[at] === 0n || hasCost) return;
        const { document, line } = ledger[index];
        const set = hasPrice ? undefined : setCost(day, document, line);
        if (set !== undefined) value.expected = atSetCost(open[at], kept[at], set);
        else Object.assign(value, { costlessQuantity: open[at], wantsRate: hasPrice });
      });
    }

    // Rule 76: in full with what the line keeps, and gone when it keeps nothing.
    for (const { document, line, amount } of entriesInForce(day, 'added cost').flatMap(({ lines }) => lines)) {
      const index = rowOf(document, line)!;
      const value = values.get(index);
      if (value && keeps(index, day) > 0n) value.added += amount;
    }
    const creditedShort = costs.filter(({ line: { goods }, quantity, cost }) => goods && isStock(goods) && quantity === 0n && cost !== 0n)
      .map(({ bill, line, cost }) => ({ bill: bill.id, line: line.line, amount: cost }));
    return { values, billedNotHere, creditedShort };
  };

  // ---- The average ----

  /**
   * Rule 79: what comes back on a later day gets its share of what the row had left at, by date and within a day in the order of
   * posting. What came back on the day it had left is at that day's average, which comes off first. A return that is reversed takes no
   * part from the day of its reversal on.
   */
  const broughtBack = (original: number, values: Map<number, RowValue>, day: Day) => {
    const { reversedBy, returned } = links();
    const { quantity: gone, date: leftOn } = ledger[original];
    const inForce = [...(returned.get(original) ?? []).filter((index) => !isReversed(index, day)), reversedBy.get(original) ?? []].flat()
      .filter((index) => ledger[index].date <= day);
    const [sameDay, later] = [inForce.filter((index) => ledger[index].date === leftOn), inForce.filter((index) => ledger[index].date > leftOn)];
    const quantities = (rows: number[]) => rows.map((index) => ledger[index].quantity);
    const worth = -worthOf(values.get(original)) - sum(sameDay.map((index) => worthOf(values.get(index))));
    const parts = later.sort((a, b) => compare(ledger[a].date, ledger[b].date) || a - b);
    const rest = -gone - sum(quantities(sameDay)) - sum(quantities(parts));
    if (rest < 0n) throw new Error(`More came back than row ${original + 1} had moved`);
    const amounts = share(worth < 0n ? 0n : worth, [...quantities(parts), rest], step);
    return new Map(parts.map((index, at) => [index, amounts[at]]));
  };
  /** The row that these goods had left with, for goods that come back by a return or a reversal. */
  const leftWith = (index: number): number | undefined => {
    const row = ledger[index];
    if (row.reverses !== null) return row.reverses - 1;
    const document = documents.get(row.document);
    return document?.kind === 'return' ? rowOf(document.of!, document.lines.find(({ line }) => line === row.line)!.returns!) : undefined;
  };

  /**
   * Rule 77, *What goes back*: the row that brought in what leaves here, for a return to a supplier that names its receipt and is not
   * reversed, and for the reversal of whatever brought goods in.
   */
  const cameInWith = (index: number, day: Day): number | undefined => {
    if (ledger[index].quantity >= 0n || (ledger[index].reverses === null && isReversed(index, day))) return undefined;
    const original = leftWith(index);
    // Rule 370: what a conversion brought is taken out at the average.
    return original === undefined || conversionOf(ledger[original].document) ? undefined : original;
  };
  /**
   * What each row through the day that takes something back of this one leaves at: by date and within a day in the order of posting they
   * share what the second step of rule 78 gave the goods that went back.
   */
  const wentBack = (original: number, values: Map<number, RowValue>, day: Day) => {
    const { reversedBy, returned } = links();
    const rows = [...(returned.get(original) ?? []), reversedBy.get(original) ?? []].flat()
      .filter((index) => ledger[index].date <= day && cameInWith(index, day) === original)
      .sort((a, b) => compare(ledger[a].date, ledger[b].date) || a - b);
    const { gone, average } = values.get(original)!;
    const amounts = share(gone + average, rows.map((index) => -ledger[index].quantity), step);
    return new Map(rows.map((index, at) => [index, amounts[at]]));
  };

  // ---- Conversions ----

  /** A conversion in force, by the positions of its rows in the ledger. `weights`: how its in lines share. */
  interface Conversion { document: string; date: Day; out: number[]; in: number[]; weights: bigint[] }
  /** Those that no reversal dated through `day` has taken back. */
  const conversionsThrough = (day: Day): Conversion[] => {
    const rows = new Map<string, number[]>();
    ledger.forEach((row, index) => {
      if (row.date <= day && row.reverses === null && conversionOf(row.document) && !isReversed(index, day)) rows.set(row.document, [...(rows.get(row.document) ?? []), index]);
    });
    return [...rows].map(([document, indices]) => {
      const { how, lines } = conversionOf(document)!;
      const comeIn = indices.filter((index) => ledger[index].quantity > 0n);
      return {
        document, date: ledger[indices[0]].date, out: indices.filter((index) => ledger[index].quantity < 0n), in: comeIn,
        // Rule 363.
        weights: comeIn.map((index) => (how === 'quantity' ? ledger[index].quantity : lines.find(({ line }) => line === ledger[index].line)!.share!)),
      };
    });
  };
  /** Where its cost goes to: the items of in lines with a share above zero. */
  const givesTo = ({ in: comeIn, weights }: Conversion) => comeIn.filter((_, at) => weights[at] > 0n).map((index) => ledger[index].item);
  const takesFrom = ({ out }: Conversion) => out.map((index) => ledger[index].item);

  // ---- An item on a day ----

  interface Course extends ItemState {
    shares: Map<number, Map<number, bigint>>;
    /** Rule 79: what is still out with work orders of what left for them on earlier days, and what that had left at. Below zero when more came back. */
    outWith: Map<string, Average>;
  }
  /** `cancels`: how much of it has left again, or had left, on the same day. A ring keeps that out of its equations (rule 365). */
  interface Part { value: RowValue; as: 'gone' | 'costless' | 'average' | 'converted'; quantity: bigint; cancels: bigint; amount?: bigint }
  /** What an item is worth on a day but for what undoes a movement and for what the conversions of its ring bring. */
  interface Morning { state: Course; undone: Part[]; out: number[]; usedToday: number[]; backToday: { key: string; part: Part }[] }

  /** Everything from the documents dated through this day, and from no later one. */
  const through = (day: Day, seen = new Map<Day, Valuation>()): Valuation => {
    const before = seen.get(day);
    if (before) return before;
    const { values, billedNotHere, creditedShort } = priced(day);
    const conversions = conversionsThrough(day);
    const costNotKnown = new Set<string>();
    const courses = new Map<string, Course>();
    /** What the conversions of rings bring to each of their in lines. */
    const fromRing = new Map<number, bigint>();

    /** What the in lines of a conversion get of what its out lines left at. */
    const bringIn = (conversion: Conversion, worth = -sum(conversion.out.map((index) => worthOf(values.get(index))))) => share(worth, conversion.weights, step);

    const comeIn = (state: Course, parts: Part[]) => {
      const at = state.quantity > 0n ? { value: state.value, quantity: state.quantity } : state.known;
      for (const part of parts) {
        const { value, as, quantity } = part;
        part.amount = at ? divide(quantity * at.value, at.quantity, step) : 0n;
        value[as] += part.amount;
        value.hadNoAverage ||= at === null;
        state.value += part.amount;
        state.quantity += quantity;
      }
    };

    /** The day of an item up to the first step of rule 78. `ofRing`: rows that its ring brings, which are not looked at. */
    const begin = (item: string, today: number[], ofRing: Set<number>): Morning => {
      const state: Course = courses.get(item) ?? { quantity: 0n, value: 0n, known: null, shares: new Map(), outWith: new Map() };
      courses.set(item, state);
      const { shares, outWith } = state;
      const date = ledger[today[0]].date;
      /** Rule 78, its two steps: what stays without a cost of its own, then what undoes a movement. */
      const costless: Part[] = [];
      const undone: Part[] = [];
      /** Rule 370: in lines of conversions that were reversed on a later day. */
      const reversedLater: number[] = [];
      /** Added to goods without a cost: what those come in at is worked out without it. */
      let later = 0n;
      /** Rule 129: what left for a work order today and is not reversed, and what comes back today at the average of today. */
      const usedToday = today.filter((index) => {
        const { quantity, reverses, document } = ledger[index];
        return quantity < 0n && reverses === null && workOrderOf(document) !== undefined && !isReversed(index, day);
      });
      const backToday: { key: string; part: Part }[] = [];
      const reversedToday = (index: number) => isReversed(index, date);
      for (const index of today) {
        const { quantity } = ledger[index];
        if (quantity < 0n || ofRing.has(index)) continue;
        const original = leftWith(index);
        if (original !== undefined) {
          const value = { ...NOTHING };
          values.set(index, value);
          // What was brought back and then reversed is like a receipt that was reversed.
          if (ledger[original].date === date || isReversed(index, day)) {
            undone.push({ value, as: 'average', quantity, cancels: ledger[original].date === date || reversedToday(index) ? quantity : 0n });
            continue;
          }
          if (!shares.has(original)) shares.set(original, broughtBack(original, values, day));
          value.average = shares.get(original)!.get(index)!;
          state.value += value.average;
          state.quantity += quantity;
          continue;
        }
        if (isMaterialBack(ledger[index])) {
          const value = { ...NOTHING };
          values.set(index, value);
          if (isReversed(index, day)) {
            undone.push({ value, as: 'average', quantity, cancels: reversedToday(index) ? quantity : 0n });
            continue;
          }
          const key = usedBy(ledger[index]);
          const leftToday = -sum(usedToday.filter((one) => usedBy(ledger[one]) === key).map((one) => ledger[one].quantity));
          const stillOut = leftToday - sum(backToday.filter((one) => one.key === key).map(({ part }) => part.quantity));
          const ofToday = smaller(quantity, stillOut > 0n ? stillOut : 0n);
          const earlier = outWith.get(key) ?? { value: 0n, quantity: 0n };
          const ofEarlier = smaller(quantity - ofToday, earlier.quantity > 0n ? earlier.quantity : 0n);
          if (ofEarlier > 0n) {
            value.average = divide((earlier.value < 0n ? 0n : earlier.value) * ofEarlier, earlier.quantity, step);
            outWith.set(key, { value: earlier.value - value.average, quantity: earlier.quantity - ofEarlier });
            state.value += value.average;
            state.quantity += ofEarlier;
          }
          // Beside what left today, also what comes back beyond all that had left by then: what it is for has a later date, or was reversed since.
          if (quantity > ofEarlier) {
            const part: Part = { value, as: 'average', quantity: quantity - ofEarlier, cancels: ofToday };
            backToday.push({ key, part });
            undone.push(part);
          }
          continue;
        }
        const value = values.get(index)!;
        const ofConversion = conversionOf(ledger[index].document) !== undefined;
        const gone = quantity - keeps(index, day);
        if (ofConversion && gone > 0n && !reversedToday(index)) {
          reversedLater.push(index);
          continue;
        }
        if (gone > 0n) undone.push({ value, as: ofConversion ? 'converted' : 'gone', quantity: gone, cancels: smaller(gone, quantity - keeps(index, date)) });
        if (ofConversion && gone === 0n) {
          const from = conversions.find(({ document }) => document === ledger[index].document)!;
          const at = from.in.indexOf(index);
          // What came in for nothing waits for nothing (rule 365).
          value.converted = from.weights[at] === 0n ? 0n : fromRing.get(index) ?? bringIn(from)[at];
        }
        if (value.costlessQuantity > 0n) {
          costless.push({ value, as: 'costless', quantity: value.costlessQuantity, cancels: 0n });
          later += value.added;
        } else state.value += value.added;
        state.value += value.final + value.expected + value.converted;
        state.quantity += quantity - gone - value.costlessQuantity;
      }
      comeIn(state, costless);
      state.value += later;
      // Rule 370: as if they had not been there or, when nothing else was, at what they were worth before their reversal.
      if (state.quantity > 0n) undone.push(...reversedLater.map((index): Part => ({ value: values.get(index)!, as: 'converted', quantity: ledger[index].quantity, cancels: 0n })));
      else {
        for (const index of reversedLater) {
          const { converted } = through(addDays(ledger[links().reversedBy.get(index)!].date, -1), seen).rows.get(index)!;
          values.get(index)!.converted = converted;
          state.value += converted;
          state.quantity += ledger[index].quantity;
        }
      }
      return { state, undone, out: today.filter((index) => ledger[index].quantity < 0n), usedToday, backToday };
    };

    const leave = (state: Course, index: number, amount: bigint) => {
      values.set(index, { ...NOTHING, average: -amount });
      state.value -= amount;
      state.quantity += ledger[index].quantity;
    };
    /** Rule 77: which of these rows go back, and what they came in at. */
    const goingBack = (rows: number[]) => rows.flatMap((index) => {
      const original = cameInWith(index, day);
      return original === undefined ? [] : [{ index, original, quantity: -ledger[index].quantity, amount: wentBack(original, values, day).get(index)! }];
    });

    /** The rest of the day: `out` shares the value of the day with what stays. */
    const end = ({ state, usedToday, backToday }: Morning, out: number[]) => {
      const taken = out.map((index) => -ledger[index].quantity);
      const rest = state.quantity - sum(taken);
      if (rest < 0n) throw new Error(`${ledger[out[0]].item} is below zero on ${ledger[out[0]].date}`);
      share(state.value, [...taken, rest], step).slice(0, out.length).forEach((amount, at) => leave(state, out[at], amount));

      const stays = (key: string, value: bigint, quantity: bigint) => {
        const before = state.outWith.get(key) ?? { value: 0n, quantity: 0n };
        state.outWith.set(key, { value: before.value + value, quantity: before.quantity + quantity });
      };
      for (const index of usedToday) stays(usedBy(ledger[index]), -worthOf(values.get(index)), -ledger[index].quantity);
      for (const { key, part } of backToday) stays(key, -part.amount!, -part.quantity);
    };

    /** Rules 77 and 78 for an item that is in no ring. */
    const alone = (item: string, today: number[]) => {
      const morning = begin(item, today, new Set());
      const { state, undone, out } = morning;
      comeIn(state, undone);
      if (state.quantity > 0n) state.known = { value: state.value, quantity: state.quantity };
      // What goes back leaves first, at what it came in at. In two cases it leaves with everything else.
      const back = goingBack(out);
      const [quantity, cameInAt] = [sum(back.map((one) => one.quantity)), sum(back.map(({ amount }) => amount))];
      const isFirst = quantity === state.quantity ? state.value === cameInAt : state.value > cameInAt;
      if (isFirst) for (const { index, amount } of back) leave(state, index, amount);
      if (state.quantity > 0n) state.known = { value: state.value, quantity: state.quantity };
      end(morning, isFirst ? out.filter((index) => !back.some((one) => one.index === index)) : out);
      for (const { index, amount } of back) values.get(index)!.cameInAt = amount;
    };

    /** Rule 365 for the items of a ring, and `within` the conversions of the ring. */
    const together = (items: string[], rowsOf: (item: string) => number[], within: Conversion[]) => {
      const isOurs = (index: number) => items.includes(ledger[index].item);
      const brought = new Set(within.flatMap((one) => one.in.filter(isOurs)));
      const goesIn = new Set(within.flatMap((one) => one.out.filter(isOurs)));
      for (const index of brought) values.set(index, values.get(index) ?? { ...NOTHING });
      const quantityOf = (index: number) => (ledger[index].quantity < 0n ? -ledger[index].quantity : ledger[index].quantity);
      const fromOutside = (one: Conversion) => -sum(one.out.filter((index) => !isOurs(index)).map((index) => worthOf(values.get(index))));

      const ring = items.map((item) => {
        const morning = begin(item, rowsOf(item), brought);
        const { state, undone, out } = morning;
        const stay = undone.filter(({ quantity, cancels }) => quantity > cancels).map((part) => ({ part, stays: { ...part, quantity: part.quantity - part.cancels } }));
        comeIn(state, stay.map(({ stays }) => stays));
        for (const { part, stays } of stay) part.amount = stays.amount;
        // Rule 76: an added cost is part of what came in.
        for (const index of brought) if (ledger[index].item === item) state.value += values.get(index)!.added;
        const others = out.filter((index) => !goesIn.has(index));
        return {
          item, morning, value: state.value, cancels: undone.filter(({ cancels }) => cancels > 0n),
          into: out.filter((index) => goesIn.has(index)), others,
          /** With what the ring brings, and without what cancels. */
          quantity: state.quantity + sum([...brought].filter((index) => ledger[index].item === item).map(quantityOf)),
          /** Rule 77: what goes back of an earlier day is taken off before the equations. What came in today stays out of them with it. */
          earlier: goingBack(others.filter((index) => ledger[cameInWith(index, day) ?? index].date < ledger[index].date)), isFirst: true,
        };
      });
      const isRound = (quantityLeft: (one: (typeof ring)[number]) => bigint) => ring.every((one) => quantityLeft(one) === sum(one.into.map(quantityOf)))
        && within.every((one) => givesTo(one).every((item) => items.includes(item)));
      const isEmpty = isRound(({ quantity }) => quantity);
      const less = ({ earlier, isFirst }: (typeof ring)[number]) => (isFirst ? { quantity: sum(earlier.map(({ quantity }) => quantity)), value: sum(earlier.map(({ amount }) => amount)) } : { quantity: 0n, value: 0n });

      /** What each line into the ring is worth, and what each line that the ring brings gets for it. */
      const worth = new Map<number, bigint>();
      const bring = (one: Conversion) => {
        const amounts = bringIn(one, fromOutside(one) + sum(one.out.filter(isOurs).map((index) => worth.get(index)!)));
        one.in.forEach((index, at) => fromRing.set(index, amounts[at]));
      };
      const conversionWith = (index: number) => within.find(({ out }) => out.includes(index))!;
      const broughtTo = (item: string) => sum([...brought].filter((index) => ledger[index].item === item).map((index) => fromRing.get(index)!));
      const cameInAt = new Map<number, bigint>();
      let averages: Fraction[] | null = null;
      if (isEmpty) {
        for (const index of goesIn) worth.set(index, 0n);
        within.forEach(bring);
        for (const one of within) costNotKnown.add(one.document);
        for (const { item, value, into } of ring) worth.set(into.at(-1)!, value + broughtTo(item));
      } else {
        // Where nothing would be left but what goes round, all that goes back leaves with everything else.
        if (isRound((one) => one.quantity - less(one).quantity)) for (const one of ring) one.isFirst = false;
        const averagesOf = () => {
          const table = ring.map((one, at) => ring.map((_, other) => fraction(at === other ? one.quantity - less(one).quantity : 0n)));
          const right = ring.map((one) => fraction(one.value - less(one).value));
          for (const one of within) {
            const whole = sum(one.weights);
            one.in.forEach((index, line) => {
              const at = items.indexOf(ledger[index].item);
              if (at < 0 || one.weights[line] === 0n) return;
              const part = fraction(one.weights[line], whole);
              right[at] = plus(right[at], times(part, fraction(fromOutside(one))));
              for (const from of one.out.filter(isOurs)) {
                const other = items.indexOf(ledger[from].item);
                table[at][other] = plus(table[at][other], times(part, fraction(-quantityOf(from))));
              }
            });
          }
          return solve(table, right);
        };
        for (;;) {
          averages = averagesOf();
          ring.forEach(({ into }, at) => {
            const { value, by } = averages![at];
            const amounts = share(divide(sum(into.map(quantityOf)) * value, by, step), into.map(quantityOf), step);
            into.forEach((index, line) => worth.set(index, amounts[line]));
          });
          within.forEach(bring);
          // And where the rest would be worth nothing or less, exactly or in whole cents, what goes back of that item does, until there is no such item.
          const tooLow = ring.filter((one, at) => one.isFirst && one.earlier.length > 0 && (averages![at].value <= 0n || one.value + broughtTo(one.item) <= less(one).value));
          if (tooLow.length === 0) break;
          for (const one of tooLow) one.isFirst = false;
        }
      }
      ring.forEach(({ cancels, morning: { state } }, at) => {
        for (const part of cancels) {
          const amount = averages ? divide(part.cancels * averages[at].value, averages[at].by, step) : 0n;
          part.value[part.as] += amount;
          part.amount = (part.amount ?? 0n) + amount;
          state.value += amount;
          state.quantity += part.cancels;
        }
      });
      // What goes back leaves now, with that of today, at what it came in at.
      for (const one of ring) {
        const { item, morning: { state }, others, earlier } = one;
        const back = goingBack(others);
        for (const { index, amount } of back) cameInAt.set(index, amount);
        if (earlier.length === 0) one.isFirst = averages !== null && state.value + broughtTo(item) > sum(back.map(({ amount }) => amount));
        if (!one.isFirst) continue;
        for (const { index, amount } of back) leave(state, index, amount);
        one.others = others.filter((index) => !back.some((other) => other.index === index));
      }

      if (averages) {
        /** A cent or so that an item without stock keeps, or that an item is short of. */
        const wrong = ({ item, morning: { state }, into, others }: (typeof ring)[number]) => {
          const left = state.value + broughtTo(item) - sum(into.map((index) => worth.get(index)!));
          const stock = state.quantity + sum([...brought].filter((index) => ledger[index].item === item).map(quantityOf)) - sum([...into, ...others].map(quantityOf));
          return left < 0n || (stock === 0n && others.length === 0) ? left : 0n;
        };
        /** Its last line into the ring takes it; a cent too many comes off the last one that is worth one. */
        const settle = (into: number[], amount: bigint) => {
          let left = amount;
          for (const index of [...into].reverse()) {
            const was = worth.get(index)!;
            const change = left > 0n ? left : -smaller(-left, was);
            if (change === 0n) continue;
            worth.set(index, was + change);
            left -= change;
            if (left === 0n) return;
          }
          throw new Error('More is wrong than a ring is worth');
        };
        const lines = within.flatMap((one) => [...one.out, ...one.in]).sort((a, b) => a - b).map((index) => ledger[index].item);
        const inOrder = [...ring].sort((a, b) => lines.indexOf(a.item) - lines.indexOf(b.item));
        for (let round = 0; round < ring.length; round++) {
          for (const one of inOrder) {
            const amount = wrong(one);
            if (amount === 0n) continue;
            settle(one.into, amount);
            for (const conversion of new Set(one.into.map(conversionWith))) bring(conversion);
          }
        }
        // What is left even now changes what goes in and not what comes for it.
        for (const one of inOrder) if (wrong(one) !== 0n) settle(one.into, wrong(one));
      }

      ring.forEach(({ item, morning, into, others }) => {
        const { state } = morning;
        for (const index of brought) {
          if (ledger[index].item !== item) continue;
          values.get(index)!.converted = fromRing.get(index)!;
          state.value += fromRing.get(index)!;
          state.quantity += quantityOf(index);
        }
        // What is in the books counts, as for every item, and not the exact average of the equations.
        if (averages) state.known = { value: state.value, quantity: state.quantity };
        for (const index of into) {
          values.set(index, { ...NOTHING, average: -worth.get(index)! });
          state.value -= worth.get(index)!;
          state.quantity -= quantityOf(index);
        }
        end(morning, others);
      });
      for (const [index, amount] of cameInAt) values.get(index)!.cameInAt = amount;
    };

    const byDate = new Map<Day, Map<string, number[]>>();
    ledger.forEach((row, index) => {
      if (row.date > day || isTransfer(row)) return;
      const items = byDate.get(row.date) ?? new Map<string, number[]>();
      items.set(row.item, [...(items.get(row.item) ?? []), index]);
      byDate.set(row.date, items);
    });
    for (const [date, items] of [...byDate].sort(([a], [b]) => compare(a, b))) {
      const today = conversions.filter((one) => one.date === date);
      const edges = today.flatMap((one) => takesFrom(one).flatMap((from) => givesTo(one).map((to): [string, string] => [from, to])));
      for (const knot of edges.length === 0 ? [...items.keys()].map((item) => [item]) : knots([...items.keys()], edges)) {
        if (knot.length === 1) alone(knot[0], items.get(knot[0])!);
        else together(knot, (item) => items.get(item)!, today.filter((one) => takesFrom(one).some((item) => knot.includes(item)) && givesTo(one).some((item) => knot.includes(item))));
      }
    }
    const items = new Map([...courses].map(([item, { quantity, value, known: last }]) => [item, { quantity, value, known: last }]));
    const found = { rows: values, items, billedNotHere, creditedShort, costNotKnown };
    seen.set(day, found);
    return found;
  };

  /** The days on which something counts from. */
  const days = () => [...new Set([
    ...ledger.map(({ date }) => date), ...bills().map(({ date }) => date), ...[...orderCosts.values()].flat().map((one) => one.day),
    ...entries.flatMap(({ date, reversedOn }) => (reversedOn === undefined ? [date] : [date, reversedOn])),
  ])].sort();

  return { through: (day: Day) => through(day), days, conversionsThrough, givesTo, takesFrom, itemOn, isStock, keeps, rowOf, orderLineOf, isReversed, billCosts, billsInForce, toCompany, orderCost, costOnOrder };
}
