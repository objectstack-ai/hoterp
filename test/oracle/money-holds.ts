/**
 * What must hold for bills and money after every step, from docs/stages/03/design.md. Like `holds.ts` it looks at plain data:
 * a test of the app fills in `MoneyBooks` from its database and calls the same checks, and `moneyBooksOf` fills them in from the model.
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { Side } from './money';
import type { Model } from './model';
import type { Day, Goods } from './stock';

export interface BookBill {
  id: string;
  side: Side;
  kind: 'bill' | 'credit' | 'opening' | 'settled outside';
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  partner: string;
  date: Day;
  reverses: string | null;
  /** The supplier's. */
  number: string | null;
  /** On the sales side: of an *opening* document, the number that it had before. */
  reference?: string | null;
  /** A reversal has the opposite amounts and base quantities. */
  net: string;
  /** The total in company currency. */
  company?: string;
  total: string;
  taxes: { rate: string; taxed: string; tax: string }[];
  /** `base`: 0 for what has no goods, and for *price only*. `tax`: the line's share. */
  lines: { line: number; goods?: Goods | null; credits?: { bill: string; line: number } | null; base?: string; amount?: string; tax?: string; taxRate: string | null }[];
}
export interface MoneyBooks {
  /** Open items of both sides. `document`: the bill or payment they come from. */
  items: { id: string; document: string; side: Side; partner: string; currency: string; amount: string; open: string }[];
  /** `match`: its number, also on the entries that undo it. */
  entries: { item: string; date: Day; amount: string; kind: 'posted' | 'matched' | 'written off'; match: number | null }[];
  bills: BookBill[];
  payments: { id: string; kind: 'received' | 'paid back' | 'paid' | 'received back'; status: BookBill['status']; date: Day; amount: string; reverses: string | null }[];
  /** *Billed* as it is kept, of every goods line. */
  billed: { goods: Goods; billed: string }[];
  /** The documents in each export that is not taken back. */
  exports: string[][];
}

const number = (value = '0') => parseDecimal(value)!;
const sum = (values: (string | undefined)[]) => values.reduce((all, value) => all + number(value), 0n);
const keyOf = (value: unknown) => JSON.stringify(value);
const nameOf = (goods: Goods) => ('order' in goods ? `line ${goods.line} of ${goods.order}` : `line ${goods.line} of ${goods.movement}`);
const groupBy = <T>(list: T[], name: (one: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const one of list) groups.set(name(one), [...(groups.get(name(one)) ?? []), one]);
  return groups;
};

