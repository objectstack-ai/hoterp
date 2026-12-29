/**
 * Conversions: rules 361 to 363, 366, 367 and 370 of docs/stages/07/design.md, written from the design alone. What they cost is in
 * `valuation.ts` and `converting-cost.ts`. ⛔ A card that writes posting code does not edit it.
 */
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { divide } from './sharing';
import { keyOf, refuse, type Batch, type Change, type Day, type Decimal, type Done, type NumberedLine, type Stock } from './stock';
import type { ConvertedLines } from './valuation';

export interface ConversionLine {
  /** Its number, as on a stock movement. */
  line?: number;
  side: 'out' | 'in';
  item: string;
  batch?: string;
  /** Rule 383. */
  shelf?: string | null;
  quantity: Decimal;
  unit?: string;
  /** On an in line: the number of a batch to make. Blanks count as none. */
  newBatch?: string;
  expires?: Day;
  share?: Decimal;
}
export interface Conversion {
  id: string;
  /** Today when left out. */
  date?: Day;
  warehouse: string;
  shareBy?: 'quantity' | 'typed shares';
  compareIn?: string;
  note?: string;
  lines: ConversionLine[];
}
/** Rule 362. `unit` is `null` where nothing is compared, and `percent` where nothing went out in it. */
export interface Loss { unit: string | null; out: string | null; in: string | null; loss: string | null; percent: string | null; leftOut: string[]; compared: boolean }

type StoredLine = ConversionLine & NumberedLine;
interface PostedLine extends StoredLine { base: bigint; perUnit: bigint; percent?: bigint }
interface StoredConversion extends Conversion {
  lines: StoredLine[];
  lastLine: number;
  date: Day;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses?: string;
  posted?: PostedLine[];
  figures?: Loss;
}

const ONE = 10n ** BigInt(PLACES);
const MAX_LINES = 500;
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
const unique = (values: string[]) => [...new Set(values)];

export type Converting = ReturnType<typeof createConverting>;

