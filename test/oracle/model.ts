/**
 * The stock rules of docs/stages/01/design.md a second time, to check posting against. Written from the design alone; "rule 14"
 * below is rule 14 there. ⛔ A card that writes posting code does not edit it.
 *
 * It keeps the ledger and no quantity derived from it: each one is added up from the rows when it is asked for. One call runs after
 * the other, and a refused call changes nothing.
 */
import { formatDecimal, parseDecimal, PLACES, roundHalfAway } from './decimal';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';

/** A calendar day, `2026-12-23`. */
export type Day = string;
type Decimal = string | number;

export interface Item { code: string; unit: string; decimals: number; batches?: boolean; group?: string; active?: boolean }
export interface Batch { item: string; number: string; expires?: Day }
export interface ReorderLevel { item: string; warehouse: string; minimum: Decimal; target: Decimal }

export interface MovementLine {
  /** Its number, which the system gives. When a draft is saved again, it says which line this is; without one the line is new. */
  line?: number;
  item: string;
  batch?: string;
  quantity: Decimal;
  unit?: string;
  unitCost?: Decimal;
}
export interface Movement {
  id: string;
  type: 'receipt' | 'issue' | 'transfer';
  reason?: string;
  /** Today when left out. */
  date?: Day;
  from?: string;
  to?: string;
  /** Posting asks for one when the reason is *other*. */
  note?: string;
  lines: MovementLine[];
}
type NumberedLine = MovementLine & { line: number };
export interface PostedLine extends NumberedLine { baseUnitsPerUnit: string; baseQuantity: string }

export interface LedgerRow {
  /** Position in the ledger, from 1. */
  row: number;
  date: Day;
  item: string;
  warehouse: string;
  batch: string | null;
  quantity: string;
  reason: string;
  document: string;
  line: number;
  /** The row this one reverses. */
  reverses: number | null;
  postedAt: number;
}
export interface Balance { item: string; warehouse: string; batch: string | null; onHand: string }
/** Rule 22a: when goods were last counted, by which posted count, and since when they are to be counted again. */
export interface Counting {
  item: string;
  warehouse: string;
  batch: string | null;
  countedAt: number;
  count: string;
  againSince: number | null;
}
export interface Notice { item: string; warehouse: string; usable: string; suggested: string }

/** A rule by its number, the role table, or the design's description of the document (its warehouses, reason and cost). */
export type Broken = number | 'role' | 'document';
export interface Shortage { item: string; warehouse: string; batch: string | null; asked: string; onHand: string }
/** Goods to count again. A movement also names the warehouse and the count that it came after. */
export interface Again { item: string; batch: string | null; warehouse?: string; count?: string }
export type Answer =
  | {
      ok: true;
      /** Done, but these are to be counted again: rule 22a for a movement, what Post would refuse by rule 13, 22 or 23 for a count. */
      again?: Again[];
    }
  | {
      ok: false;
      /** What refuses it. When several rules do, the first one found: compare whether both refuse, not which rule. */
      rule: Broken;
      says: string;
      /** Rule 6: what is not there. */
      short?: Shortage[];
      /** Rule 14: the first day that would end below zero, and with how much. */
      day?: Day;
      left?: string;
      /** Rules 13, 22 and 23 for a count: what to count again. */
      again?: Again[];
    };

export const REASONS = {
  receipt: ['purchase', 'returned by customer', 'made', 'brought back', 'opening stock', 'found', 'other'],
  issue: ['sale', 'returned to supplier', 'used in making', 'own use', 'sample', 'scrap', 'other'],
};
export const CORRECTIONS = ['opening stock', 'found', 'scrap', 'other'];
const MAX_LINES = 500;

class Refusal extends Error {
  constructor(readonly rule: Broken, message: string, readonly details: Pick<Extract<Answer, { ok: false }>, 'short' | 'day' | 'left' | 'again'> = {}) {
    super(message);
  }
}
const refuse = (...why: ConstructorParameters<typeof Refusal>): never => {
  throw new Refusal(...why);
};

interface Row extends Omit<LedgerRow, 'row' | 'quantity'> { quantity: bigint }
type Change = Omit<Row, 'document' | 'postedAt'>;
interface StoredItem extends Item { units: Map<string, bigint> }
interface StoredMovement extends Movement {
  /** In order of their numbers. */
  lines: NumberedLine[];
  /** The highest number given so far. That of a deleted line is not given again. */
  lastLine: number;
  date: Day;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses?: string;
  postedLines?: PostedLine[];
}
/** `system` is what the last Work Out Differences or Post found. */
interface CountLine { item: string; batch: string | null; counted: bigint | null; countedOn: number | null; system?: bigint }
interface StoredCount { id: string; warehouse: string; group?: string; countedAt: number | null; status: 'draft' | 'posted'; lines: CountLine[] }
interface StoredLevel { item: string; warehouse: string; minimum: bigint; target: bigint; usable: bigint | null; low: boolean; suggested: bigint | null }

