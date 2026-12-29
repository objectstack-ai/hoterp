/** Random conversions, among them rings: the part of `story.ts` that part 7D of stage 7 adds. */
import type { AddedCost, Answer, Conversion, ConversionLine, Day, Item, Model, Movement, MovementLine } from './model';

type Who = 'clerk' | 'manager';
export type ConvertingStep =
  | { do: 'save conversion'; conversion: Conversion & { date: Day }; by: Who }
  | { do: 'fill conversion' | 'post conversion'; conversion: string; by: Who }
  | { do: 'reverse conversion'; conversion: string; as: string; date: Day; by: Who }
  | { do: 'copy conversion'; conversion: string; as: string; by: Who }
  /** Rule 368. */
  | { do: 'add cost to conversion'; entry: AddedCost & { date: Day }; by: 'accounts' };
export const CONVERTING_STEPS = new Set<string>([
  'save conversion', 'fill conversion', 'post conversion', 'reverse conversion', 'copy conversion', 'add cost to conversion',
] satisfies ConvertingStep['do'][]);

export function playConverting(model: Model, step: ConvertingStep): Answer {
  switch (step.do) {
    case 'save conversion': return model.converting.save(step.conversion, [step.by]);
    case 'fill conversion': return model.converting.fillBatches(step.conversion, [step.by]);
    case 'post conversion': return model.converting.post(step.conversion, [step.by]);
    case 'reverse conversion': return model.converting.reverse(step.conversion, step.as, { date: step.date, by: [step.by] });
    case 'copy conversion': return model.converting.copy(step.conversion, step.as, [step.by]);
    case 'add cost to conversion': return model.costs.post(step.entry, [step.by]);
  }
}

