/** What holds for exports whatever happened before them (rules 90 and 91), for the rows of the app as well as for those of the model. */
import { outOfBalance } from './cost-holds';
import { formatDecimal, parseDecimal } from './decimal';
import type { Journal, Model } from './model';
import type { MoneyBooks } from './money-holds';
import type { Day } from './stock';

const number = (value: string) => parseDecimal(value)!;
type Matched = Pick<ReturnType<Model['money']['matches']>[number], 'number' | 'items' | 'date' | 'undone'>;
type Sheets = ReturnType<Model['money']['exported']>;
const opposite = (lines: Journal['lines']) => Object.fromEntries(Object.entries(lines).map(([account, amount]) => [account, formatDecimal(-number(amount))]));
const sameLines = (a: Journal['lines'], b: Journal['lines']) => [...Object.keys(a), ...Object.keys(b)].every((account) => number(a[account] ?? '0') === number(b[account] ?? '0'));

/** What does not hold, in words. `sheets`: those of every export that is not taken back, in the order in which they were made. */
export function brokenExports(sheets: Sheets[], { items, bills }: Pick<MoneyBooks, 'items' | 'bills'>): string[] {
  const found: string[] = [];
  const say = (holds: boolean, what: string) => void (holds || found.push(what));
  const documentOf = new Map(items.map(({ id, document }) => [id, document]));
  const openings = new Set(bills.filter(({ kind }) => kind === 'opening').map(({ id }) => id));
  const sum = (amounts: string[]) => amounts.reduce((total, amount) => total + number(amount), 0n);
  const there = new Set<string>();
  const rows = new Set<string>();
  const closed: Day[] = [];

  for (const { bills: papers, lines, taxes, payments, matches, journals } of sheets) {
    for (const { id } of [...papers, ...payments]) {
      say(!there.has(id), `${id} is exported twice`);
      there.add(id);
    }
    const isKnown = (what: string, document: string | undefined, saysOpening: boolean) =>
      say(document !== undefined && (saysOpening ? openings.has(document) : there.has(document)), `${what} names ${document}, which is in no export`);

    for (const { id, net, tax, total, reverses } of papers) {
      const of = (those: { bill: string; amount: string }[]) => sum(those.filter(({ bill }) => bill === id).map(({ amount }) => amount));
      say(number(net) + number(tax) === number(total), `${id}: ${net} and ${tax} are not ${total}`);
      say(of(lines) === number(net), `${id}: its lines are not ${net}`);
      say(of(taxes.map(({ bill, tax: amount }) => ({ bill, amount }))) === number(tax), `${id}: its taxes are not ${tax}`);
      if (reverses !== null) isKnown(id, reverses, false);
    }
    for (const { bill, credits } of lines) if (credits !== null && credits !== 'settled outside') isKnown(bill, credits.bill, false);
    for (const { id, reverses, settled } of payments) {
      if (reverses !== null) isKnown(id, reverses, false);
      for (const { item, opening } of settled) isKnown(id, documentOf.get(item), opening !== undefined);
      const mine = matches.filter(({ isUndo, reason, items: both }) => !isUndo && reason === null && both.some((item) => documentOf.get(item) === id));
      const pairs = (all: { item: string; amount: string }[]) => all.map(({ item, amount }) => `${item} ${number(amount)}`).sort().join();
      say(pairs(settled) === pairs(mine.map(({ items: both, amount }) => ({ item: both.find((item) => documentOf.get(item) !== id)!, amount }))), `${id}: what it settled is not what the matches say`);
    }
    for (const { match, isUndo, reason, amount, items: both, opening } of matches) {
      const name = `${isUndo ? 'the Undo of match' : 'match'} ${match}`;
      say(!rows.has(name), `${name} is exported twice`);
      rows.add(name);
      for (const item of both) isKnown(name, documentOf.get(item), opening.some((one) => one.item === item));
      const isMinus = reason !== null && number(items.find(({ id }) => id === both[0])?.amount ?? '0') < 0n;
      say(number(amount) < 0n === (isMinus !== isUndo), `${name} has the wrong sign: ${amount}`);
    }
    for (const { match, date } of matches.filter(({ isUndo }) => isUndo)) {
      say(rows.has(`match ${match}`), `the Undo of match ${match} is exported without the match`);
      say(!matches.some((one) => one.match === match && !one.isUndo && one.date.slice(0, 7) === date.slice(0, 7)), `match ${match} and its Undo are of one month and in the same export`);
    }
    for (const journal of journals) say(outOfBalance(journal) === '0', `the journal of ${journal.through} is out of balance by ${outOfBalance(journal)}`);
    // Rule 91: oldest first, and a closing through a day in between has a second entry, the opposite of its first, on the next later day that had a journal.
    const firsts = journals.filter(({ date }) => date === undefined);
    say(firsts.every(({ through }, at) => at === 0 || firsts[at - 1].through < through), `journals of ${firsts.map(({ through }) => through).join(', ')} are not in order`);
    const due = firsts.flatMap((first) => {
      const later = closed.includes(first.through) ? undefined : closed.filter((day) => day > first.through).sort()[0];
      closed.push(first.through);
      return later === undefined ? [first] : [first, { through: first.through, date: later, lines: opposite(first.lines) }];
    });
    const shown = (some: Journal[]) => some.map(({ through, date }) => (date === undefined ? through : `${through} on ${date}`)).join(', ');
    say(shown(journals) === shown(due), `there are journals of ${shown(journals)}, and not of ${shown(due)}`);
    journals.forEach(({ through, date, lines }, at) => {
      if (date !== undefined && at < due.length) say(sameLines(lines, due[at].lines), `the second entry of ${through} is not the opposite of the first`);
    });
  }
  return found;
}