/** What does not hold, in words. Empty when all is well. */
export function brokenMoney({ items, entries, bills, payments, billed, exports }: MoneyBooks): string[] {
  const found: string[] = [];
  const say = (holds: boolean, what: () => string) => {
    if (!holds) found.push(what());
  };
  const inForce = [...bills, ...payments].filter(({ status }) => status !== 'draft');
  const statusOf = new Map(inForce.map(({ id, status }) => [id, status]));

  // Rules 56, 63 and 66: an open item is never open for more than its amount, or with the other sign, on any day.
  const entriesOf = groupBy(entries, ({ item }) => item);
  for (const { id, document, amount, open } of items) {
    const mine = entriesOf.get(id) ?? [];
    const whole = number(amount);
    say(sum(mine.map((entry) => entry.amount)) === number(open), () => `${id}: open is ${open}, its entries say otherwise`);
    const posted = mine.filter(({ kind }) => kind === 'posted');
    say(posted.length === 1 && number(posted[0].amount) === whole, () => `${id}: not one posted entry with ${amount}`);
    for (const day of new Set(mine.map(({ date }) => date))) {
      const there = sum(mine.filter(({ date }) => date <= day).map((entry) => entry.amount));
      say(whole > 0n ? there >= 0n && there <= whole : there <= 0n && there >= whole, () => `${id}: ${formatDecimal(there)} of ${amount} is open on ${day}`);
    }
    const status = statusOf.get(document);
    say(status !== undefined, () => `${id}: ${document} is not posted`);
    if (status !== 'posted') say(number(open) === 0n, () => `${id}: ${document} is ${status} and ${open} is open`);
  }

  // Rules 64 to 66.
  const itemOf = new Map(items.map((item) => [item.id, item]));
  for (const [match, rows] of groupBy(entries.filter((entry) => entry.match !== null), (entry) => String(entry.match))) {
    for (const [day, some] of groupBy(rows, ({ date }) => date)) {
      if (rows[0].kind === 'matched') say(sum(some.map(({ amount }) => amount)) === 0n, () => `match ${match}: its entries on ${day} are not equal and opposite`);
    }
    const parties = new Set(rows.map(({ item }) => itemOf.get(item)!).map(({ side, partner, currency }) => keyOf([side, partner, currency])));
    say(parties.size === 1, () => `match ${match}: several parties or currencies`);
    say(new Set(rows.map(({ item }) => item)).size === (rows[0].kind === 'matched' ? 2 : 1), () => `match ${match}: not the right number of items`);
    say(rows.length <= 4, () => `match ${match}: undone twice`);
  }

  // Rules 53, 56 and 60.
  for (const { id, kind, status, net, total, taxes, lines } of bills) {
    if (status === 'draft') continue;
    const mine = items.filter(({ document }) => document === id);
    const owes = kind === 'settled outside' ? 0n : kind === 'credit' ? -number(total) : number(total);
    say(sum(mine.map(({ amount }) => amount)) === owes, () => `${id}: ${total} and what is owed for it do not agree`);
    if (kind === 'opening') continue;
    say(sum(lines.map(({ amount }) => amount)) === number(net), () => `${id}: the lines do not add up to ${net}`);
    say(number(net) + sum(taxes.map(({ tax }) => tax)) === number(total), () => `${id}: net and tax do not add up to ${total}`);
    say(status === 'reversal' ? number(total) <= 0n : number(total) >= 0n, () => `${id}: a total of ${total}`);
    for (const { rate, taxed, tax } of taxes) {
      const taxedLines = lines.filter(({ taxRate }) => taxRate === rate);
      say(sum(taxedLines.map(({ amount }) => amount)) === number(taxed), () => `${id}: taxed with ${rate} is not ${taxed}`);
      say(sum(taxedLines.map((line) => line.tax)) === number(tax), () => `${id}: the shares of ${rate} do not add up to ${tax}`);
    }
  }
  for (const { id, kind, status, amount, reverses } of payments) {
    if (status === 'draft') continue;
    const isMinus = (kind === 'received' || kind === 'paid') === (reverses === null);
    const all = sum(items.filter(({ document }) => document === id).map((item) => item.amount));
    say(all === (isMinus ? -number(amount) : number(amount)), () => `${id}: ${amount} and its open items do not agree`);
  }

  // *Billed*, and rule 57.
  const signed = bills.filter(({ status }) => status !== 'draft').flatMap(({ kind, lines, ...bill }) => lines.map((line) => ({ ...line, bill, sign: kind === 'credit' ? -1n : 1n })));
  const byGoods = groupBy(signed.filter(({ goods }) => goods), ({ goods }) => nameOf(goods!));
  for (const { goods, billed: kept } of billed) {
    const byDocuments = (byGoods.get(nameOf(goods)) ?? []).reduce((all, { sign, base }) => all + sign * number(base), 0n);
    say(number(kept) === byDocuments, () => `${nameOf(goods)}: billed is ${kept}, and ${formatDecimal(byDocuments)} by the documents`);
    say(number(kept) >= 0n, () => `${nameOf(goods)}: billed is ${kept}`);
  }
  for (const [name, credits] of groupBy(signed.filter((line) => line.credits), (line) => keyOf([line.credits!.bill, line.credits!.line]))) {
    const { bill, line } = credits[0].credits!;
    const credited = bills.find(({ id }) => id === bill)!.lines.find((one) => one.line === line)!;
    for (const day of new Set(credits.map((one) => one.bill.date))) {
      const until = credits.filter((one) => one.bill.date <= day);
      for (const what of ['amount', 'base'] as const) {
        const all = sum(until.map((one) => one[what]));
        say(all >= 0n && all <= number(credited[what]), () => `${name}: ${formatDecimal(all)} of its ${what} ${credited[what]} is credited on ${day}`);
      }
    }
  }
  // Rules 60 and 69: an *opening* document counts among the bills or, below zero, among the credits.
  const inBooks = bills.filter(({ status, kind }) => status === 'posted' && kind !== 'settled outside');
  const kindOf = ({ kind, total }: BookBill) => (kind !== 'opening' ? kind : number(total) < 0n ? 'credit' : 'bill');
  const numbers = [
    groupBy(inBooks.filter(({ side }) => side === 'purchase'), (bill) => keyOf([bill.partner, kindOf(bill), bill.number])),
    groupBy(inBooks.filter(({ kind, side, reference }) => kind === 'opening' && (side === 'purchase' || reference !== undefined)), ({ partner, side, number: his, reference }) => keyOf([partner, 'opening', side === 'purchase' ? his : reference?.trim().toUpperCase()])),
  ];
  for (const [name, same] of numbers.flatMap((groups) => [...groups])) say(same.length === 1, () => `${name} is there ${same.length} times`);

  // Rules 59 and 68: a document and its reversal.
  for (const { id, reverses, status, date, ...rest } of inForce) {
    if (reverses === null) continue;
    const original = inForce.find((one) => one.id === reverses);
    if ('company' in rest && original && 'company' in original) say(number(rest.company) === -number(original.company), () => `${id}: ${rest.company} is not the opposite of ${original.company}`);
    say(status === 'reversal' && original?.status === 'reversed' && original.date <= date, () => `${id} reverses ${reverses}, which is ${original?.status}`);
  }

  // Rule 90.
  for (const [id, all] of groupBy(exports.flat(), (one) => one)) say(all.length === 1, () => `${id} is in ${all.length} exports`);
  for (const documents of exports) {
    for (const id of documents) {
      const { reverses, date } = inForce.find((one) => one.id === id) ?? { reverses: null, date: '' };
      const original = documents.includes(reverses ?? '') ? inForce.find((one) => one.id === reverses) : undefined;
      say(statusOf.has(id), () => `${id} is exported and not posted`);
      say(original?.date.slice(0, 7) !== date.slice(0, 7), () => `${id} and ${reverses} are of one month and in the same export`);
      const kind = bills.find((one) => one.id === id)?.kind;
      say(kind !== 'opening' && kind !== 'settled outside', () => `${id} is exported and ${kind}`);
    }
  }
  return found;
}

