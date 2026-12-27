/** What holds for exports whatever happened before them (rules 90 and 91), for the rows of the app as well as for those of the model. */
import { outOfBalance } from './cost-holds';
import { parseDecimal } from './decimal';
import type { Model } from './model';
import type { MoneyBooks } from './money-holds';
import type { Day } from './stock';

const number = (value: string) => parseDecimal(value)!;
type Sheets = ReturnType<Model['money']['exported']>;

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
      say(number(net) + number(tax) === number(total), `${id}: ${net} and ${tax} are not ${total}`);
      const parts = [...lines, ...taxes.map(({ bill, tax: amount }) => ({ bill, amount }))].filter(({ bill }) => bill === id);
      say(sum(parts.map(({ amount }) => amount)) === number(total), `${id}: its lines and taxes are not ${total}`);
      if (reverses !== null) isKnown(id, reverses, false);
    }
    for (const { bill, credits } of lines) if (credits !== null && credits !== 'settled outside') isKnown(bill, credits.bill, false);
    for (const { id, reverses, settled } of payments) {
      if (reverses !== null) isKnown(id, reverses, false);
      for (const { item, opening } of settled) isKnown(id, documentOf.get(item), opening !== undefined);
    }
    for (const { match, isUndo, items: both, opening } of matches) {
      const name = `${isUndo ? 'the Undo of match' : 'match'} ${match}`;
      say(!rows.has(name), `${name} is exported twice`);
      rows.add(name);
      for (const item of both) isKnown(name, documentOf.get(item), opening.some((one) => one.item === item));
    }
    for (const journal of journals) say(outOfBalance(journal) === '0', `the journal of ${journal.through} is out of balance by ${outOfBalance(journal)}`);
    closed.push(...journals.map(({ through }) => through));
    say(journals.every(({ through }, at) => at === 0 || journals[at - 1].through < through), `journals of ${closed.join(', ')} are not in order`);
  }
  return found;
}

/**
 * What is in no export and should be, right after an export through a day was made: only a document and its reversal of the same month are
 * left out, and what is *opening* or *settled outside*.
 */
export const inNoExport = ({ bills, payments, exports }: MoneyBooks, through: Day): string[] => {
  const there = new Set(exports.flat());
  const due = [...bills.filter(({ kind }) => kind === 'bill' || kind === 'credit'), ...payments].filter(({ status, date }) => status !== 'draft' && date <= through);
  const cancelsOut = (id: string, date: Day, reverses: string | null) =>
    due.some((other) => (other.id === reverses || other.reverses === id) && other.date.slice(0, 7) === date.slice(0, 7) && !there.has(other.id));
  return due.filter(({ id, date, reverses }) => !there.has(id) && !cancelsOut(id, date, reverses)).map(({ id }) => id);
};

export const sheetsOf = ({ money }: Model): Sheets[] => money.exports().filter(({ status }) => status === 'made').map(({ id }) => money.exported(id));
