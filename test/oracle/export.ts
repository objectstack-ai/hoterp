/**
 * What an export to the accounting software holds: rules 90 to 92 of docs/stages/03/design.md, written from the design alone.
 * What a cost journal books is in `cost.ts`. ⛔ A card that writes posting code does not edit it.
 */
import type { Bills } from './bills';
import type { Journal, StoredJournal } from './cost';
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
  status: 'being made' | 'made' | 'being taken back' | 'taken back';
  documents: Set<string>;
  matches: Set<string>;
  journals: StoredJournal[];
  sheets: ReturnType<typeof nothing>;
}
interface ExportedBill {
  id: string; side: Side; kind: 'bill' | 'credit'; partner: string; date: Day; due: Day | null; currency: string; net: string; tax: string; total: string; company: string; reverses: string | null;
}
interface ExportedPayment {
  id: string; kind: string; partner: string; date: Day; account: string; currency: string; amount: string; inAccount: string | null; reverses: string | null;
  /** What it is matched with by the matches in the same export, by open item. `opening`: that it is one, with the number that it had before. */
  settled: { item: string; amount: string; opening?: string }[];
}
const nothing = () => ({
  customers: [] as string[],
  suppliers: [] as string[],
  /** Of both sides. A reversal has the opposite amounts. A credit has them above zero, and says what it is (rule 91). `net` and `tax` are what its lines and its taxes here come to. */
  bills: [] as ExportedBill[],
  /** `amount` with the line's tax where that counts as cost. */
  lines: [] as { bill: string; line: number; account: string | null; amount: string; credits: { bill: string; line: number } | 'settled outside' | null }[],
  /** One row for a rate on a bill, without those that count as cost. */
  taxes: [] as { bill: string; rate: string; taxed: string; tax: string }[],
  payments: [] as ExportedPayment[],
  matches: [] as ExportedMatch[],
  /** The cost journals, in order of the day that they close. One without lines says that nothing has changed. */
  journals: [] as Journal[],
});

const MAX_BILLS = 100;
/** Fewer than this in a file. */
const ROWS = 1000;

