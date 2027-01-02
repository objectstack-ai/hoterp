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
  /** Part 4C, of what a report made: what it cost by kind (rules 130, 131 and 292). */
  material: bigint;
  work: bigint;
  outside: bigint;
  /** Rule 133, of what a work order used: what was left of the item's value when the orders of a circle took the last of it. At most zero. */
  takenOff: bigint;
  /** Rule 133: how much of what a circle's work orders used went out at zero. */
  beyond: bigint;
  /** Of `gone`, `average` or `converted`: what was undone on its own day, on a day on which work orders took the item round (rule 133). */
  undoneToday?: bigint;
  /** How much of the row has no cost of its own, and whether only an exchange rate is missing. */
  costlessQuantity: bigint;
  wantsRate: boolean;
  /** It came in at zero because there was neither stock nor a last known cost, or only one that tells no cost. */
  hadNoAverage: boolean;
  /** Rule 77, of a row that takes back what came in before: what that came in at. */
  cameInAt?: bigint;
}
export const worthOf = (value: RowValue | undefined) =>
  value ? value.final + value.expected + value.added + value.gone + value.costless + value.average + value.converted + value.takenOff + madeAt(value) : 0n;
/** What a report made cost, all kinds together. */
export const madeAt = ({ material, work, outside }: Made) => material + work + outside;
/** Rule 133: *taken off* is no part of what a work order was charged. */
export const chargedOf = (value: RowValue | undefined) => worthOf(value) - (value?.takenOff ?? 0n);
export const MADE_KINDS = ['material', 'work', 'outside'] as const;
export type MadeKind = (typeof MADE_KINDS)[number];
export type Made = Record<MadeKind, bigint>;
/** Part 4C, as `making-cost.ts` gives it for a day: what each row *made* carries, by position in the stock ledger. */
export interface MadeOn {
  /** A row that is not in it was not met by the costing job yet. */
  carries: Map<number, Made>;
  /** Rule 131: those that are settled carry what their orders cost, which is worked out from the values. */
  settled: { rows: number[]; costOf: (rows: Map<number, RowValue>) => Made }[];
}
/**
 * `isBlank`: it tells no cost (rule 78), because it is worked out from nothing but goods that undid a movement and came in at zero, with neither
 * stock nor a last known cost, or at an average that is blank itself.
 */
interface Average { value: bigint; quantity: bigint; isBlank?: boolean }
export interface ItemState extends Average {
  /** The average of the last day on which there was any. */
  known: Average | null;
}
export interface ItemAtEnd extends ItemState {
  /** The average of a day on or after the last movement (rule 77), and of the last one on which there was any where nothing is left. */
  averageOn: (day: Day) => Average | null;
}
export interface Valuation {
  /** By position in the stock ledger, from 0. Transfers have none. */
  rows: Map<number, RowValue>;
  items: Map<string, ItemAtEnd>;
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
  /** Part 4C, `null` as long as it is not installed. */
  madeOn: (day: Day) => MadeOn | null;
}

const ONE = 10n ** BigInt(PLACES);
const MOST_ROUNDS = 200;
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
export const goodsKey = (goods: Goods) => ('order' in goods ? keyOf('order', goods.order, String(goods.line)) : keyOf('movement', goods.movement, String(goods.line)));
const NOTHING: RowValue = { final: 0n, expected: 0n, added: 0n, gone: 0n, costless: 0n, average: 0n, converted: 0n, material: 0n, work: 0n, outside: 0n, takenOff: 0n, beyond: 0n, costlessQuantity: 0n, wantsRate: false, hadNoAverage: false };