/** What `story()` lends to the tellers below. */
export interface ConvertingTools {
  model: Model;
  tell: (step: ConvertingStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  on: (kind: 'batches' | 'dates in the past' | 'reversal' | 'fill batches') => boolean;
  hasCosts: boolean;
  newId: (letter: string) => string;
  today: () => Day;
  someDate: () => Day;
  addDays: (day: Day, days: number) => Day;
  decimal: (whole: number, decimals: number) => string;
  inSteps: (item: string, quantity: string) => number;
  room: (item: string, warehouse: string, batch: string | null, date: Day) => number;
  partOf: (item: string, most: number) => Pick<MovementLine, 'quantity' | 'unit'>;
  takenLines: (warehouse: string, date: Day, expiredToo: boolean, blank: boolean) => MovementLine[];
  saveAndPost: (movement: Movement & { date: Day }) => boolean;
  reverseMovement: (movement: string, date: Day) => void;
  items: (Item & { units?: Record<string, string> })[];
  batches: { item: string; number: string }[];
  warehouses: string[];
}

export function convertingTellers(tools: ConvertingTools): [weight: number, teller: () => void][] {
  const { model, tell, between, chance, pick, slip, on, hasCosts, newId, today, someDate, addDays, decimal, inSteps, room, partOf, takenLines, saveAndPost, reverseMovement, items, batches, warehouses } = tools;
  const itemOf = (code: string) => items.find((item) => item.code === code)!;
  const posted = () => model.converting.all().map((id) => model.converting.conversion(id)!).filter(({ status }) => status === 'posted');
  const isTracked = (code: string) => itemOf(code).batches === true;
  const anyone = (): Who => pick(['clerk', 'manager']);

  /** What comes in, with a batch or a number for a new one where the item has batches. */
  const cameIn = (item: string, most = 60 * 10 ** itemOf(item).decimals): ConversionLine => {
    const known = isTracked(item) && chance(0.2) ? pick(batches.filter((batch) => batch.item === item)).number : undefined;
    return {
      side: 'in', item, ...partOf(item, most),
      ...(known !== undefined ? { batch: known } : isTracked(item) && chance(0.3) ? { newBatch: `N${between(1, 6)}` } : {}),
      ...(isTracked(item) && known === undefined && chance(0.2) ? { expires: addDays(today(), between(-1, 20)) } : {}),
    };
  };
  const put = (conversion: Conversion & { date: Day }, fill = false) => {
    if (!tell({ do: 'save conversion', conversion, by: anyone() }).ok) return false;
    if (fill) tell({ do: 'fill conversion', conversion: conversion.id, by: anyone() });
    // An expiry that is lost, or a batch that expired since, is for a manager.
    const isPosted = tell({ do: 'post conversion', conversion: conversion.id, by: slip(0.1) ? 'clerk' : 'manager' }).ok;
    if (isPosted && slip(0.03)) tell({ do: 'post conversion', conversion: conversion.id, by: 'manager' });
    return isPosted;
  };
  const shared = (lines: ConversionLine[]): Pick<Conversion, 'shareBy' | 'compareIn' | 'lines'> => {
    const comeIn = lines.filter(({ side }) => side === 'in');
    const units = new Set(comeIn.map(({ item }) => itemOf(item).unit));
    const shareBy = slip(0.05) ? undefined : units.size > 1 || chance(0.4) ? 'typed shares' : 'quantity';
    // One of them brings the cost, unless something goes wrong.
    const whole = comeIn[between(0, Math.max(0, comeIn.length - 1))];
    const typed = lines.map((line) => (line.side === 'out' || shareBy !== 'typed shares' ? line : {
      ...line, share: line === whole && !slip(0.02) ? decimal(between(1, 99_999), pick([0, 2, 5])) : chance(0.25) ? '0' : String(between(0, 100)),
    }));
    return { lines: chance(0.2) ? typed.reverse() : typed, ...(shareBy ? { shareBy } : {}), ...(chance(0.3) ? { compareIn: pick(['piece', 'kilogram', 'litre', 'box']) } : {}) };
  };

  const tellConversion = (fill = false) => {
    const warehouse = pick(warehouses);
    const date = fill ? today() : someDate();
    const out = takenLines(warehouse, date, false, fill).slice(0, between(1, 3)).map((line): ConversionLine => ({ side: 'out', ...line }));
    const others = items.filter(({ code }) => !out.some(({ item }) => item === code) || slip(0.03));
    if ((out.length === 0 && !slip(0.05)) || others.length === 0) return;
    const comeIn = Array.from({ length: slip(0.03) ? 0 : chance(0.6) ? 1 : between(2, 3) }, () => cameIn(pick(others).code));
    put({ id: newId('V'), warehouse, date, ...shared([...out, ...comeIn]) }, fill);
  };
  /** Some or all of what a conversion brought goes back into what went out, the same day: a ring. */
  const tellBack = () => {
    const some = posted().filter(({ date }) => date === today() || chance(0.4));
    if (some.length === 0) return;
    const { id, date, warehouse, lines } = pick(some);
    const back = lines.filter(({ side }) => side === 'in').filter(() => chance(0.8)).flatMap(({ item, batch }): ConversionLine[] => {
      const there = room(item, warehouse, batch ?? null, date);
      if (there <= 0) return [];
      return [{ side: 'out', item, ...(batch === undefined ? {} : { batch }), quantity: decimal(chance(0.5) ? there : between(1, there), itemOf(item).decimals) }];
    });
    const unique = back.filter((one, at) => back.findIndex((other) => other.item === one.item && other.batch === one.batch) === at);
    const into = pick(lines.filter(({ side }) => side === 'out')).item;
    if (unique.length === 0 || unique.some(({ item }) => item === into)) return;
    const more = chance(0.25) ? items.filter(({ code }) => code !== into && !unique.some(({ item }) => item === code)) : [];
    put({ id: newId('V'), warehouse, date, note: `Back from ${id}`, ...shared([...unique, cameIn(into), ...(more.length > 0 ? [cameIn(pick(more).code)] : [])]) });
  };
  /** Rule 365: something that leaves an item of a conversion, or comes to it, and is undone on the same day or later. */
  const tellUndone = () => {
    const some = posted();
    if (some.length === 0) return;
    const { date, warehouse, lines } = pick(some);
    const { item, batch } = pick(lines);
    const there = room(item, warehouse, batch ?? null, date);
    const isIssue = chance(0.5);
    if (isIssue && there <= 0) return;
    const { decimals } = itemOf(item);
    const id = newId('M');
    const line = { item, ...(batch === undefined ? {} : { batch }), quantity: decimal(between(1, isIssue ? there : 40 * 10 ** decimals), decimals), ...(!isIssue && hasCosts && chance(0.8) ? { unitCost: decimal(between(1, 99_999), 2) } : {}) };
    const isThere = saveAndPost({ id, date, ...(isIssue ? { type: 'issue', reason: 'sale', from: warehouse } : { type: 'receipt', reason: pick(['purchase', 'found']), to: warehouse }), lines: [line] });
    if (isThere && on('reversal') && model.movement(id).status === 'posted' && chance(0.7)) reverseMovement(id, chance(0.7) ? date : today());
  };
  /** An issue of all that there was, dated back to before a conversion: it empties a ring (EX-07-114). */
  const tellEmptied = () => {
    const some = posted().filter(({ date }) => date > addDays(today(), -11));
    if (some.length === 0) return;
    const { date, warehouse, lines } = pick(some);
    const { item, batch } = pick(lines.filter(({ side }) => side === 'out'));
    const before = addDays(date, -1);
    const there = room(item, warehouse, batch ?? null, before);
    if (there <= 0) return;
    saveAndPost({ id: newId('M'), type: 'issue', reason: 'own use', date: before, from: warehouse, lines: [{ item, ...(batch === undefined ? {} : { batch }), quantity: decimal(there, itemOf(item).decimals) }] });
  };
  const tellReversal = () => {
    const wanted = (slip(0.1) ? model.converting.all().map((id) => model.converting.conversion(id)!).filter(({ status }) => status !== 'draft') : posted())
      .filter(({ warehouse, date, lines }) => slip(0.2) || lines.every(({ side, item, batch, quantity, unit }) => side === 'out'
        || inSteps(item, model.onHand(item, warehouse, batch ?? null)) >= inSteps(item, quantity as string) * (unit === undefined || unit === itemOf(item).unit ? 1 : Number(itemOf(item).units![unit]) || 1) && date !== ''));
    if (wanted.length === 0) return;
    const { id, date } = pick(wanted);
    tell({ do: 'reverse conversion', conversion: id, as: newId('V'), date: slip(0.04) ? addDays(date, -1) : chance(0.5) ? date : today(), by: slip(0.05) ? 'clerk' : 'manager' });
  };
  const tellCopy = () => {
    const all = model.converting.all();
    if (all.length === 0) return;
    const as = newId('V');
    if (!tell({ do: 'copy conversion', conversion: pick(all), as, by: anyone() }).ok) return;
    tell({ do: 'fill conversion', conversion: as, by: anyone() });
    tell({ do: 'post conversion', conversion: as, by: 'manager' });
  };
  const tellCost = () => {
    const all = slip(0.1) ? model.converting.all() : posted().map(({ id }) => id);
    if (all.length === 0) return;
    tell({ do: 'add cost to conversion', by: 'accounts', entry: { id: newId('E'), kind: 'added cost', date: someDate(), conversion: pick(all), amount: decimal(between(1, 50_000), 2) } });
  };

  return [
    [14, () => tellConversion()], [12, tellBack], [6, tellUndone], [2, tellCopy],
    ...(on('batches') && on('fill batches') ? [[3, () => tellConversion(true)]] satisfies [number, () => void][] : []),
    ...(on('dates in the past') ? [[4, tellEmptied]] satisfies [number, () => void][] : []),
    ...(on('reversal') ? [[6, tellReversal]] satisfies [number, () => void][] : []),
    ...(hasCosts ? [[3, tellCost]] satisfies [number, () => void][] : []),
  ];
}
