/**
 * What every movement of goods was worth, from the documents dated through a day: rules 73 to 79 of docs/stages/03/design.md, written
 * from the design alone. ⛔ A card that writes posting code does not edit it.
 *
 * It works everything out from the beginning each time and keeps nothing. The value ledger is the difference between one day and the
 * next, so what is worked out here for each day is also what the rows of the app must add up to (rule 73).
 */
import { parseDecimal, PLACES } from './decimal';
import type { BillFigures } from './bills';
import { cent, type Exchange, type MoneyData } from './money-data';
import { divide, share } from './sharing';
import { compare, keyOf, type Day, type Goods, type Stock } from './stock';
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
  /** How much of the row has no cost of its own, and whether only an exchange rate is missing. */
  costlessQuantity: bigint;
  wantsRate: boolean;
  /** It came in at zero because there was neither stock nor a last known cost. */
  hadNoAverage: boolean;
  /** Rule 77, of a row that takes back what came in before: what that came in at. */
  cameInAt?: bigint;
}
export const worthOf = (value: RowValue | undefined) =>
  value ? value.final + value.expected + value.added + value.gone + value.costless + value.average : 0n;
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
}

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
}

const ONE = 10n ** BigInt(PLACES);
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
export const goodsKey = (goods: Goods) => ('order' in goods ? keyOf('order', goods.order, String(goods.line)) : keyOf('movement', goods.movement, String(goods.line)));
const NOTHING: RowValue = { final: 0n, expected: 0n, added: 0n, gone: 0n, costless: 0n, average: 0n, costlessQuantity: 0n, wantsRate: false, hadNoAverage: false };

