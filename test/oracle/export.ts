/**
 * What an export to the accounting software holds: rules 90 to 92 of docs/stages/03/design.md, without the cost journal, written from
 * the design alone. ⛔ A card that writes posting code does not edit it.
 */
import type { Bills } from './bills';
import { formatDecimal } from './decimal';
import type { Match, Owed, Side } from './money';
import type { MoneyData } from './money-data';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import { compare, refuse, type Day, type Stock } from './stock';
import type { Undo } from './undo';

/** A match or write-off, or its Undo, which goes out as a row of its own. */
interface MatchRow { match: Match; isUndo: boolean }
export interface ExportedMatch {
  /** Two open items, or one of a write-off. */
  items: string[];
  /** Those of them that say *opening*, with the number that each had before: the accounting software has them from the change-over. */
  opening: { item: string; reference: string }[];
  amount: string;
  date: Day;
  reason: string | null;
  match: number;
  isUndo: boolean;
}
interface StoredExport {
  id: string;
  through: Day;
  status: 'made' | 'taken back';
  documents: Set<string>;
  matches: Set<string>;
  sheets: ReturnType<typeof nothing>;
}
interface ExportedBill {
  id: string; side: Side; kind: 'bill' | 'credit'; partner: string; date: Day; due: Day | null; currency: string; net: string; tax: string; total: string; company: string; reverses: string | null;
}
interface ExportedPayment {
  id: string; kind: string; partner: string; date: Day; account: string; currency: string; amount: string; inAccount: string | null; reverses: string | null;
  /** What it is matched with by the matches in the same export, by open item. */
  settled: { item: string; amount: string }[];
}
const nothing = () => ({
  customers: [] as string[],
  suppliers: [] as string[],
  /** Of both sides. A reversal has the opposite amounts. A credit has them above zero, and says what it is (rule 91). */
  bills: [] as ExportedBill[],
  /** `amount` with the line's tax where that counts as cost. */
  lines: [] as { bill: string; line: number; account: string | null; amount: string; credits: { bill: string; line: number } | 'settled outside' | null }[],
  /** One row for a rate on a bill, without those that count as cost. */
  taxes: [] as { bill: string; rate: string; taxed: string; tax: string }[],
  payments: [] as ExportedPayment[],
  matches: [] as ExportedMatch[],
});

const MAX_BILLS = 100;
/** Fewer than this in a file. */
const ROWS = 1000;