/** `isKnownBatch`: rule 118, whether a batch counts as one that is there already. */
export function createConverting(stock: Stock['inside'], isKnownBatch: (item: string, number: string) => boolean) {
  const { allow, answer, batches, dayOf, itemOf, known, now, undo } = stock;
  const conversions = new Map<string, StoredConversion>();
  const conversionOf = (id: string) => known(conversions.get(id), `conversion ${id}`);
  const onSide = <T extends { side: 'out' | 'in' }>(lines: T[], side: 'out' | 'in') => lines.filter((one) => one.side === side);
  const draftOf = (id: string) => {
    const found = conversionOf(id);
    return found.status === 'draft' ? found : refuse(8, `${id} is already ${found.status}`);
  };

  /** Rule 363: how the in lines share, and what each has. */
  const sharing = ({ shareBy, lines }: Conversion): ConvertedLines['how'] => {
    const comeIn = onSide(lines, 'in');
    const items = unique(comeIn.map(({ item }) => item));
    if (shareBy === undefined && items.length > 1) refuse(363, 'More than one item comes in: say how they share the cost');
    if (shareBy !== 'typed shares') {
      if (unique(items.map((item) => itemOf(item).unit)).length > 1) refuse(363, 'What comes in has different base units: type the shares');
      return 'quantity';
    }
    const shares = comeIn.map(({ line, share }) => {
      const parsed = share === undefined ? refuse(363, `Line ${line} has no share`) : parseDecimal(share);
      return parsed === null || parsed < 0n ? refuse(363, `Not a share: ${share}`) : parsed;
    });
    if (sum(shares) === 0n) refuse(363, 'No share is above zero');
    return 'typed shares';
  };

  /** Rule 362. */
  const compareLines = (compareIn: string | undefined, lines: { side: 'out' | 'in'; item: string; base: bigint }[]): Loss => {
    const units = unique(lines.map(({ item }) => itemOf(item).unit));
    const unit = compareIn ?? (units.length === 1 ? units[0] : null);
    const holds = (item: string) => (unit === null ? undefined : itemOf(item).unit === unit ? ONE : itemOf(item).units.get(unit));
    const leftOut = unique(lines.flatMap(({ item }) => (holds(item) === undefined ? [item] : [])));
    const counted = lines.filter(({ item }) => holds(item) !== undefined);
    if (counted.length === 0) return { unit, out: null, in: null, loss: null, percent: null, leftOut, compared: false };
    const [out, comeIn] = (['out', 'in'] as const).map((side) => sum(onSide(counted, side).map(({ item, base }) => divide(base * ONE, holds(item)!))));
    return {
      unit, out: formatDecimal(out), in: formatDecimal(comeIn), loss: formatDecimal(out - comeIn),
      percent: out === 0n ? null : formatDecimal(divide((out - comeIn) * 100n * ONE, out, 1000n)), leftOut, compared: leftOut.length === 0,
    };
  };

  /** Rule 366: the batch of each in line, and the batches to make or to date anew. */
  const batchesFor = (id: string, date: Day, lines: StoredLine[], how: ConvertedLines['how']) => {
    const expiries = onSide(lines, 'out').flatMap(({ item, batch }) => (batch === undefined ? [] : batches.get(keyOf(item, batch))?.expires ?? []));
    const earliest = expiries.sort()[0] as Day | undefined;
    const numbers = new Map<number, string>();
    const asked = new Map<string, { item: string; number: string; expires: Set<Day> }>();
    // A line with a share of 0 loses nothing where one for an item with batches has a share. Where none has, a line without batches has one, and loses it.
    const isLost = earliest !== undefined && onSide(lines, 'in').some(({ item, share }) => !itemOf(item).batches && (how === 'quantity' || parseDecimal(share!)! > 0n));
    for (const { line, item, batch, newBatch: typed, expires } of onSide(lines, 'in')) {
      const newBatch = typed?.trim() ? typed : undefined;
      if (!itemOf(item).batches) {
        if (batch !== undefined || newBatch !== undefined || expires !== undefined) refuse(15, `${item} takes no batch`);
        continue;
      }
      if (batch !== undefined && newBatch !== undefined) refuse(366, `Line ${line} names a batch and a new one`);
      if (batch !== undefined && !batches.has(keyOf(item, batch))) refuse(15, `${batch} is not a batch of ${item}`);
      const number = batch ?? newBatch ?? id;
      numbers.set(line, number);
      const found = asked.get(keyOf(item, number)) ?? { item, number, expires: new Set() };
      if (expires !== undefined) found.expires.add(expires);
      asked.set(keyOf(item, number), found);
    }
    const dated: Batch[] = [];
    let replacedExpiry: Day | undefined;
    let keptExpiry: Day | undefined;
    for (const { item, number, expires } of asked.values()) {
      const old = batches.get(keyOf(item, number));
      const [typed, another] = [...expires];
      if (another !== undefined) refuse(366, `${number} cannot expire on ${typed} and on ${another}`);
      if (isKnownBatch(item, number)) {
        if (typed !== undefined) refuse(366, `${number} of ${item} is there already and keeps its expiry`);
        if (earliest !== undefined && (old!.expires === undefined || old!.expires > earliest)) refuse(366, `${number} of ${item} lives longer than ${earliest}: give another number`);
        continue;
      }
      if (typed !== undefined && earliest !== undefined && typed > earliest) refuse(366, `${number} cannot expire later than ${earliest}`);
      const until = typed ?? earliest ?? old?.expires;
      if (typed === undefined && earliest === undefined) keptExpiry ??= old?.expires;
      dated.push({ item, number, made: date, ...(until === undefined ? {} : { expires: until }) });
      if (old?.expires !== until) replacedExpiry ??= old?.expires;
    }
    return { numbers, dated, lost: isLost ? earliest : undefined, replacedExpiry, keptExpiry };
  };

  const post = (id: string, by: PermissionSet[]): Done => {
    allow(by, 'post a conversion');
    const conversion = draftOf(id);
    const { date, warehouse, compareIn, lines } = conversion;
    stock.checking.checkHeld(id, lines);
    // Rule 361.
    if (lines.length < 2 || lines.length > MAX_LINES) refuse(361, `A conversion has 2 to ${MAX_LINES} lines, not ${lines.length}`);
    const [out, comeIn] = [onSide(lines, 'out'), onSide(lines, 'in')];
    if (out.length === 0 || comeIn.length === 0) refuse(361, 'Something has to go out and something to come in');
    const both = out.find(({ item }) => comeIn.some((one) => one.item === item));
    if (both) refuse(361, `${both.item} stands on both sides`);
    stock.checkDate(date);
    stock.checkWarehouse(warehouse);
    const converted = lines.map((line) => {
      if (itemOf(line.item).kind === 'service') refuse(361, `${line.item} is a service`);
      if (line.side === 'out') stock.checkBatchOn(line, { type: 'issue', reason: 'converted', date }, by);
      else if (itemOf(line.item).active === false) refuse(11, `${line.item} is inactive`);
      return { ...line, shelf: stock.shelfOf(line, 'shelf', warehouse, line.side === 'in'), ...stock.convert(line) };
    });
    const how = sharing(conversion);
    const { numbers, dated, lost, replacedExpiry, keptExpiry } = batchesFor(id, date, lines, how);
    if (lost !== undefined) allow(by, 'post a correction');
    for (const batch of dated) undo.put(batches, keyOf(batch.item, batch.number), batch);

    const whole = sum(onSide(converted, 'in').map(({ share, base }) => (how === 'quantity' ? base : parseDecimal(share!)!)));
    const posted = converted.map((line): PostedLine => (line.side === 'out' ? line : {
      ...line, ...(numbers.has(line.line) ? { batch: numbers.get(line.line)! } : {}),
      percent: divide((how === 'quantity' ? line.base : parseDecimal(line.share!)!) * 100n * ONE, whole, 1000n),
    }));
    const changes = posted.map(({ line, side, item, batch = null, shelf, base }): Change => (
      { date, item, warehouse, batch, shelf: shelf ?? undefined, quantity: side === 'out' ? -base : base, reason: 'converted', line, reverses: null }
    ));
    const postedAt = stock.write(id, changes, stock.orders.protect);
    undo.set(conversion, { status: 'posted', posted, figures: compareLines(compareIn, posted) });
    return { ...stock.told(stock.markLate(changes, postedAt, date), []), ...(lost === undefined ? {} : { expiryLost: lost }), ...(replacedExpiry === undefined ? {} : { replacedExpiry }), ...(keptExpiry === undefined ? {} : { keptExpiry }) };
  };

  /** Rule 370. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]): Done => {
    allow(by, 'reverse a conversion');
    const original = conversionOf(id);
    if (conversions.has(as)) throw new Error(`${as} is taken`);
    if (original.status === 'draft') refuse(18, `${id} is not posted`);
    if (original.status === 'reversed') refuse(8, `${id} is already reversed`);
    if (original.status === 'reversal') refuse(18, `${id} is itself a reversal`);
    const changes = stock.mirror(id, original.date, date);
    const postedAt = stock.write(as, changes, stock.orders.protect);
    undo.set(original, { status: 'reversed' });
    undo.put(conversions, as, { ...original, id: as, date, status: 'reversal', reverses: id });
    return stock.told(stock.markTakenBack(changes, postedAt), []);
  };

  const save = (given: Conversion, by: PermissionSet[], asGiven = false) => {
    allow(by, 'write a conversion');
    if (stock.movements.has(given.id)) throw new Error(`${given.id} is taken`);
    const before = conversions.has(given.id) ? draftOf(given.id) : undefined;
    for (const { item } of given.lines) if (itemOf(item).kind === 'service') refuse(361, `${item} is a service`);
    stock.warehouseOf(given.warehouse);
    stock.checkUnits(given.lines, before?.lines);
    const { lines, lastLine } = stock.numbered(given.lines, before);
    const placed = (['out', 'in'] as const).flatMap((side) => stock.placeLines(onSide(lines, side), before?.lines, {
      field: 'shelf', warehouse: given.warehouse, was: before?.warehouse, comesIn: side === 'in', asGiven,
    }));
    conversions.set(given.id, { ...given, lastLine, lines: placed.sort((a, b) => a.line - b.line), date: given.date ?? dayOf(now()), status: 'draft' });
  };

  /** Rule 369. */
  const fillBatches = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a conversion');
    const conversion = draftOf(id);
    const out = { date: conversion.date, lastLine: conversion.lastLine, lines: onSide(conversion.lines, 'out') };
    stock.fillIn(out, conversion.warehouse);
    conversion.lines = [...out.lines, ...onSide(conversion.lines, 'in')].sort((a, b) => a.line - b.line);
    conversion.lastLine = out.lastLine;
  };

  stock.shelves.names.push((shelf) => [...conversions.values()].some(({ lines }) => lines.some((line) => line.shelf === shelf)));
  const inForce = () => [...conversions.values()].filter(({ status }) => status === 'posted');
  stock.converting.stops = () => inForce().map(({ id, date, posted }) => {
    const [used, made] = (['out', 'in'] as const).map((side) => onSide(posted!, side).map(({ item, batch = null, base }) => ({ item, batch, quantity: base })));
    return { id, date, used, made };
  });

  const calls = {
    /** Creates a draft or replaces it with all its lines, as `save` of a movement does. */
    save: (conversion: Conversion, by = ADMINISTRATOR) => answer(() => save(conversion, by)),
    post: (id: string, by = ADMINISTRATOR) => undo.act(() => post(id, by)),
    reverse: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) => undo.act(() => reverse(id, as, date ?? dayOf(now()), by)),
    fillBatches: (id: string, by = ADMINISTRATOR) => answer(() => fillBatches(id, by)),
    /** A draft with the same items, quantities and shares, dated today, without batches. */
    copy: (id: string, as: string, by = ADMINISTRATOR) => answer(() => {
      const { warehouse, shareBy, compareIn, note, lines } = conversionOf(id);
      save({ id: as, warehouse, shareBy, compareIn, note, lines: lines.map(({ side, item, quantity, unit, share }) => ({ side, item, quantity, unit, share })) }, by, true);
    }),
    all: () => [...conversions.keys()],
    /** As its page shows it, or `null` to who may not read it. */
    conversion: (id: string, by = ADMINISTRATOR) => {
      if (!may(by, 'read a conversion')) return null;
      const { lines, posted, figures, lastLine: _, ...head } = conversionOf(id);
      const drafted = lines.flatMap(({ side, item, quantity, unit }) => {
        const base = stock.baseOf({ item, quantity, unit });
        return base === null ? [] : [{ side, item, base }];
      });
      const names = (side: 'out' | 'in') => (posted ? unique(onSide(posted, side).map(({ item }) => item)).join(', ') : '');
      return {
        ...head, wentOut: names('out'), cameIn: names('in'), figures: figures ?? compareLines(head.compareIn, drafted),
        lines: posted ? posted.map(({ base, perUnit, percent, ...line }) => (
          { ...line, baseQuantity: formatDecimal(base), baseUnitsPerUnit: formatDecimal(perUnit), ...(percent === undefined ? {} : { percent: formatDecimal(percent) }) }
        )) : structuredClone(lines),
      };
    },
  };
  return {
    calls,
    inside: {
      conversions,
      /** For the valuation: a conversion that was posted, and `undefined` for any other document. */
      linesOf: (id: string): ConvertedLines | undefined => {
        const found = conversions.get(id);
        if (!found?.posted) return undefined;
        return { how: found.shareBy ?? 'quantity', lines: found.posted.map(({ line, side, share }) => ({ line, side, share: share === undefined ? null : parseDecimal(share) })) };
      },
    },
  };
}