export function createValuation({ stock, trade, data: { toCompany }, bills, entries, orderCosts, homeCurrency, workOrderOf, conversionOf, madeOn }: Sources) {
  const step = cent(homeCurrency);
  const { movements } = stock;
  /** The stock ledger, or while `without` works, the same rows with what is left of their quantities. */
  let { ledger }: { ledger: readonly Row[] } = stock;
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
  /** What a production report brought into stock (stage 6: every such row is valued by itself). */
  const isMade = ({ reason, reverses, document }: Row) => reason === 'made' && reverses === null && workOrderOf(document) !== undefined;
  /** What an issue or a report took for a work order. */
  const isUsed = ({ quantity, reverses, document }: Row) => quantity < 0n && reverses === null && workOrderOf(document) !== undefined;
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
  const priced = (day: Day, made: Map<number, Made> | null) => {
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
      if (made && isMade(row)) {
        // Rule 130. A reversed one is like a reversed receipt, and one that the job has not met comes in at the average.
        values.set(index, { ...NOTHING, ...(isReversed(index, day) ? {} : made.get(index)) });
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
    const worth = -chargedOf(values.get(original)) - sum(sameDay.map((index) => worthOf(values.get(index))));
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
   * reversed, and for the reversal of whatever brought goods in, a conversion too (rule 370).
   */
  const cameInWith = (index: number, day: Day): number | undefined => {
    if (ledger[index].quantity >= 0n || (ledger[index].reverses === null && isReversed(index, day))) return undefined;
    return leftWith(index);
  };
  /**
   * What each row through the day that takes something back of this one leaves at: by date and within a day in the order of posting they
   * share what the second step of rule 78 gave the goods that went back.
   */
  const wentBack = (original: number, values: Map<number, RowValue>, day: Day) => {
    const { reversedBy, returned } = links();
    const { gone, average, converted, undoneToday } = values.get(original)!;
    const rows = [...(returned.get(original) ?? []), reversedBy.get(original) ?? []].flat()
      .filter((index) => ledger[index].date <= day && cameInWith(index, day) === original)
      .sort((a, b) => compare(ledger[a].date, ledger[b].date) || a - b);
    const shared = (amount: bigint, some: number[]) => share(amount, some.map((index) => -ledger[index].quantity), step).map((part, at): [number, bigint] => [some[at], part]);
    const all = gone + average + converted;
    if (undoneToday === undefined) return new Map(shared(all, rows));
    // Rules 133 and 365: what went back on the day it came has an amount of its own.
    const isToday = (index: number) => ledger[index].date === ledger[original].date;
    return new Map([...shared(undoneToday, rows.filter(isToday)), ...shared(all - undoneToday, rows.filter((index) => !isToday(index)))]);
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
    return [...rows].filter(([, indices]) => indices.some((index) => ledger[index].quantity > 0n)).map(([document, indices]) => {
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

  // ---- Work orders that take items round (rule 133) ----

  /** A row that undoes others of its own day, and how much of each. */
  interface Undoing { index: number; of: { index: number; quantity: bigint }[] }
  const undoings = (date: Day, today: number[], day: Day): Undoing[] => {
    const room = new Map<number, bigint>();
    return today.flatMap((index): Undoing[] => {
      const row = ledger[index];
      const quantity = row.quantity < 0n ? -row.quantity : row.quantity;
      const original = leftWith(index);
      if (original !== undefined) {
        return ledger[original].date === date && !(row.reverses === null && isReversed(index, row.quantity < 0n ? day : date)) ? [{ index, of: [{ index: original, quantity }] }] : [];
      }
      if (!isMaterialBack(row) || isReversed(index, day)) return [];
      // Of the order's lines for that item and batch the one posted last first.
      let left = quantity;
      const of: Undoing['of'] = [];
      for (const line of [...today].reverse()) {
        if (!isUsed(ledger[line]) || usedBy(ledger[line]) !== usedBy(row) || isReversed(line, day)) continue;
        const part = smaller(left, room.get(line) ?? -ledger[line].quantity);
        if (part === 0n) continue;
        of.push({ index: line, quantity: part });
        room.set(line, (room.get(line) ?? -ledger[line].quantity) - part);
        left -= part;
      }
      return of.length > 0 ? [{ index, of: of.reverse() }] : [];
    });
  };
  /** Which order took which item of the day to which other one: it used the one and made the other, and neither is undone. */
  const turnsOf = (date: Day, items: Map<string, number[]>, day: Day) => {
    const used = new Map<string, Set<string>>();
    const makes = new Map<string, Set<string>>();
    const note = (to: typeof used, { document, item }: Row) => void to.set(workOrderOf(document)!, (to.get(workOrderOf(document)!) ?? new Set()).add(item));
    for (const today of items.values()) {
      const undone = new Map<number, bigint>();
      for (const { of } of undoings(date, today, day)) for (const { index, quantity } of of) undone.set(index, (undone.get(index) ?? 0n) + quantity);
      for (const index of today) {
        if (isUsed(ledger[index]) && -ledger[index].quantity > (undone.get(index) ?? 0n)) note(used, ledger[index]);
        if (isMade(ledger[index]) && !isReversed(index, day)) note(makes, ledger[index]);
      }
    }
    return [...used].flatMap(([order, from]) => [...from].flatMap((one) => [...makes.get(order) ?? []].map((to) => ({ order, from: one, to }))));
  };
  const rowsByDate = (day: Day) => {
    const byDate = new Map<Day, Map<string, number[]>>();
    ledger.forEach((row, index) => {
      if (isTransfer(row) || row.quantity === 0n || row.date > day) return;
      const items = byDate.get(row.date) ?? new Map<string, number[]>();
      items.set(row.item, [...(items.get(row.item) ?? []), index]);
      byDate.set(row.date, items);
    });
    return byDate;
  };
  /** What goes into what on a day: by conversions and by `turns`. */
  const edgesOf = (today: Conversion[], turns: ReturnType<typeof turnsOf>) => [
    ...today.flatMap((one) => takesFrom(one).flatMap((from) => givesTo(one).map((to): [string, string] => [from, to]))),
    ...turns.map(({ from, to }): [string, string] => [from, to]),
  ];
  /** The circles as they were when the stock ledger had this many rows, from the documents dated through a day. */
  const circlesOn = (day: Day, length: number) => {
    const whole = ledger;
    ledger = whole.slice(0, length);
    try {
      const conversions = conversionsThrough(day);
      return [...rowsByDate(day)].flatMap(([date, items]) => {
        const turns = turnsOf(date, items, day);
        if (turns.length === 0) return [];
        return knots([...items.keys()], edgesOf(conversions.filter((one) => one.date === date), turns))
          .flatMap((knot) => {
            const orders = new Set(turns.filter(({ from, to }) => knot.includes(from) && knot.includes(to)).map(({ order }) => order));
            return orders.size === 0 ? [] : [{ date, items: [...knot].sort(compare), orders: [...orders].sort(compare) }];
          });
      });
    } finally {
      ledger = whole;
    }
  };

  // ---- An item on a day ----

  interface Course extends ItemState {
    /** What is there now tells no cost. */
    isBlank: boolean;
    /** Rule 130: what the lines into a ring, rounded, have left of the item on the day of the ring. */
    left?: Average & { on: Day };
    shares: Map<number, Map<number, bigint>>;
    /** Rule 79: what is still out with work orders of what left for them on earlier days, and what that had left at. Below zero when more came back. */
    outWith: Map<string, Average>;
  }
  /** `at`: the average that it came in at. `beside`: a quantity whose worth is rounded together with it (rule 133). `cancels`: how much of it has left again, or had left, on the same day. A ring keeps that out of its equations (rule 365). */
  interface Part { value: RowValue; as: 'gone' | 'costless' | 'average' | 'converted'; quantity: bigint; cancels: bigint; amount?: bigint; beside?: bigint; at?: Average | null }
  /** What an item is worth on a day but for what undoes a movement and for what the conversions of its ring bring. */
  interface Morning { state: Course; undone: Part[]; out: number[]; usedToday: number[]; backToday: { key: string; part: Part }[] }

  /** Everything from the documents dated through this day, and from no later one. */
  const through = (day: Day, seen = new Map<Day, Valuation>()): Valuation => {
    const before = seen.get(day);
    if (before) return before;
    const plan = madeOn(day);
    const carries = plan && new Map(plan.carries);
    // Rule 131: what an order cost may hang on what others made, so this is done again until nothing changes any more.
    for (let round = 0; round < MOST_ROUNDS; round++) {
      const found = workOut(day, carries, seen);
      let isSame = true;
      for (const { rows, costOf } of plan?.settled ?? []) {
        const cost = costOf(found.rows);
        const parts = MADE_KINDS.map((kind) => share(cost[kind], rows.map((index) => ledger[index].quantity), step));
        rows.forEach((index, at) => {
          const next: Made = { material: parts[0][at], work: parts[1][at], outside: parts[2][at] };
          const was = carries!.get(index)!;
          if (MADE_KINDS.every((kind) => next[kind] === was[kind])) return;
          carries!.set(index, next);
          isSame = false;
        });
      }
      if (!isSame) continue;
      seen.set(day, found);
      return found;
    }
    throw new Error(`What the work orders cost through ${day} comes to no end`);
  };
  /**
   * Rule 130: what everything is worth if these rows had brought in nothing, and nothing what was converted from any of it. Where on a day more
   * of an item has left than there was without them, the rest left of these. What goes back is taken first, so it is taken off the other lines of the day,
   * the one posted last first, and then off what goes back; what comes back of a line comes back of that last.
   */
  const without = (rows: Set<number>, day: Day): Valuation => {
    if (rows.size === 0) return through(day);
    const whole = ledger;
    const absent = new Set(rows);
    /** What a conversion brought in, and what took it back, when any part of what it took out is cut off. */
    const madeOfThese = () => whole.flatMap(({ document, quantity }, index) => {
      if (quantity <= 0n || ledger[index].reverses !== null || absent.has(index) || !conversionOf(document)) return [];
      const isCut = whole.some((row, at) => row.document === document && row.quantity !== ledger[at].quantity);
      return isCut ? [index, links().reversedBy.get(index) ?? []].flat() : [];
    });
    for (;;) {
      ledger = whole.map((row, index) => (absent.has(index) ? { ...row, quantity: 0n } : row));
      for (const item of new Set([...absent].map((index) => whole[index].item))) leaveOut(item);
      const more = madeOfThese();
      if (more.length === 0) break;
      for (const index of more) absent.add(index);
    }
    try {
      return through(day);
    } finally {
      ledger = whole;
    }
  };
  const leaveOut = (item: string) => {
    const size = (index: number) => (ledger[index].quantity < 0n ? -ledger[index].quantity : ledger[index].quantity);
    const cut = new Map<number, bigint>();
    const cutOff = (index: number, quantity: bigint) => {
      if (quantity === 0n) return;
      const row = ledger[index];
      cut.set(index, (cut.get(index) ?? 0n) + quantity);
      (ledger as Row[])[index] = { ...row, quantity: row.quantity < 0n ? row.quantity + quantity : row.quantity - quantity };
    };
    /** What is still out of each line that something names, and of what the orders used: with what it was worth, and of what was left out. */
    interface Out { has: bigint; hasNot: bigint }
    const lines = new Map<number, Out>();
    const orders = new Map<string, Out>();
    const outOf = <K>(all: Map<K, Out>, key: K) => {
      if (!all.has(key)) all.set(key, { has: 0n, hasNot: 0n });
      return all.get(key)!;
    };
    const dates = new Map<Day, number[]>();
    ledger.forEach((row, index) => {
      if (row.item === item && !isTransfer(row) && row.quantity !== 0n) dates.set(row.date, [...(dates.get(row.date) ?? []), index]);
    });
    let left = 0n;
    for (const [date, today] of [...dates].sort(([a], [b]) => compare(a, b))) {
      /** How much of a line did not come back, or go back, on its own day. */
      const open = new Map(today.map((index) => [index, size(index)]));
      const isUndoneToday = (index: number) => isReversed(index, date);
      for (const index of today) {
        const row = ledger[index];
        // What came back and was reversed on its own day brought nothing back.
        if (row.reverses === null && isUndoneToday(index)) continue;
        const original = leftWith(index);
        if (original !== undefined) {
          if (ledger[original].date === date) {
            const both = smaller(open.get(original)!, open.get(index)!);
            for (const one of [original, index]) open.set(one, open.get(one)! - both);
            continue;
          }
          const its = outOf(lines, original);
          // A reversal undoes all of the line. Of what a return brings back, what was left out comes last.
          const ofIts = row.reverses !== null ? smaller(its.hasNot, size(index)) : smaller(its.hasNot, size(index) > its.has ? size(index) - its.has : 0n);
          its.has -= size(index) - ofIts;
          its.hasNot -= ofIts;
          // What it was before anything was cut off: a return may be left out as a whole.
          if (isUsed(stock.ledger[original])) {
            const ofOrder = outOf(orders, usedBy(ledger[original]));
            ofOrder.has -= size(index) - ofIts;
            ofOrder.hasNot -= ofIts;
          } else if (isMaterialBack(stock.ledger[original])) {
            const ofOrder = outOf(orders, usedBy(ledger[original]));
            ofOrder.has += size(index) - ofIts;
            ofOrder.hasNot += ofIts;
          } else if (stock.ledger[original].quantity > 0n && leftWith(original) !== undefined) {
            // A customer's return is reversed: the delivery is out with these again.
            const ofDelivery = outOf(lines, leftWith(original)!);
            ofDelivery.has += size(index) - ofIts;
            ofDelivery.hasNot += ofIts;
          }
          cutOff(index, ofIts);
          open.set(index, open.get(index)! - ofIts);
          continue;
        }
        if (!isMaterialBack(row)) continue;
        for (const line of [...today].reverse()) {
          if (!isUsed(ledger[line]) || usedBy(ledger[line]) !== usedBy(row) || isUndoneToday(line)) continue;
          const both = smaller(open.get(line)!, open.get(index)!);
          for (const one of [line, index]) open.set(one, open.get(one)! - both);
        }
        const its = outOf(orders, usedBy(row));
        const quantity = open.get(index)!;
        const ofIts = smaller(its.hasNot, quantity > its.has ? quantity - (its.has > 0n ? its.has : 0n) : 0n);
        its.has -= quantity - ofIts;
        its.hasNot -= ofIts;
        cutOff(index, ofIts);
        open.set(index, quantity - ofIts);
      }
      left += sum(today.map((index) => ledger[index].quantity));
      // What goes back is taken before the other lines of the day, so it is cut off after them.
      const goesBack = (index: number) => leftWith(index) !== undefined;
      for (const index of [...today.filter(goesBack), ...today.filter((one) => !goesBack(one))].reverse()) {
        if (ledger[index].quantity > 0n || left >= 0n) continue;
        const part = smaller(-left, open.get(index)!);
        cutOff(index, part);
        open.set(index, open.get(index)! - part);
        left += part;
      }
      if (left < 0n) throw new Error(`More of ${item} has left on ${date} than its lines say`);
      for (const index of today) {
        lines.set(index, { has: open.get(index)!, hasNot: cut.get(index) ?? 0n });
        if (!isUsed({ ...ledger[index], quantity: stock.ledger[index].quantity })) continue;
        const its = outOf(orders, usedBy(ledger[index]));
        its.has += open.get(index)!;
        its.hasNot += cut.get(index) ?? 0n;
      }
    }
  };

  const workOut = (day: Day, made: Map<number, Made> | null, seen: Map<Day, Valuation>): Valuation => {
    const { values, billedNotHere, creditedShort } = priced(day, made);
    const conversions = conversionsThrough(day);
    const costNotKnown = new Set<string>();
    const courses = new Map<string, Course>();
    /** What the conversions of rings bring to each of their in lines. */
    const fromRing = new Map<number, bigint>();
    /** Rule 133: how much of a row takes no part any more in the day of its item. */
    const apart = new Map<number, bigint>();
    /** Rule 133: how much a return from a work order has taken of the line of its own day that it takes last. */
    const takenLast = new Map<number, bigint>();
    let date = '';
    /** What still does, with its sign. */
    const partOf = (index: number) => (ledger[index].quantity < 0n ? ledger[index].quantity + (apart.get(index) ?? 0n) : ledger[index].quantity - (apart.get(index) ?? 0n));

    /** What the in lines of a conversion get of what its out lines left at. */
    const bringIn = (conversion: Conversion, worth = -sum(conversion.out.map((index) => worthOf(values.get(index))))) => share(worth, conversion.weights, step);

    /** The day of the average that is known of an item. */
    const averageOf = new Map<Course, Day>();
    /** Only an average of zero can tell no cost. */
    const tellsNone = ({ isBlank, value }: Course) => isBlank && value === 0n;
    const setAverage = (state: Course, { value, quantity }: { value: bigint; quantity: bigint } = state) => {
      state.known = { value, quantity, isBlank: tellsNone(state) };
      averageOf.set(state, date);
    };
    const comeIn = (state: Course, parts: Part[]) => {
      const at = state.quantity > 0n ? { value: state.value, quantity: state.quantity, isBlank: tellsNone(state) } : state.known;
      if (parts.length > 0 && state.quantity <= 0n) state.isBlank = at?.isBlank ?? true;
      for (const part of parts) {
        const { value, as, quantity } = part;
        part.amount = at ? divide(quantity * at.value, at.quantity, step) : 0n;
        part.at = at;
        value[as] += part.amount;
        value.hadNoAverage ||= at === null || at.isBlank === true;
        state.value += part.amount;
        state.quantity += quantity;
      }
    };

    /** The day of an item up to the first step of rule 78. `ofRing`: rows that its ring brings, which are not looked at. */
    const begin = (item: string, date: Day, today: number[], ofRing: Set<number>): Morning => {
      const state: Course = courses.get(item) ?? { quantity: 0n, value: 0n, known: null, isBlank: false, shares: new Map(), outWith: new Map() };
      courses.set(item, state);
      const { shares, outWith } = state;
      /** Whether all that is there so far tells no cost. Goods that come back on a later day tell one (rule 79). */
      let isBlank = state.quantity > 0n ? tellsNone(state) : true;
      /** Rule 78, its two steps: what stays without a cost of its own, then what undoes a movement. */
      const costless: Part[] = [];
      const undone: Part[] = [];
      /** Rule 370: in lines of conversions that were reversed on a later day. */
      const reversedLater: number[] = [];
      /** Added to goods without a cost: what those come in at is worked out without it. */
      let later = 0n;
      /** Rule 129: what left for a work order today and is not reversed, and what comes back today at the average of today. */
      const usedToday = today.filter((index) => {
        return isUsed(ledger[index]) && !isReversed(index, day);
      });
      const backToday: { key: string; part: Part }[] = [];
      const reversedToday = (index: number) => isReversed(index, date);
      for (const index of today) {
        const quantity = partOf(index);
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
          isBlank = false;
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
            isBlank = false;
            state.value += value.average;
            state.quantity += ofEarlier;
          }
          // Beside what left today, also what comes back beyond all that had left by then: what it is for has a later date, or was reversed since.
          if (quantity > ofEarlier) {
            const part: Part = { value, as: 'average', quantity: quantity - ofEarlier, cancels: ofToday, beside: takenLast.get(index) };
            backToday.push({ key, part });
            undone.push(part);
          }
          continue;
        }
        const value = values.get(index)!;
        if (made && isMade(ledger[index]) && !made.has(index)) {
          undone.push({ value, as: 'gone', quantity, cancels: reversedToday(index) ? quantity : 0n });
          continue;
        }
        const ofConversion = conversionOf(ledger[index].document) !== undefined;
        const gone = quantity - keeps(index, day);
        // Rule 77: a return that was reversed since is an issue like any other. It takes nothing of this row back.
        const backAtOnce = -sum((links().returned.get(index) ?? []).filter((one) => ledger[one].date === date && !isReversed(one, day)).map((one) => ledger[one].quantity));
        if (ofConversion && gone > 0n && !reversedToday(index)) {
          reversedLater.push(index);
          continue;
        }
        if (gone > 0n) undone.push({ value, as: ofConversion ? 'converted' : 'gone', quantity: gone, cancels: reversedToday(index) ? gone : backAtOnce });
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
        state.value += value.final + value.expected + value.converted + madeAt(value);
        state.quantity += quantity - gone - value.costlessQuantity;
        if (quantity - gone > value.costlessQuantity) isBlank = false;
      }
      state.isBlank = isBlank && state.quantity > 0n;
      comeIn(state, costless);
      if (costless.length > 0) state.isBlank = false;
      state.value += later;
      // Rule 370: as if they had not been there or, when nothing else was, at what they were worth before their reversal.
      if (state.quantity > 0n) undone.push(...reversedLater.map((index): Part => ({ value: values.get(index)!, as: 'converted', quantity: partOf(index), cancels: 0n })));
      else {
        for (const index of reversedLater) {
          const { converted } = through(addDays(ledger[links().reversedBy.get(index)!].date, -1), seen).rows.get(index)!;
          values.get(index)!.converted = converted;
          state.value += converted;
          state.quantity += partOf(index);
          state.isBlank = false;
        }
      }
      return { state, undone, out: today.filter((index) => ledger[index].quantity < 0n), usedToday, backToday };
    };

    const leave = (state: Course, index: number, amount: bigint) => {
      values.set(index, { ...NOTHING, average: -amount });
      state.value -= amount;
      state.quantity += partOf(index);
    };
    /** Rule 77: which of these rows go back, and what they came in at. */
    const goingBack = (rows: number[]) => rows.flatMap((index) => {
      const original = cameInWith(index, day);
      return original === undefined ? [] : [{ index, original, quantity: -partOf(index), amount: wentBack(original, values, day).get(index)! }];
    });

    /** The rest of the day: `out` shares the value of the day with what stays. */
    const staysOut = (state: Course, key: string, value: bigint, quantity: bigint) => {
      const before = state.outWith.get(key) ?? { value: 0n, quantity: 0n };
      state.outWith.set(key, { value: before.value + value, quantity: before.quantity + quantity });
    };
    const end = ({ state, usedToday, backToday }: Morning, out: number[]) => {
      const taken = out.map((index) => -partOf(index));
      const rest = state.quantity - sum(taken);
      if (rest < 0n) throw new Error(`Below zero after rows ${out.join(', ')}`);
      share(state.value, [...taken, rest], step).slice(0, out.length).forEach((amount, at) => leave(state, out[at], amount));

      for (const index of usedToday) staysOut(state, usedBy(ledger[index]), -worthOf(values.get(index)), -partOf(index));
      for (const { key, part } of backToday) staysOut(state, key, -part.amount!, -part.quantity);
    };

    /** Rule 133, its last sentence: what came back beyond what had left is rounded together with the part of a line that its return takes last, each at its own average. */
    const roundTogether = ({ state, undone }: Morning) => {
      for (const { value, quantity, amount, beside, at } of undone) {
        const { known } = state;
        if (beside === undefined || !at || !known || known.quantity <= 0n) continue;
        const both = divide(beside * known.value * at.quantity + quantity * at.value * known.quantity, known.quantity * at.quantity, step);
        const more = both - divide(beside * known.value, known.quantity, step) - amount!;
        value.average += more;
        state.value += more;
      }
    };

    /** Rules 77 and 78 for an item that is in no ring. `turned`: what the work orders of a circle have used of it. */
    const alone = (item: string, date: Day, today: number[], turned?: number[]) => {
      const morning = begin(item, date, today, new Set());
      const { state, undone, out } = morning;
      comeIn(state, undone);
      if (turned !== undefined && turned.length > 0 && state.quantity === 0n) {
        values.get(turned.at(-1)!)!.takenOff = -state.value;
        state.value = 0n;
        end(morning, out);
        return false;
      }
      if (state.quantity > 0n) setAverage(state);
      // What goes back leaves first, at what it came in at. In two cases it leaves with everything else.
      const back = goingBack(out);
      const [quantity, cameInAt] = [sum(back.map((one) => one.quantity)), sum(back.map(({ amount }) => amount))];
      const isFirst = quantity === state.quantity ? state.value === cameInAt : quantity < state.quantity && state.value > cameInAt;
      if (isFirst) for (const { index, amount } of back) leave(state, index, amount);
      if (state.quantity > 0n) setAverage(state);
      roundTogether(morning);
      end(morning, isFirst ? out.filter((index) => !back.some((one) => one.index === index)) : out);
      for (const { index, amount } of back) values.get(index)!.cameInAt = amount;
      return true;
    };

    /** Rule 365 for the items of a ring, and `within` the conversions of the ring. */
    const together = (items: string[], date: Day, rowsOf: (item: string) => number[], within: Conversion[]) => {
      const isOurs = (index: number) => items.includes(ledger[index].item);
      const brought = new Set(within.flatMap((one) => one.in.filter(isOurs)));
      const goesIn = new Set(within.flatMap((one) => one.out.filter(isOurs)));
      for (const index of brought) values.set(index, values.get(index) ?? { ...NOTHING });
      const quantityOf = (index: number) => (partOf(index) < 0n ? -partOf(index) : partOf(index));
      const fromOutside = (one: Conversion) => -sum(one.out.filter((index) => !isOurs(index)).map((index) => worthOf(values.get(index))));

      const ring = items.map((item) => {
        const morning = begin(item, date, rowsOf(item), brought);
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
        // Where nothing of an item would be left but what goes round, what goes back of it leaves with everything else.
        for (const one of ring) if (one.earlier.length > 0 && one.quantity - less(one).quantity <= sum([...brought].filter((index) => ledger[index].item === one.item).map(quantityOf))) one.isFirst = false;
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
          // Nor may all else go round: then everything that goes back stays in, from every item.
          if (averages === null) {
            if (ring.every((one) => !one.isFirst)) throw new Error('A ring without one answer');
            for (const one of ring) one.isFirst = false;
            continue;
          }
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
          part.value.undoneToday = (part.value.undoneToday ?? 0n) + amount;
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
          state.isBlank = false;
        }
        // What is in the books counts, as for every item, and not the exact average of the equations. What came in and went back on this very day is
        // off, also where it shares with what leaves at the average; where nothing is left beside it, everything counts.
        if (averages) {
          const still = goingBack(others.filter((index) => ledger[cameInWith(index, day) ?? index].date === date && cameInWith(index, day) !== undefined));
          const rest = { value: state.value - sum(still.map(({ amount }) => amount)), quantity: state.quantity - sum(still.map(({ quantity }) => quantity)) };
          setAverage(state, rest.quantity > 0n && rest.value >= 0n ? rest : state);
        }
        for (const index of into) {
          values.set(index, { ...NOTHING, average: -worth.get(index)! });
          state.value -= worth.get(index)!;
          state.quantity -= quantityOf(index);
        }
        roundTogether(morning);
        state.left = { value: state.value, quantity: state.quantity, isBlank: tellsNone(state), on: date };
        end(morning, others);
      });
      for (const [index, amount] of cameInAt) values.get(index)!.cameInAt = amount;
      return averages !== null;
    };

    // ---- Work orders that take items round (rule 133) ----

    /** The items of a circle, or of a day on which something came back that work orders had used on it. Then there are no `orders`. */
    const round = (knot: string[], date: Day, rowsOf: (item: string) => number[], orders: Set<string>, today: Conversion[]) => {
      const isCircle = orders.size > 0;
      const setApart = (index: number, quantity: bigint) => apart.set(index, (apart.get(index) ?? 0n) + quantity);
      const turned = new Map<string, number[]>();
      const undone = new Map<string, Undoing[]>();
      const out: [Course, string, bigint, bigint][] = [];
      for (const item of knot) {
        const state = courses.get(item) ?? { quantity: 0n, value: 0n, known: null, isBlank: false, shares: new Map(), outWith: new Map() };
        courses.set(item, state);
        undone.set(item, undoings(date, rowsOf(item), day).filter(({ of }) => isCircle || isUsed(ledger[of[0].index])));
        for (const { index, of } of undone.get(item)!) {
          for (const one of of) setApart(one.index, one.quantity);
          setApart(index, sum(of.map(({ quantity }) => quantity)));
          takenLast.set(index, of[0].quantity);
        }
        const lines = rowsOf(item).filter((index) => isUsed(ledger[index]) && orders.has(workOrderOf(ledger[index].document)!) && partOf(index) < 0n);
        turned.set(item, lines);
        const wanted = lines.map((index) => -partOf(index));
        const all = sum(wanted);
        const within = state.quantity > 0n ? smaller(all, state.quantity) : 0n;
        let left = within;
        const parts = wanted.map((quantity) => {
          const part = smaller(quantity, left);
          left -= part;
          return part;
        });
        const amounts = share(state.quantity === 0n ? 0n : divide(within * state.value, state.quantity, step), parts, step);
        lines.forEach((index, at) => {
          values.set(index, { ...NOTHING, average: -amounts[at], beyond: wanted[at] - parts[at] });
          setApart(index, wanted[at]);
          if (!isReversed(index, day)) out.push([state, usedBy(ledger[index]), amounts[at], wanted[at]]);
        });
        state.value -= sum(amounts);
        state.quantity -= all;
      }

      const left = (item: string) => rowsOf(item).filter((index) => partOf(index) !== 0n);
      const edges = today.flatMap((one) => takesFrom(one).flatMap((from) => givesTo(one).map((to): [string, string] => [from, to]))).filter((edge) => edge.every((item) => knot.includes(item)));
      for (const ring of knots(knot, edges)) {
        const hasAverage = ring.length === 1 ? alone(ring[0], date, left(ring[0]), turned.get(ring[0])!)
          : together(ring, date, left, today.filter((one) => takesFrom(one).some((item) => ring.includes(item)) && givesTo(one).some((item) => ring.includes(item))));
        for (const item of ring) {
          const { known: average } = courses.get(item)!;
          const worth = (quantity: bigint) => (hasAverage && average ? divide(quantity * average.value, average.quantity, step) : 0n);
          // Rules 77 and 78 of stage 3: what went back of one line has one amount, which those that took it back share.
          const goingBack = new Map<number, Undoing[]>();
          for (const one of undone.get(item)!) if (ledger[one.index].quantity < 0n) goingBack.set(one.of[0].index, [...(goingBack.get(one.of[0].index) ?? []), one]);
          const sharedBack = new Map([...goingBack.values()].flatMap((some) => {
            const quantities = some.map(({ of: [{ quantity }] }) => quantity);
            return share(worth(sum(quantities)), quantities, step).map((part, at): [number, bigint] => [some[at].index, part]);
          }));
          // What is undone on its own day changes nothing for the rest.
          for (const { index, of } of undone.get(item)!) {
            const parts = sharedBack.has(index) ? [sharedBack.get(index)!] : of.map((one) => worth(one.quantity));
            const amount = sum(parts);
            const isIn = ledger[index].quantity > 0n;
            const value = values.get(index) ?? { ...NOTHING };
            values.set(index, value);
            value.average += isIn ? amount : -amount;
            if (!isIn) value.cameInAt = amount;
            parts.forEach((part, at) => {
              const original = of[at].index;
              const its = values.get(original) ?? { ...NOTHING };
              values.set(original, its);
              if (isIn) its.average -= part;
              else {
                its[leftWith(original) !== undefined || isMaterialBack(ledger[original]) ? 'average' : conversionOf(ledger[original].document) ? 'converted' : 'gone'] += part;
                its.undoneToday = (its.undoneToday ?? 0n) + part;
              }
            });
          }
        }
      }
      for (const one of out) staysOut(...one);
    };

    const byDate = rowsByDate(day);
    for (const [on, items] of [...byDate].sort(([a], [b]) => compare(a, b))) {
      date = on;
      const today = conversions.filter((one) => one.date === date);
      const turns = made ? turnsOf(date, items, day) : [];
      const edges = edgesOf(today, turns);
      for (const knot of edges.length === 0 ? [...items.keys()].map((item) => [item]) : knots([...items.keys()], edges)) {
        const circle = turns.filter(({ from, to }) => knot.includes(from) && knot.includes(to));
        // What came back to its order on the day it left leaves and comes in at the same amount, on days without a circle too.
        const hasBack = made && knot.some((item) => undoings(date, items.get(item)!, day).some(({ of }) => isUsed(ledger[of[0].index])));
        if (circle.length > 0 || hasBack) round(knot, date, (item) => items.get(item)!, new Set(circle.map(({ order }) => order)), today);
        else if (knot.length === 1) alone(knot[0], date, items.get(knot[0])!);
        else together(knot, date, (item) => items.get(item)!, today.filter((one) => takesFrom(one).some((item) => knot.includes(item)) && givesTo(one).some((item) => knot.includes(item))));
      }
    }
    const items = new Map([...courses].map(([item, state]) => {
      const { quantity, value, known: last } = state;
      /** Rule 77: the average of a day that is not before the last movement. Without a movement it is that of what the day begins with. */
      const averageOn = (on: Day) => {
        if (quantity > 0n && (averageOf.get(state) ?? '') < on) return { value, quantity, isBlank: tellsNone(state) };
        return quantity > 0n && state.left?.on === on ? state.left : last;
      };
      return [item, { quantity, value, known: last, averageOn }] as const;
    }));
    return { rows: values, items, billedNotHere, creditedShort, costNotKnown };
  };

  /** The days on which something counts from. */
  const days = () => [...new Set([
    ...ledger.map(({ date }) => date), ...bills().map(({ date }) => date), ...[...orderCosts.values()].flat().map((one) => one.day),
    ...entries.flatMap(({ date, reversedOn }) => (reversedOn === undefined ? [date] : [date, reversedOn])),
  ])].sort();

  return { through: (day: Day) => through(day), without, days, isMade, isUsed, isMaterialBack, usedBy, conversionsThrough, circlesOn, givesTo, takesFrom, itemOn, isStock, keeps, rowOf, orderLineOf, isReversed, billCosts, billsInForce, toCompany, orderCost, costOnOrder };
}
