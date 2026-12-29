/** What conversions are worth: the window *What it is worth* and the report *Conversion Costs*, rules 365 and 372 of docs/stages/07/design.md, written from the design alone. */
import type { Converting } from './converting';
import { formatDecimal, PLACES } from './decimal';
import { addDays } from './money-data';
import { ADMINISTRATOR, may } from './roles';
import { divide } from './sharing';
import { refuse, type Day, type Stock } from './stock';
import { worthOf, type Valuation } from './valuation';

const ONE = 10n ** BigInt(PLACES);
const LAST_DAY = '9999-12-31';
const SHOWN = 200;

export interface CostLine { conversion: string; date: Day; line: number; item: string; quantity: string; before: string | null; cameInAt: string; times: string | null }

export function createConvertingCosts(stock: Stock['inside'], { conversions }: Converting['inside'], through: (day: Day) => Valuation, isValued: (row: number) => boolean) {
  const { answer, ledger } = stock;
  const allowed = (by: Parameters<typeof may>[0]) => (may(by, 'read what goods cost') ? undefined : refuse('role', `${by.join(', ') || 'nobody'} may not read what goods cost`));
  /** The rows of a document, by line. */
  const rowsOf = (document: string) => new Map(ledger.flatMap((row, index) => (row.document === document ? [[row.line, index] as const] : [])));

  /** For each line what it left or came in at; `costNotKnown` in an empty ring. */
  const worth = (id: string, day: Day = LAST_DAY) => {
    const { rows, costNotKnown } = through(day);
    const lines = [...rowsOf(id)].map(([line, index]) => ({ line, item: ledger[index].item, worth: worthOf(rows.get(index)) }));
    return { worth: formatDecimal(-lines.reduce((all, one) => (one.worth < 0n ? all + one.worth : all), 0n)), lines: lines.map((one) => ({ ...one, worth: formatDecimal(one.worth) })), costNotKnown: costNotKnown.has(id) };
  };

  interface Compared { conversion: string; number: number; date: Day; line: number; item: string; quantity: bigint; worth: bigint; forNothing: boolean; before: { value: bigint; quantity: bigint } | null }
  /** a ÷ b against c ÷ d, the larger first. */
  const larger = ([a, b]: [bigint, bigint], [c, d]: [bigint, bigint]) => (a * d > c * b ? -1 : a * d < c * b ? 1 : 0);
  /** How far off it is: *times before*, or 1 ÷ it where that is below 1. */
  const farOff = ({ worth: value, quantity, before }: Compared): [bigint, bigint] => {
    const [top, bottom] = [value * before!.quantity, quantity * before!.value];
    return top < bottom ? [bottom, top] : [top, bottom];
  };
  const report = ({ from, through: last, item }: { from: Day; through: Day; item?: string }) => {
    const { rows } = through(LAST_DAY);
    let notValued = 0;
    const lines: Compared[] = [...conversions.values()].flatMap(({ id, date, status, posted, shareBy }, number) => {
      if (status !== 'posted' || date < from || date > last) return [];
      const its = rowsOf(id);
      return posted!.filter((one) => one.side === 'in' && (item === undefined || one.item === item)).flatMap((one) => {
        const row = its.get(one.line)!;
        if (!isValued(row)) {
          notValued++;
          return [];
        }
        const morning = through(addDays(date, -1)).items.get(one.item);
        const before = morning && morning.quantity > 0n ? morning : morning?.known ?? null;
        return [{ conversion: id, number, date, line: one.line, item: one.item, quantity: one.base, worth: worthOf(rows.get(row)), forNothing: shareBy === 'typed shares' && Number(one.share) === 0, before }];
      });
    });
    const inOrder = (a: Compared, b: Compared) => a.number - b.number || a.line - b.line;
    const show = ({ conversion, date, line, item: code, quantity, worth: value, before }: Compared): CostLine => ({
      conversion, date, line, item: code, quantity: formatDecimal(quantity), cameInAt: formatDecimal(divide(value * ONE, quantity)),
      before: before && formatDecimal(divide(before.value * ONE, before.quantity)),
      times: before && before.value > 0n ? formatDecimal(divide(value * before.quantity * ONE, quantity * before.value, 1000n)) : null,
    });
    const table = (all: Compared[]) => {
      const shown = item === undefined ? all.slice(0, SHOWN) : all;
      return { lines: shown.map(show), more: all.length - shown.length };
    };
    const hadCost = ({ before }: Compared) => before !== null && before.value > 0n;
    return {
      compared: table(lines.filter(hadCost).sort((a, b) => Number(a.forNothing) - Number(b.forNothing) || Number(b.worth === 0n) - Number(a.worth === 0n)
        || (a.worth === 0n ? 0 : larger(farOff(a), farOff(b))) || inOrder(a, b))),
      without: table(lines.filter((one) => !hadCost(one)).sort((a, b) => (a.worth === b.worth ? inOrder(a, b) : a.worth > b.worth ? -1 : 1))),
      notValued,
    };
  };

  return {
    /** *What it is worth*, or a refusal for whoever may not read the value ledger. */
    worth: (id: string, by = ADMINISTRATOR) => {
      const refused = answer(() => void allowed(by));
      return refused.ok ? worth(id) : refused;
    },
    /** *Conversion Costs*; the current month when no period is given. */
    report: ({ from, through: last, item }: { from?: Day; through?: Day; item?: string } = {}, by = ADMINISTRATOR) => {
      const refused = answer(() => void allowed(by));
      const month = stock.dayOf(stock.now()).slice(0, 7);
      return refused.ok ? report({ from: from ?? `${month}-01`, through: last ?? `${month}-31`, item }) : refused;
    },
  };
}