export function createExports(stock: Stock['inside'], data: MoneyData['inside'], owed: Owed['inside'], bills: Bills['inside'], { set, act }: Undo) {
  const { allow, known } = stock;
  const books = { exports: [] as StoredExport[] };
  const inForce = () => books.exports.filter(({ status }) => status === 'made');
  const keyOf = ({ match, isUndo }: MatchRow) => `${isUndo ? 'undo' : 'match'} ${match.number}`;

  const isSameMonth = (a: Day, b: Day) => a.slice(0, 7) === b.slice(0, 7);

  /** Rule 90. */
  const collect = (through: Day) => {
    const isOut = (id: string) => inForce().some(({ documents }) => documents.has(id));
    const documents = [
      ...bills.allBills().filter(({ kind }) => kind === 'bill' || kind === 'credit'),
      ...owed.books.payments.values(),
    ].filter(({ id, status, date }) => status !== 'draft' && date <= through && !isOut(id));
    // Those that meet a reversal of the same calendar month here are left out, both of them, with everything that hangs on either.
    const leftOut = new Set(documents.flatMap(({ id, date, reverses }) => {
      const original = documents.find((one) => one.id === reverses);
      return original && isSameMonth(original.date, date) ? [id, original.id] : [];
    }));
    const chosen = documents.filter(({ id }) => !leftOut.has(id));

    const rows = owed.books.matches.flatMap((match): MatchRow[] => [{ match, isUndo: false }, ...(match.undone === null ? [] : [{ match, isUndo: true }])])
      .filter((row) => (row.isUndo ? row.match.undone! : row.match.date) <= through && !inForce().some(({ matches }) => matches.has(keyOf(row))));
    // The accounting software has an *opening* item, but not its reversal.
    const isOpeningReversed = ({ items }: Match) => items.some((item) => {
      const reverses = bills.books.bills.get(owed.itemOf(item).document)?.reverses;
      return typeof reverses === 'string' && bills.billOf(reverses).kind === 'opening';
    });
    const chosenRows = rows.filter(({ match, isUndo }) => !isOpeningReversed(match) &&
      !(rows.some((other) => other.match === match && other.isUndo !== isUndo) && isSameMonth(match.date, match.undone!))
      && !match.items.some((item) => leftOut.has(owed.itemOf(item).document)));
    return { documents: new Set(chosen.map(({ id }) => id)), rows: chosenRows };
  };

  /** What a customer pays as tax is tax, whatever the rate says about cost. */
  const countsAsCost = (side: Side, rate: string | null) => side === 'purchase' && rate !== null && data.taxRateOf(rate).isCost;

  /** Rule 91. */
  const write = ({ documents, rows }: ReturnType<typeof collect>) => {
    const sheets = nothing();
    const parties = { sales: new Set<string>(), purchase: new Set<string>() };
    for (const id of [...documents].sort(compare)) {
      const bill = bills.books.bills.get(id);
      if (bill) {
        const { side, kind, partner, date, due, currency, net, total, company, reverses, posted, taxes } = bill;
        const show = (value: bigint) => formatDecimal(reverses === null ? value : -value);
        parties[side].add(partner);
        sheets.bills.push({ id, side, kind: kind as 'bill' | 'credit', partner, date, due, currency, net: show(net), tax: show(total - net), total: show(total), company: show(company), reverses });
        for (const { line, amount, tax, taxRate, category, item, credits } of posted) {
          const isCost = countsAsCost(side, taxRate);
          const account = category !== null ? data.categoryOf(category).account ?? null : data.accountOf(side, item!);
          sheets.lines.push({ bill: id, line, account, amount: show(isCost ? amount + tax : amount), credits: credits && (bills.billOf(credits.bill).kind === 'settled outside' ? 'settled outside' : { ...credits }) });
        }
        for (const { rate, taxed, tax } of taxes) if (!countsAsCost(side, rate)) sheets.taxes.push({ bill: id, rate, taxed: show(taxed), tax: show(tax) });
        continue;
      }
      const { kind, partner, date, account, currency, amount, inAccount, reverses } = known(owed.books.payments.get(id), id);
      const show = (value: bigint) => formatDecimal(reverses === null ? value : -value);
      parties[kind === 'received' || kind === 'paid back' ? 'sales' : 'purchase'].add(partner);
      const mine = [...owed.books.items.values()].filter(({ document }) => document === id).map((item) => item.id);
      const settled = rows.filter(({ match: { items, reason }, isUndo }) => !isUndo && reason === null && items.some((item) => mine.includes(item)))
        .map(({ match: { items, amount: matched } }) => ({ item: items.find((item) => !mine.includes(item))!, amount: formatDecimal(matched) }));
      sheets.payments.push({ id, kind, partner, date, account, currency, amount: show(amount), inAccount: inAccount === null ? null : show(inAccount), reverses, settled });
    }
    sheets.customers = [...parties.sales].sort(compare);
    sheets.suppliers = [...parties.purchase].sort(compare);
    sheets.matches = rows.map(({ match: { items, amount, date, reason, number, undone }, isUndo }) => (
      { items: [...items], opening: items.map(owed.itemOf).filter(({ kind }) => kind === 'opening').map(({ id, reference }) => ({ item: id, reference: reference! })), amount: formatDecimal(isUndo ? -amount : amount), date: isUndo ? undone! : date, reason, match: number, isUndo }
    ));
    return sheets;
  };

  const exportOf = (id: string) => known(books.exports.find((one) => one.id === id), `the export ${id}`);

  const calls = {
    makeExport: (id: string, through: Day, by: PermissionSet[] = ADMINISTRATOR) => act(() => {
      allow(by, 'make an export');
      if (books.exports.some((one) => one.id === id)) throw new Error(`${id} is taken`);
      if (through > stock.dayOf(stock.now())) refuse(90, `${through} is later than today`);
      const found = collect(through);
      set(books, { exports: [...books.exports, { id, through, status: 'made', documents: found.documents, matches: new Set(found.rows.map(keyOf)), sheets: write(found) }] });
    }),
    /** Only the newest one that is in force. */
    takeBackExport: (id: string, by: PermissionSet[] = ADMINISTRATOR) => act(() => {
      allow(by, 'take back an export');
      if (inForce().at(-1) !== exportOf(id)) refuse(90, `${id} is not the newest export`);
      set(exportOf(id), { status: 'taken back' });
    }),
    exports: () => books.exports.map(({ id, through, status }) => ({ id, through, status })),
    /** The standard spreadsheets, as they were when the export was made. */
    exported: (id: string) => structuredClone(exportOf(id).sheets),
    /** Rule 92: the bills to customers of each file, in order of number, and everything else of the export, which is entered by hand: documents and `matches`. */
    quickBooks: (id: string) => {
      const { sheets } = exportOf(id);
      const files: { bills: string[]; rows: number }[] = [];
      const byHand: string[] = [];
      for (const { id: bill, side, kind, reverses } of sheets.bills) {
        const mine = sheets.lines.filter((line) => line.bill === bill);
        if (side !== 'sales' || kind === 'credit' || reverses !== null || mine.some(({ amount }) => amount.startsWith('-'))) {
          byHand.push(bill);
          continue;
        }
        let file = files.at(-1);
        if (!file || file.bills.length === MAX_BILLS || file.rows + mine.length >= ROWS) files.push((file = { bills: [], rows: 0 }));
        file.bills.push(bill);
        file.rows += mine.length;
      }
      return { files, byHand: [...byHand, ...sheets.payments.map((payment) => payment.id)], matches: sheets.matches.map(({ match, isUndo }) => ({ match, isUndo })) };
    },
  };
  return { calls };
}