export function createExports(stock: Stock['inside'], data: MoneyData['inside'], owed: Owed['inside'], bills: Bills['inside'],
  journalsThrough: (last: Day, earlier: StoredJournal[]) => StoredJournal[], { set, act }: Undo) {
  const { allow, known } = stock;
  const books = { exports: [] as StoredExport[] };
  const inForce = () => books.exports.filter(({ status }) => status !== 'taken back');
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

  /** Rule 60: what an *opening* item was called before, for the accounting software has it from the change-over. */
  const openingOf = (item: string) => (owed.itemOf(item).kind === 'opening' ? { opening: owed.itemOf(item).reference! } : {});

  /** Rule 91. */
  const write = ({ documents, rows }: ReturnType<typeof collect>, journals: StoredJournal[]) => {
    const sheets = nothing();
    const parties = { sales: new Set<string>(), purchase: new Set<string>() };
    for (const id of [...documents].sort(compare)) {
      const bill = bills.books.bills.get(id);
      if (bill) {
        const { side, kind, partner, date, due, currency, total, company, reverses, posted, taxes } = bill;
        const show = (value: bigint) => formatDecimal(reverses === null ? value : -value);
        const taxed = taxes.reduce((sum, { rate, tax }) => (countsAsCost(side, rate) ? sum : sum + tax), 0n);
        parties[side].add(partner);
        sheets.bills.push({ id, side, kind: kind as 'bill' | 'credit', partner, date, due, currency, net: show(total - taxed), tax: show(taxed), total: show(total), company: show(company), reverses });
        for (const { line, amount, tax, taxRate, category, item, credits } of posted) {
          const isCost = countsAsCost(side, taxRate);
          const account = category !== null ? data.categoryOf(category).account ?? null : data.accountOf(side, item!);
          sheets.lines.push({ bill: id, line, account, amount: show(isCost ? amount + tax : amount), credits: credits && (bills.billOf(credits.bill).kind === 'settled outside' ? 'settled outside' : { ...credits }) });
        }
        for (const one of taxes) if (!countsAsCost(side, one.rate)) sheets.taxes.push({ bill: id, rate: one.rate, taxed: show(one.taxed), tax: show(one.tax) });
        continue;
      }
      const { kind, partner, date, account, currency, amount, inAccount, reverses } = known(owed.books.payments.get(id), id);
      const show = (value: bigint) => formatDecimal(reverses === null ? value : -value);
      parties[kind === 'received' || kind === 'paid back' ? 'sales' : 'purchase'].add(partner);
      const mine = [...owed.books.items.values()].filter(({ document }) => document === id).map((item) => item.id);
      const settled = rows.filter(({ match: { items, reason }, isUndo }) => !isUndo && reason === null && items.some((item) => mine.includes(item)))
        .map(({ match: { items, amount: matched } }) => {
          const item = items.find((one) => !mine.includes(one))!;
          return { item, amount: formatDecimal(matched), ...openingOf(item) };
        });
      sheets.payments.push({ id, kind, partner, date, account, currency, amount: show(amount), inAccount: inAccount === null ? null : show(inAccount), reverses, settled });
    }
    sheets.customers = [...parties.sales].sort(compare);
    sheets.suppliers = [...parties.purchase].sort(compare);
    sheets.matches = rows.map(({ match: { items, amount, date, reason, number, undone }, isUndo }) => (
      { items: [...items], opening: items.map(owed.itemOf).filter(({ kind }) => kind === 'opening').map(({ id, reference }) => ({ item: id, reference: reference! })), amount: formatDecimal(isUndo ? -amount : amount), date: isUndo ? undone! : date, reason, match: number, isUndo }
    ));
    sheets.journals = journals.map(({ through, lines }) => ({ through, lines }));
    return sheets;
  };

  const exportOf = (id: string) => known(books.exports.find((one) => one.id === id), `the export ${id}`);

  const isEmpty = ({ sheets: { bills: papers, payments, matches, journals } }: StoredExport) =>
    papers.length + payments.length + matches.length + journals.filter(({ lines }) => Object.keys(lines).length > 0).length === 0;
  const refuseWhileBusy = () => {
    const busy = books.exports.find(({ status }) => status.startsWith('being'));
    if (busy) refuse(90, `${busy.id} is ${busy.status}`);
  };
  /** An export holds what there is at this moment. What is entered while it is being made waits for a later one. */
  const begin = (id: string, through: Day, by: PermissionSet[]) => {
    allow(by, 'make an export');
    if (books.exports.some((one) => one.id === id)) throw new Error(`${id} is taken`);
    if (through > stock.dayOf(stock.now())) refuse(90, `${through} is later than today`);
    refuseWhileBusy();
    const found = collect(through);
    const journals = journalsThrough(through, inForce().flatMap((one) => one.journals));
    set(books, { exports: [...books.exports, { id, through, status: 'being made', documents: found.documents, matches: new Set(found.rows.map(keyOf)), journals, sheets: write(found, journals) }] });
  };
  /** Only the newest one that is in force. */
  const beginToTakeBack = (id: string | null, by: PermissionSet[]) => {
    allow(by, 'take back an export');
    refuseWhileBusy();
    const newest = inForce().at(-1);
    if (!newest || (id !== null && exportOf(id) !== newest)) refuse(90, `${id ?? 'There'} is not the newest export`);
    set(newest!, { status: 'being taken back' });
  };
  const finish = () => {
    const busy = known(books.exports.find(({ status }) => status.startsWith('being')), 'an export that is worked on');
    set(busy, { status: busy.status === 'being made' ? 'made' : 'taken back' });
  };

  const calls = {
    makeExport: (id: string, through: Day, by: PermissionSet[] = ADMINISTRATOR) => act(() => {
      begin(id, through, by);
      finish();
    }),
    /** `null` for the newest one. */
    takeBackExport: (id: string | null, by: PermissionSet[] = ADMINISTRATOR) => act(() => {
      beginToTakeBack(id, by);
      finish();
    }),
    /** The two buttons for what happens beside them, until `finishExport` ends the one that is worked on. */
    beginExport: (id: string, through: Day, by: PermissionSet[] = ADMINISTRATOR) => act(() => begin(id, through, by)),
    beginToTakeBackExport: (id: string, by: PermissionSet[] = ADMINISTRATOR) => act(() => beginToTakeBack(id, by)),
    finishExport: () => act(finish),
    /** Whether its files can be downloaded: only those of an export that is made. */
    downloadExport: (id: string, by: PermissionSet[] = ADMINISTRATOR) => act(() => {
      // Whoever makes an export downloads it.
      allow(by, 'make an export');
      if (exportOf(id).status !== 'made') refuse(90, `${id} is ${exportOf(id).status}`);
    }),
    /** `closings`: the days closed that its journals took, also those without a change. */
    exports: () => books.exports.map((one) => ({ id: one.id, through: one.through, status: one.status, isEmpty: isEmpty(one), closings: one.journals.map(({ through }) => through) })),
    /** The standard spreadsheets, as they were when the export was made. */
    exported: (id: string) => structuredClone(exportOf(id).sheets),
    /** Rule 92: the bills to customers of each file, in order of number, and what else is entered by hand: documents and `matches`. The cost journal has its own file. */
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