/**
 * What is in no export and should be, right after an export through a day was made: documents by their number, and matches. Left out are
 * only a document and its reversal of the same month with every match of either, a match and its Undo of the same month, the match of an
 * *opening* item with its reversal, and what is *opening* or *settled outside*. What was posted while an export was being made may also be
 * in the next one, so ask after that.
 */
export function inNoExport({ items, bills, payments }: Pick<MoneyBooks, 'items' | 'bills' | 'payments'>, matches: Matched[], sheets: Sheets[], through: Day): string[] {
  const isSameMonth = (a: Day, b: Day) => a.slice(0, 7) === b.slice(0, 7);
  const there = new Set(sheets.flatMap((one) => [...one.bills, ...one.payments]).map(({ id }) => id));
  const rows = new Set(sheets.flatMap((one) => one.matches).map(({ match, isUndo }) => `${isUndo} ${match}`));
  const due = [...bills.filter(({ kind }) => kind === 'bill' || kind === 'credit'), ...payments].filter(({ id, status, date }) => status !== 'draft' && date <= through && !there.has(id));
  const leftOut = new Set(due.filter(({ id, date, reverses }) => due.some((other) => (other.id === reverses || other.reverses === id) && isSameMonth(other.date, date))).map(({ id }) => id));

  const documentOf = new Map(items.map(({ id, document }) => [id, document]));
  const openings = new Set(bills.filter(({ kind }) => kind === 'opening').map(({ id }) => id));
  const reversesOpening = new Set(bills.filter(({ reverses }) => reverses !== null && openings.has(reverses)).map(({ id }) => id));
  const missing = matches.flatMap(({ number: match, items: both, date, undone }) => {
    if (both.some((item) => leftOut.has(documentOf.get(item)!) || reversesOpening.has(documentOf.get(item)!))) return [];
    if (undone !== null && undone <= through && isSameMonth(date, undone) && !rows.has(`false ${match}`)) return [];
    return [
      ...(date <= through && !rows.has(`false ${match}`) ? [`match ${match}`] : []),
      ...(undone !== null && undone <= through && !rows.has(`true ${match}`) ? [`the Undo of match ${match}`] : []),
    ];
  });
  return [...due.filter(({ id }) => !leftOut.has(id)).map(({ id }) => id), ...missing];
}

export const sheetsOf = ({ money }: Model): Sheets[] => money.exports().filter(({ status }) => status === 'made').map(({ id }) => money.exported(id));