/** What was written into days that were closed already (rules 66, 81 and 86). `through`: closed through that day before the step. */
export const writtenIntoClosed = (before: MoneyBooks, after: MoneyBooks, through: Day): string[] => {
  const closed = ({ entries, bills, payments }: MoneyBooks) => [
    ...entries.map((entry) => ({ date: entry.date, what: keyOf([entry.item, entry.date, entry.amount, entry.kind, entry.match]) })),
    ...[...bills, ...payments].filter(({ status }) => status !== 'draft').map(({ id, date }) => ({ date, what: id })),
  ].filter(({ date }) => date <= through).map(({ what }) => what);
  const was = new Set(closed(before));
  return closed(after).filter((what) => !was.has(what)).map((what) => `${what} was written into a closed day`);
};

export function moneyBooksOf({ money, orders, order, movements, movement }: Model): MoneyBooks {
  const goods: Goods[] = [
    ...orders().flatMap((id) => order(id).lines.map(({ line }) => ({ order: id, line }))),
    ...movements().map((id) => movement(id)).flatMap(({ id, reason, status, lines }) => ((status === 'posted' || status === 'reversed') && (reason === 'sale' || reason === 'purchase') ? lines.map(({ line }) => ({ movement: id, line })) : [])),
  ];
  return {
    items: [...money.items('sales'), ...money.items('purchase')],
    entries: money.entries(),
    bills: money.bills().map((id) => money.showBill(id)),
    payments: money.payments().map((id) => {
      const { kind, status, date, amount, reverses } = money.payment(id);
      return { id, kind, status, date, amount, reverses };
    }),
    billed: goods.map((one) => ({ goods: one, billed: money.billed(one) })),
    exports: money.exports().filter(({ status }) => status === 'made').map(({ id }) => {
      const { bills, payments } = money.exported(id);
      return [...bills, ...payments].map((one) => one.id);
    }),
  };
}