const keyOf = (...parts: (string | null)[]) => JSON.stringify(parts);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const total = (rows: { quantity: bigint }[]) => rows.reduce((sum, row) => sum + row.quantity, 0n);

export interface ModelOptions {
  /** The organization's time zone. */
  timeZone?: string;
  /** The moment of the call, in milliseconds. */
  now?: () => number;
}
export type Model = ReturnType<typeof createModel>;

export function createModel({ timeZone = 'UTC', now = Date.now }: ModelOptions = {}) {
  const calendar = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayOf = (moment: number): Day => calendar.format(moment);

  const items = new Map<string, StoredItem>();
  const parentGroups = new Map<string, string | undefined>();
  const warehouses = new Map<string, { active: boolean }>();
  const batches = new Map<string, Batch>();
  const levels = new Map<string, StoredLevel>();
  const movements = new Map<string, StoredMovement>();
  const counts = new Map<string, StoredCount>();
  const countings = new Map<string, Counting>();
  const closings: Day[] = [];
  const ledger: Row[] = [];

  // ---- Shared checks ----

  const answer = (work: () => Again[] | void): Answer => {
    try {
      const again = work() ?? [];
      return again.length > 0 ? { ok: true, again } : { ok: true };
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return { ok: false, rule: error.rule, says: error.message, ...error.details };
    }
  };
  const allow = (by: PermissionSet[], act: Act) => {
    if (!may(by, act)) refuse('role', `${by.join(', ') || 'nobody'} may not ${act}`);
  };
  /** For a mistake of the test, which is not an answer of the rules. */
  const known = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) throw new Error(`The model does not know ${what}`);
    return value;
  };
  const itemOf = (code: string) => known(items.get(code), `item ${code}`);
  const warehouseOf = (code: string) => known(warehouses.get(code), `warehouse ${code}`);
  const movementOf = (id: string) => known(movements.get(id), `movement ${id}`);
  const countOf = (id: string) => known(counts.get(id), `count ${id}`);

  const limitDecimals = (value: Decimal, rule: Broken, what: string): bigint =>
    parseDecimal(value) ?? refuse(rule, `${what} has more than ${PLACES} decimals: ${value}`);
  /** The smallest quantity of an item. */
  const stepOf = (item: Item) => 10n ** BigInt(PLACES - item.decimals);

  const rowsOf = (item: string, warehouse: string, batch: string | null) =>
    ledger.filter((row) => row.item === item && row.warehouse === warehouse && row.batch === batch);

  /** Rows of the ledger, up to the end of a day, per item, warehouse and batch. */
  const sums = (through?: Day) => {
    const found = new Map<string, { item: string; warehouse: string; batch: string | null; quantity: bigint }>();
    for (const { item, warehouse, batch, quantity, date } of ledger) {
      if (through !== undefined && date > through) continue;
      const key = keyOf(item, warehouse, batch);
      const sum = found.get(key) ?? { item, warehouse, batch, quantity: 0n };
      sum.quantity += quantity;
      found.set(key, sum);
    }
    return [...found.values()]
      .filter((sum) => sum.quantity !== 0n)
      .sort((a, b) => compare(a.item, b.item) || compare(a.warehouse, b.warehouse) || compare(a.batch ?? '', b.batch ?? ''));
  };

  /** Rule 13. */
  const isClosed = (date: Day) => date <= (closings.at(-1) ?? '');
  /** Rules 12 and 13. */
  const checkDate = (date: Day) => {
    if (date > dayOf(now())) refuse(12, `${date} is later than today`);
    if (isClosed(date)) refuse(13, `${date} is closed, through ${closings.at(-1)}`);
  };
  /** Rule 10. */
  const checkLineCount = ({ length }: unknown[]) => {
    if (length < 1 || length > MAX_LINES) refuse(10, `A document is posted with 1 to ${MAX_LINES} lines, not ${length}`);
  };
  /** Rule 11. */
  const checkWarehouse = (code: string) => {
    if (!warehouseOf(code).active) refuse(11, `Warehouse ${code} is inactive`);
  };
  /** Rule 15. */
  const checkBatch = (item: Item, batch: string | null) => {
    if (item.batches && batch === null) refuse(15, `${item.code} needs a batch`);
    if (!item.batches && batch !== null) refuse(15, `${item.code} takes no batch`);
    if (batch !== null && !batches.has(keyOf(item.code, batch))) refuse(15, `${batch} is not a batch of ${item.code}`);
  };

  /** Rules 1 and 2. */
  const convert = (line: MovementLine) => {
    const item = itemOf(line.item);
    const quantity = limitDecimals(line.quantity, 1, 'The quantity');
    if (quantity <= 0n) refuse(1, `The quantity is not above zero: ${line.quantity}`);
    const step = stepOf(item);
    const one = 10n ** BigInt(PLACES);
    if (line.unit === undefined || line.unit === item.unit) {
      if (quantity % step !== 0n) refuse(2, `${line.quantity} ${item.unit} has more decimals than ${item.code}`);
      return { perUnit: one, base: quantity };
    }
    const perUnit = item.units.get(line.unit) ?? refuse(2, `${item.code} is not handled in ${line.unit}`);
    // quantity × perUnit counts in ten decimals, so the step it is rounded to does too.
    const exact = quantity * perUnit;
    if (item.decimals === 0 && exact % (step * one) !== 0n) refuse(2, `${line.quantity} ${line.unit} is not a whole number of ${item.unit}`);
    const base = roundHalfAway(exact, step * one) / one;
    if (base === 0n) refuse(2, `${line.quantity} ${line.unit} rounds to zero`);
    return { perUnit, base };
  };

  /** Rule 14: the first day, from `date` on, that taking out the quantity would leave below zero. */
  const firstDayBelowZero = ({ item, warehouse, batch, quantity, date }: Pick<Change, 'item' | 'warehouse' | 'batch' | 'quantity' | 'date'>) => {
    const rows = rowsOf(item, warehouse, batch);
    const days = new Set([date, ...rows.map((row) => row.date).filter((day) => day > date)]);
    return [...days].sort()
      .map((day) => ({ day, left: total(rows.filter((row) => row.date <= day)) + quantity }))
      .find(({ left }) => left < 0n);
  };

  /**
   * Rules 5, 6, 7 and 14, then the ledger rows, and returns when they were posted. Everything that can refuse a document comes
   * before the first row. Changes of the same goods have the same date.
   */
  const write = (document: string, changes: Change[]): number => {
    const totals = new Map<string, Change>();
    for (const change of changes) {
      const key = keyOf(change.item, change.warehouse, change.batch);
      totals.set(key, { ...change, quantity: (totals.get(key)?.quantity ?? 0n) + change.quantity });
    }
    const out = [...totals.values()].filter((change) => change.quantity < 0n);
    const short = out.flatMap(({ item, warehouse, batch, quantity }) => {
      const onHand = total(rowsOf(item, warehouse, batch));
      return onHand + quantity < 0n ? [{ item, warehouse, batch, asked: formatDecimal(-quantity), onHand: formatDecimal(onHand) }] : [];
    });
    if (short.length > 0) {
      const says = short.map((s) => `${s.item}${s.batch === null ? '' : ` ${s.batch}`} in ${s.warehouse}: ${s.asked} asked, ${s.onHand} on hand`);
      refuse(6, says.join('; '), { short });
    }
    for (const change of out) {
      const gap = firstDayBelowZero(change);
      if (!gap) continue;
      const left = formatDecimal(gap.left);
      refuse(14, `${change.item} in ${change.warehouse} would end ${gap.day} with ${left}`, { day: gap.day, left });
    }
    const postedAt = now();
    ledger.push(...changes.map((change) => ({ ...change, document, postedAt })));
    return postedAt;
  };

  // ---- Movements ----

  /** Rule 22a: marks the goods whose last counting may already have seen a movement, and names them. */
  const markAgain = (changes: Change[], postedAt: number, mayHaveSeen: (countedAt: number) => boolean): Again[] =>
    [...new Set(changes.map(({ item, warehouse, batch }) => keyOf(item, warehouse, batch)))].flatMap((key) => {
      const counting = countings.get(key);
      if (!counting || !mayHaveSeen(counting.countedAt)) return [];
      counting.againSince ??= postedAt;
      const { item, warehouse, batch, count } = counting;
      return [{ item, warehouse, batch, count }];
    });

  /** What a draft needs before it can be saved. Everything else is checked when it is posted. */
  const checkDraft = ({ type, reason, from, to }: Movement) => {
    if (type === 'transfer' ? reason !== undefined : !REASONS[type].includes(reason ?? '')) refuse('document', `Not a reason for a ${type}: ${reason}`);
    if ((type !== 'receipt') !== (from !== undefined)) refuse('document', `The from warehouse does not fit a ${type}`);
    if ((type !== 'issue') !== (to !== undefined)) refuse('document', `The to warehouse does not fit a ${type}`);
  };

  const checkLine = (line: MovementLine, { type, reason, date }: StoredMovement, by: PermissionSet[]) => {
    const item = itemOf(line.item);
    if (type === 'receipt' && item.active === false) refuse(11, `${item.code} is inactive`);
    checkBatch(item, line.batch ?? null);
    const expires = line.batch === undefined ? undefined : batches.get(keyOf(item.code, line.batch))?.expires;
    if (type === 'issue' && expires !== undefined && reason !== 'scrap' && reason !== 'returned to supplier') {
      if (date > expires) refuse(16, `${item.code} ${line.batch} expired on ${expires}`);
      if (dayOf(now()) > expires) allow(by, 'post an issue of a batch that has expired since');
    }
    if (line.unitCost !== undefined) {
      if (type !== 'receipt') refuse('document', 'Only a receipt has a unit cost');
      limitDecimals(line.unitCost, 'document', 'The unit cost');
    }
  };

  const post = (id: string, by: PermissionSet[]): Again[] => {
    allow(by, 'post a movement');
    const movement = movementOf(id);
    if (movement.status !== 'draft') refuse(8, `${id} is already ${movement.status}`);
    const { type, reason, date, from, to, note, lines } = movement;
    if (CORRECTIONS.includes(reason ?? '')) allow(by, 'post a correction');
    if (reason === 'other' && !note?.trim()) refuse('document', 'The reason *other* needs a note');
    if (type === 'transfer' && from === to) refuse(9, 'The two warehouses of a transfer must differ');
    checkLineCount(lines);
    checkDate(date);
    for (const warehouse of [from, to]) if (warehouse !== undefined) checkWarehouse(warehouse);

    const converted = lines.map((line) => {
      checkLine(line, movement, by);
      return { line, ...convert(line) };
    });
    const changes = converted.flatMap(({ line, base }) => {
      const change = { date, item: line.item, batch: line.batch ?? null, reason: reason ?? type, line: line.line, reverses: null };
      return [
        ...(from === undefined ? [] : [{ ...change, warehouse: from, quantity: -base }]),
        ...(to === undefined ? [] : [{ ...change, warehouse: to, quantity: base }]),
      ];
    });
    const postedAt = write(id, changes);
    movement.status = 'posted';
    movement.postedLines = converted.map(({ line, perUnit, base }) => ({
      ...line,
      unit: line.unit ?? itemOf(line.item).unit,
      baseUnitsPerUnit: formatDecimal(perUnit),
      baseQuantity: formatDecimal(base),
    }));
    return dayOf(postedAt) > date ? markAgain(changes, postedAt, (countedAt) => date <= dayOf(countedAt)) : [];
  };

  /** Rule 18. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]): Again[] => {
    allow(by, 'reverse a movement');
    const original = movementOf(id);
    if (movements.has(as)) throw new Error(`${as} is taken`);
    if (original.status === 'draft') refuse(18, `${id} is not posted`);
    if (original.status === 'reversed') refuse(8, `${id} is already reversed`);
    if (original.status === 'reversal') refuse(18, `${id} is itself a reversal`);
    if (date < original.date) refuse(18, `${date} is before ${id}, dated ${original.date}`);
    checkDate(date);
    const rows = ledger.flatMap((row, index) => (row.document === id ? [{ ...row, reverses: index + 1 }] : []));
    for (const warehouse of new Set(rows.map((row) => row.warehouse))) checkWarehouse(warehouse);
    const changes = rows.map(({ item, warehouse, batch, quantity, reason, line, reverses }) => (
      { date, item, warehouse, batch, quantity: -quantity, reason, line, reverses }
    ));
    const postedAt = write(as, changes);
    original.status = 'reversed';
    const postedLines = known(original.postedLines, `the lines of ${id}`).map(({ line, item, batch, baseQuantity }) => (
      { line, item, batch, quantity: baseQuantity, unit: itemOf(item).unit, baseUnitsPerUnit: '1', baseQuantity }
    ));
    const [from, to] = original.type === 'transfer' ? [original.to, original.from] : [original.from, original.to];
    movements.set(as, { ...original, id: as, date, from, to, status: 'reversal', reverses: id, lines: postedLines, postedLines });
    return markAgain(changes, postedAt, (countedAt) => rows[0].postedAt <= countedAt);
  };

  /** Rule 17. */
  const fillBatches = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a movement');
    const movement = movementOf(id);
    if (movement.status !== 'draft') refuse(8, `${id} is already ${movement.status}`);
    if (movement.type === 'receipt') refuse(17, 'Batches are filled in on an issue or a transfer');
    const from = known(movement.from, `where ${id} takes its stock`);

    /** The line in the base unit, or `null` for a quantity that posting will refuse. */
    const baseOf = (line: MovementLine): bigint | null => {
      try {
        return convert(line).base;
      } catch (error) {
        if (error instanceof Refusal) return null;
        throw error;
      }
    };
    const free = new Map<string, bigint>();
    for (const sum of sums()) if (sum.warehouse === from && sum.batch !== null) free.set(keyOf(sum.item, sum.batch), sum.quantity);
    for (const line of movement.lines) {
      if (line.batch === undefined) continue;
      const key = keyOf(line.item, line.batch);
      free.set(key, (free.get(key) ?? 0n) - (baseOf(line) ?? 0n));
    }
    /** The earliest date, which need not be the first row posted. */
    const firstReceipt = (item: string, batch: string) =>
      ledger.filter((row) => row.item === item && row.batch === batch && row.quantity > 0n).map((row) => row.date).sort()[0] ?? '';
    /** Good on this day: the document's date, or today when that is later. */
    const goodOn = [movement.date, dayOf(now())].sort()[1];
    const inOrder = (item: string) =>
      [...batches.values()]
        .filter((batch) => batch.item === item && (batch.expires === undefined || batch.expires >= goodOn))
        .map((batch) => ({ number: batch.number, expires: batch.expires ?? '9999-12-31', received: firstReceipt(item, batch.number) }))
        .sort((a, b) => compare(a.expires, b.expires) || compare(a.received, b.received) || compare(a.number, b.number));

    movement.lines = movement.lines.flatMap((line) => {
      let open = itemOf(line.item).batches && line.batch === undefined ? baseOf(line) : null;
      if (open === null) return [line];
      const pieces: MovementLine[] = [];
      for (const { number } of inOrder(line.item)) {
        const key = keyOf(line.item, number);
        const there = free.get(key) ?? 0n;
        const taken = there < open ? there : open;
        if (taken <= 0n) continue;
        pieces.push({ item: line.item, batch: number, quantity: formatDecimal(taken) });
        free.set(key, there - taken);
        open -= taken;
      }
      if (pieces.length === 0) return [line];
      if (open > 0n) pieces.push({ item: line.item, quantity: formatDecimal(open) });
      return pieces.map((piece, index) => ({ ...piece, line: index === 0 ? line.line : ++movement.lastLine }));
    }).sort((a, b) => a.line - b.line);
  };

  // ---- Counts ----

  const draftCount = (id: string) => {
    const count = countOf(id);
    return count.status === 'draft' ? count : refuse(8, `${id} is already posted`);
  };
  /** Rule 12: a moment that is not later than now. */
  const pastMoment = (moment: number | null) => (moment !== null && moment > now() ? refuse(12, 'Counted at is later than now') : moment);
  const inGroup = (group: string | undefined, wanted: string | undefined): boolean =>
    wanted === undefined || group === wanted || (group !== undefined && inGroup(parentGroups.get(group), wanted));

  /** Rule 19. */
  const loadStock = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a count');
    const count = draftCount(id);
    checkWarehouse(count.warehouse);
    const taken = new Set([...counts.values()]
      .filter((other) => other.status === 'draft' && other.warehouse === count.warehouse)
      .flatMap((other) => other.lines.map((line) => keyOf(line.item, line.batch))));
    const missing = sums().filter(({ item, warehouse, batch }) =>
      warehouse === count.warehouse && inGroup(itemOf(item).group, count.group) && !taken.has(keyOf(item, batch)));
    for (const { item, batch } of missing.slice(0, Math.max(0, MAX_LINES - count.lines.length))) {
      count.lines.push({ item, batch, counted: null, countedOn: null });
    }
  };

  /** Rules 2 and 15 for a line of a count, which is in the base unit and may be 0. */
  const checkCountLine = (item: Item, batch: string | null, counted: bigint | null) => {
    checkBatch(item, batch);
    if (counted === null) return;
    if (counted < 0n) refuse(1, `The counted quantity is below zero: ${formatDecimal(counted)}`);
    if (counted % stepOf(item) !== 0n) refuse(2, `${formatDecimal(counted)} ${item.unit} has more decimals than ${item.code}`);
  };

  /** Saves the counted quantity of a line, and adds the line when it is not there yet. `null` empties it, with all that was known of it. */
  const enter = (id: string, itemCode: string, batch: string | null, quantity: Decimal | null, by: PermissionSet[]) => {
    allow(by, 'write a count');
    const count = draftCount(id);
    const item = itemOf(itemCode);
    const counted = quantity === null ? null : limitDecimals(quantity, 1, 'The counted quantity');
    checkCountLine(item, batch, counted);
    let line = count.lines.find((other) => other.item === itemCode && other.batch === batch);
    if (!line) count.lines.push((line = { item: itemCode, batch, counted: null, countedOn: null }));
    line.counted = counted;
    line.countedOn = counted === null ? null : (line.countedOn ?? now());
    if (counted === null) delete line.system;
  };

  /** What the system held (rule 20), after every check of Post but three: the lines that rules 13, 22 and 23 refuse are named. */
  const lookThrough = ({ warehouse, countedAt, lines }: StoredCount) => {
    checkLineCount(lines);
    checkWarehouse(warehouse);

    // The item may have changed since a line was saved: until its first ledger row, rule 4 does not hold it.
    // A line left empty was not counted and is not looked at.
    for (const line of lines) if (line.counted !== null) checkCountLine(itemOf(line.item), line.batch, line.counted);

    // What has been posted at the counting time is in the system's quantity; the rest came since. Rule 23: the line has that day.
    const counted = lines.flatMap((line, index) => {
      if (line.counted === null) return [];
      const { item, batch } = line;
      const moment = countedAt ?? known(line.countedOn ?? undefined, `when ${item} was counted`);
      const rows = rowsOf(item, warehouse, batch);
      const system = total(rows.filter((row) => row.postedAt <= moment));
      const since = rows.filter((row) => row.postedAt > moment);
      const change: Change = {
        date: dayOf(moment), item, warehouse, batch, quantity: line.counted - system, reason: 'count', line: index + 1, reverses: null,
      };
      return [{ line, moment, since, system, change }];
    });
    if (counted.length === 0) refuse(21, 'Nothing was counted');

    // A line without a difference writes no row, so its day may be closed.
    const closed = counted.filter(({ change }) => change.quantity !== 0n && isClosed(change.date));
    const countedLater = ({ moment, change: { item, warehouse, batch } }: (typeof counted)[number]) =>
      (countings.get(keyOf(item, warehouse, batch))?.countedAt ?? moment) > moment;
    const touched = counted.filter((one) => countedLater(one) || one.since.some((row) =>
      counts.has(row.document) || row.reverses !== null || CORRECTIONS.includes(row.reason) ||
      (dayOf(row.postedAt) > row.date && row.date <= one.change.date)));
    // With rule 14: below zero now, or at the end of any day since the line's date.
    const missing = counted.filter(({ change }) => change.quantity < 0n && firstDayBelowZero(change) !== undefined);
    const refused = [
      { rule: 13, why: 'The day it was counted is closed', lines: closed },
      { rule: 22, why: 'Corrected or counted since it was counted', lines: touched },
      { rule: 23, why: 'More is missing than there was', lines: missing },
    ];
    return { counted, refused };
  };

  /** Rule 20: Work Out Differences. */
  const workOut = (id: string, by: PermissionSet[]): Again[] => {
    allow(by, 'post a count');
    const { counted, refused } = lookThrough(draftCount(id));
    for (const { line, system } of counted) line.system = system;
    return counted.filter((one) => refused.some(({ lines }) => lines.includes(one))).map(({ line: { item, batch } }) => ({ item, batch }));
  };

  const postCount = (id: string, by: PermissionSet[]) => {
    allow(by, 'post a count');
    const count = draftCount(id);
    const { counted, refused } = lookThrough(count);
    for (const { rule, why, lines } of refused) {
      if (lines.length === 0) continue;
      const again = lines.map(({ line: { item, batch } }) => ({ item, batch }));
      refuse(rule, `${why}: count ${again.map(({ item, batch }) => (batch === null ? item : `${item} ${batch}`)).join(', ')} again`, { again });
    }

    write(id, counted.map(({ change }) => change).filter(({ quantity }) => quantity !== 0n));
    for (const { line, moment, system, change: { item, warehouse, batch } } of counted) {
      line.system = system;
      // Rule 22a, with or without a difference. Rule 22 has seen to it that no later counting is there.
      const key = keyOf(item, warehouse, batch);
      const againSince = countings.get(key)?.againSince ?? null;
      countings.set(key, {
        item, warehouse, batch, countedAt: moment, count: id, againSince: againSince !== null && moment > againSince ? null : againSince,
      });
    }
    count.status = 'posted';
  };

  // ---- Running low ----

  /** Rule 24. */
  const usable = (item: string, warehouse: string): bigint => {
    const today = dayOf(now());
    return total(ledger.filter((row) => {
      if (row.item !== item || row.warehouse !== warehouse) return false;
      const expires = row.batch === null ? undefined : batches.get(keyOf(item, row.batch))?.expires;
      return expires === undefined || expires >= today;
    }));
  };

  return {
    // ---- Master data. Each call creates the record or replaces it. ----

    saveItem: (item: Item, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      if (!Number.isInteger(item.decimals) || item.decimals < 0 || item.decimals > PLACES) refuse(2, `Not a number of decimals: ${item.decimals}`);
      const before = items.get(item.code);
      const fixed = ({ unit, decimals, batches: tracked = false }: Item) => keyOf(unit, String(decimals), String(tracked));
      if (before && fixed(before) !== fixed(item) && ledger.some((row) => row.item === item.code)) {
        refuse(4, `${item.code} has moved: its base unit, decimals and batch tracking stay`);
      }
      items.set(item.code, { ...item, units: before?.units ?? new Map() });
    }),
    /** Another unit of an item, and how many base units it holds. */
    saveUnit: (item: string, unit: string, holds: Decimal, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      if (unit === itemOf(item).unit) refuse(2, `${unit} is the base unit of ${item}`);
      const size = limitDecimals(holds, 2, 'What the unit holds');
      if (size <= 0n) refuse(2, `A unit holds more than zero, not ${holds}`);
      itemOf(item).units.set(unit, size);
    }),
    saveGroup: (group: string, parent?: string) => void parentGroups.set(group, parent),
    saveWarehouse: (code: string, active = true, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      if (!active && sums().some((sum) => sum.warehouse === code)) refuse(11, `${code} holds stock`);
      warehouses.set(code, { active });
    }),
    saveBatch: (batch: Batch, by = ADMINISTRATOR) => answer(() => {
      const key = keyOf(batch.item, batch.number);
      allow(by, batches.has(key) ? 'edit a batch' : 'create a batch');
      batches.set(key, { ...batch });
    }),
    saveLevel: ({ item, warehouse, minimum, target }: ReorderLevel, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a reorder level');
      const [least, most] = [limitDecimals(minimum, 24, 'The minimum'), limitDecimals(target, 24, 'The target')];
      if (most < least) refuse(24, `The target ${target} is below the minimum ${minimum}`);
      const key = keyOf(item, warehouse);
      const before = levels.get(key);
      levels.set(key, { usable: null, low: false, suggested: null, ...before, item, warehouse, minimum: least, target: most });
    }),
    /** Rules 12 and 13: closes through a day, or reopens with an earlier one. */
    close: (through: Day, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'add a closing');
      if (through > dayOf(now())) refuse(12, `${through} is later than today`);
      closings.push(through);
    }),

    // ---- Movements ----

    /** Creates a draft or replaces it, with all its lines: one that is no longer given is deleted. Rule 8: a posted document stays as it is. */
    save: (movement: Movement, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a movement');
      const before = movements.get(movement.id);
      if (before && before.status !== 'draft') refuse(8, `${movement.id} is already ${before.status}`);
      checkDraft(movement);
      if (movement.lines.some((line) => line.unitCost !== undefined)) allow(by, 'see and write unit costs');
      // A number that is not one of the draft's own is ignored.
      const own = new Set(before?.lines.map(({ line }) => line));
      let lastLine = before?.lastLine ?? 0;
      const lines = structuredClone(movement.lines)
        .map((line) => ({ ...line, line: line.line !== undefined && own.delete(line.line) ? line.line : ++lastLine }))
        .sort((a, b) => a.line - b.line);
      movements.set(movement.id, { ...movement, lines, lastLine, date: movement.date ?? dayOf(now()), status: 'draft' });
    }),
    post: (id: string, by = ADMINISTRATOR) => answer(() => post(id, by)),
    /** Posts a new movement `as` that takes back `id`, dated today unless a date is given. */
    reverse: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) =>
      answer(() => reverse(id, as, date ?? dayOf(now()), by)),
    /** Splits the lines of a draft that have no batch. Read them with `movement`. */
    fillBatches: (id: string, by = ADMINISTRATOR) => answer(() => fillBatches(id, by)),
    /** A movement as its reader sees it; once posted, its lines carry the conversion they were posted with. */
    movement: (id: string, by = ADMINISTRATOR) => {
      const { postedLines, lines, lastLine: _, ...head } = movementOf(id);
      const shown: (NumberedLine & Partial<PostedLine>)[] = structuredClone(postedLines ?? lines);
      if (!may(by, 'see and write unit costs')) for (const line of shown) delete line.unitCost;
      return { ...head, lines: shown };
    },

    // ---- Counts ----

    startCount: (
      { id, warehouse, group, countedAt = null }: { id: string; warehouse: string; group?: string; countedAt?: number | null },
      by = ADMINISTRATOR,
    ) => answer(() => {
      allow(by, 'write a count');
      if (counts.has(id)) throw new Error(`${id} is taken`);
      warehouseOf(warehouse);
      counts.set(id, { id, warehouse, group, countedAt: pastMoment(countedAt), status: 'draft', lines: [] });
    }),
    /** For a count written on paper; `null` clears it. What Work Out Differences wrote is gone when it changes. */
    setCountedAt: (id: string, moment: number | null, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a count');
      const count = draftCount(id);
      if (pastMoment(moment) === count.countedAt) return;
      count.countedAt = moment;
      for (const line of count.lines) delete line.system;
    }),
    loadStock: (id: string, by = ADMINISTRATOR) => answer(() => loadStock(id, by)),
    enter: (id: string, item: string, batch: string | null, quantity: Decimal | null, by = ADMINISTRATOR) =>
      answer(() => enter(id, item, batch, quantity, by)),
    /** Writes what the system held on every counted line of a draft, and posts nothing. */
    workOut: (id: string, by = ADMINISTRATOR) => answer(() => workOut(id, by)),
    postCount: (id: string, by = ADMINISTRATOR) => answer(() => postCount(id, by)),
    /** A count as its reader sees it: what the system held, once worked out or posted, is shown to managers only. */
    count: (id: string, by = ADMINISTRATOR) => {
      const { status, warehouse, lines } = countOf(id);
      return {
        status,
        warehouse,
        lines: lines.map(({ item, batch, counted, system }) => ({
          item,
          batch,
          counted: counted === null ? null : formatDecimal(counted),
          ...(counted !== null && system !== undefined && may(by, "read a count's system quantity")
            ? { system: formatDecimal(system), difference: formatDecimal(counted - system) }
            : {}),
        })),
      };
    },

    // ---- What the rules leave behind ----

    /** What is on hand now, or at the end of a day. Combinations at zero are left out. */
    balances: (through?: Day): Balance[] => sums(through).map(({ quantity, ...key }) => ({ ...key, onHand: formatDecimal(quantity) })),
    /** One quantity on hand: of one batch, or over all of them when `batch` is left out. */
    onHand: (item: string, warehouse: string, batch?: string | null) => formatDecimal(total(ledger.filter((row) =>
      row.item === item && row.warehouse === warehouse && (batch === undefined || row.batch === batch)))),
    ledger: (): LedgerRow[] => ledger.map((row, index) => ({ ...row, row: index + 1, quantity: formatDecimal(row.quantity) })),

    /** What has ever been counted, also what is at zero now. */
    countings: (): Counting[] => [...countings.values()].map((counting) => ({ ...counting })).sort((a, b) =>
      compare(a.item, b.item) || compare(a.warehouse, b.warehouse) || compare(a.batch ?? '', b.batch ?? '')),

    /** The hourly check, rules 24 and 25: the notices it sends. */
    checkLevels: (): Notice[] => [...levels.values()].flatMap((level) => {
      const { item, warehouse, minimum, target } = level;
      if (itemOf(item).active === false || !warehouseOf(warehouse).active) {
        Object.assign(level, { usable: null, low: false, suggested: null });
        return [];
      }
      const wasLow = level.low;
      level.usable = usable(item, warehouse);
      level.low = level.usable < minimum;
      level.suggested = level.low ? target - level.usable : null;
      return level.suggested !== null && !wasLow
        ? [{ item, warehouse, usable: formatDecimal(level.usable), suggested: formatDecimal(level.suggested) }]
        : [];
    }),
    /** The reorder levels as the last check left them. The suggestion is `null` where nothing is low. */
    levels: () => [...levels.values()].map((level) => ({
      item: level.item,
      warehouse: level.warehouse,
      usable: level.usable === null ? null : formatDecimal(level.usable),
      low: level.low,
      suggested: level.suggested === null ? null : formatDecimal(level.suggested),
    })),
  };
}