export function createValuation({ stock, trade, data: { toCompany }, bills, entries, orderCosts, homeCurrency, workOrderOf }: Sources) {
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
      if (row.reason === 'transfer') return;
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
    const rowsThrough = ledger.flatMap((row, index) => (row.date <= day && row.quantity > 0n && row.reverses === null && row.reason !== 'transfer' ? [index] : []));

    for (const index of rowsThrough) {
      const row = ledger[index];
      const document = documents.get(row.document);
      if (document?.kind === 'return' || isMaterialBack(row)) continue;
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
    return leftWith(index);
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

  /** Rules 77 and 78 for one item, day by day. */
  const averageOf = (indices: number[], values: Map<number, RowValue>, day: Day): ItemState => {
    const state: ItemState = { quantity: 0n, value: 0n, known: null };
    const shares = new Map<number, Map<number, bigint>>();
    /** Rule 79: what is still out with work orders of what left for them on earlier days, and what that had left at. Below zero when more came back. */
    const outWith = new Map<string, Average>();
    for (const date of [...new Set(indices.map((index) => ledger[index].date))].sort()) {
      const today = indices.filter((index) => ledger[index].date === date);
      interface Part { value: RowValue; as: 'gone' | 'costless' | 'average'; quantity: bigint; amount?: bigint }
      /** Rule 78, its two steps: what stays without a cost of its own, then what undoes a movement. */
      const costless: Part[] = [];
      const undone: Part[] = [];
      /** Added to goods without a cost: what those come in at is worked out without it. */
      let later = 0n;
      /** Rule 129: what left for a work order today and is not reversed, and what comes back today at the average of today. */
      const usedToday = today.filter((index) => {
        const { quantity, reverses, document } = ledger[index];
        return quantity < 0n && reverses === null && workOrderOf(document) !== undefined && !isReversed(index, day);
      });
      const backToday: { key: string; part: Part }[] = [];
      for (const index of today) {
        const { quantity } = ledger[index];
        if (quantity < 0n) continue;
        const original = leftWith(index);
        if (original !== undefined) {
          const value = { ...NOTHING };
          values.set(index, value);
          // What was brought back and then reversed is like a receipt that was reversed.
          if (ledger[original].date === date || isReversed(index, day)) {
            undone.push({ value, as: 'average', quantity });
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
            undone.push({ value, as: 'average', quantity });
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
            const part: Part = { value, as: 'average', quantity: quantity - ofEarlier };
            backToday.push({ key, part });
            undone.push(part);
          }
          continue;
        }
        const value = values.get(index)!;
        const gone = quantity - keeps(index, day);
        if (gone > 0n) undone.push({ value, as: 'gone', quantity: gone });
        if (value.costlessQuantity > 0n) {
          costless.push({ value, as: 'costless', quantity: value.costlessQuantity });
          later += value.added;
        } else state.value += value.added;
        state.value += value.final + value.expected;
        state.quantity += quantity - gone - value.costlessQuantity;
      }
      const comeIn = (parts: Part[]) => {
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
      comeIn(costless);
      state.value += later;
      comeIn(undone);
      if (state.quantity > 0n) state.known = { value: state.value, quantity: state.quantity };

      const leave = (index: number, amount: bigint) => {
        values.set(index, { ...NOTHING, average: -amount });
        state.value -= amount;
        state.quantity += ledger[index].quantity;
      };
      // Rule 77: what goes back leaves first, at what it came in at. In two cases it leaves with everything else.
      const goesBack = today.flatMap((index) => {
        const original = cameInWith(index, day);
        return original === undefined ? [] : [{ index, amount: wentBack(original, values, day).get(index)! }];
      });
      const [back, cameInAt] = [-sum(goesBack.map(({ index }) => ledger[index].quantity)), sum(goesBack.map(({ amount }) => amount))];
      if (back === state.quantity ? state.value === cameInAt : state.value > cameInAt) for (const { index, amount } of goesBack) leave(index, amount);
      if (state.quantity > 0n) state.known = { value: state.value, quantity: state.quantity };

      const out = today.filter((index) => ledger[index].quantity < 0n && !values.has(index));
      const taken = out.map((index) => -ledger[index].quantity);
      const rest = state.quantity - sum(taken);
      if (rest < 0n) throw new Error(`${ledger[out[0]].item} is below zero on ${date}`);
      share(state.value, [...taken, rest], step).slice(0, out.length).forEach((amount, at) => leave(out[at], amount));
      for (const { index, amount } of goesBack) values.get(index)!.cameInAt = amount;

      const stays = (key: string, value: bigint, quantity: bigint) => {
        const before = outWith.get(key) ?? { value: 0n, quantity: 0n };
        outWith.set(key, { value: before.value + value, quantity: before.quantity + quantity });
      };
      for (const index of usedToday) stays(usedBy(ledger[index]), -worthOf(values.get(index)), -ledger[index].quantity);
      for (const { key, part } of backToday) stays(key, -part.amount!, -part.quantity);
    }
    return state;
  };

  /** Everything from the documents dated through this day, and from no later one. */
  const through = (day: Day): Valuation => {
    const { values, billedNotHere, creditedShort } = priced(day);
    const byItem = new Map<string, number[]>();
    ledger.forEach((row, index) => {
      if (row.date <= day && row.reason !== 'transfer') byItem.set(row.item, [...(byItem.get(row.item) ?? []), index]);
    });
    const items = new Map([...byItem].map(([item, indices]) => [item, averageOf(indices, values, day)]));
    return { rows: values, items, billedNotHere, creditedShort };
  };

  /** The days on which something counts from. */
  const days = () => [...new Set([
    ...ledger.map(({ date }) => date), ...bills().map(({ date }) => date), ...[...orderCosts.values()].flat().map((one) => one.day),
    ...entries.flatMap(({ date, reversedOn }) => (reversedOn === undefined ? [date] : [date, reversedOn])),
  ])].sort();

  return { through, days, itemOn, isStock, keeps, rowOf, orderLineOf, isReversed, billCosts, billsInForce, toCompany, orderCost, costOnOrder };
}
