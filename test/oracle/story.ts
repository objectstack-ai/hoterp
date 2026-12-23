/**
 * Random documents, the same for the same seed. `story()` returns plain steps; a test plays each one on the model (`play`) and on
 * the app, and compares the answers, every balance and every ledger row.
 *
 * A story takes place on one day, `today`, with documents dated up to 12 days back. Codes are capitals and digits of one length,
 * so that they sort the same everywhere.
 */
import { createModel, type Answer, type Day, type Model, type Movement, type MovementLine, type ReorderLevel } from './model';

const DAY = 86_400_000;
const addDays = (day: Day, days: number): Day => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

// ---- The company a story starts from ----

export interface World {
  items: { code: string; unit: string; decimals: number; batches?: boolean; units?: Record<string, string> }[];
  warehouses: string[];
  /** Holds nothing and is inactive from the start. */
  inactiveWarehouse: string;
  batches: { item: string; number: string; expires?: Day }[];
  levels: ReorderLevel[];
}

export const world = (today: Day): World => ({
  items: [
    { code: 'BOLT', unit: 'piece', decimals: 0, units: { box: '200', strip: '12.5' } },
    { code: 'LAMP', unit: 'piece', decimals: 0 },
    // One can comes out as exactly half a millilitre more than its litre.
    { code: 'PNT1', unit: 'litre', decimals: 3, units: { can: '1.0005', gallon: '3.78541' } },
    { code: 'WIRE', unit: 'metre', decimals: 2, units: { roll: '30.455' } },
    { code: 'DUST', unit: 'gram', decimals: 5, units: { pinch: '0.33333' } },
    { code: 'RESN', unit: 'kilogram', decimals: 3, batches: true, units: { pail: '2.5' } },
    { code: 'SEAL', unit: 'piece', decimals: 0, batches: true, units: { box: '24' } },
  ],
  warehouses: ['WH1', 'WH2'],
  inactiveWarehouse: 'WH9',
  batches: [
    { item: 'RESN', number: 'R1', expires: addDays(today, 30) },
    { item: 'RESN', number: 'R2', expires: addDays(today, 30) },
    { item: 'RESN', number: 'R3', expires: addDays(today, 10) },
    { item: 'RESN', number: 'R4' },
    { item: 'RESN', number: 'R5', expires: addDays(today, -4) },
    { item: 'SEAL', number: 'S1', expires: today },
    { item: 'SEAL', number: 'S2', expires: addDays(today, -1) },
    { item: 'SEAL', number: 'S3' },
  ],
  levels: [
    { item: 'LAMP', warehouse: 'WH1', minimum: '20', target: '60' },
    { item: 'RESN', warehouse: 'WH1', minimum: '15', target: '40' },
  ],
});

/** Puts the world into a model. The app's test creates the same records in the app. */
export function settle(model: Model, { items, warehouses, inactiveWarehouse, batches, levels }: World) {
  const answers = [
    ...items.flatMap(({ units = {}, ...item }) => [
      model.saveItem(item),
      ...Object.entries(units).map(([unit, holds]) => model.saveUnit(item.code, unit, holds)),
    ]),
    ...warehouses.map((code) => model.saveWarehouse(code)),
    model.saveWarehouse(inactiveWarehouse, false),
    ...batches.map((batch) => model.saveBatch(batch)),
    ...levels.map((level) => model.saveLevel(level)),
  ];
  const refused = answers.find((answer) => !answer.ok);
  if (refused) throw new Error(`The world was refused: ${JSON.stringify(refused)}`);
}

// ---- Steps ----

export type Who = 'clerk' | 'manager';
export type Step =
  | { do: 'save'; movement: Movement & { date: Day }; by: Who }
  | { do: 'fill batches'; movement: string; by: Who }
  | { do: 'post'; movement: string; by: Who }
  | { do: 'reverse'; movement: string; as: string; date: Day; by: Who }
  /** `countedAfter`: written on paper right after that step (its index), so the document's *counted at* is that moment. */
  | { do: 'start count'; count: string; warehouse: string; countedAfter?: number; by: Who }
  | { do: 'load stock'; count: string; by: Who }
  | { do: 'enter'; count: string; item: string; batch: string | null; quantity: string | null; by: Who }
  | { do: 'post count'; count: string; by: Who }
  | { do: 'close'; through: Day; by: Who }
  /** By the administrator. */
  | { do: 'change unit'; item: string; unit: string; holds: string }
  | { do: 'switch item'; item: string; active: boolean }
  | { do: 'close warehouse'; warehouse: string };

/**
 * Plays one step on a model. `moments[i]` is when step i was done, on the clock the model runs on. When the model follows the app,
 * its clock must give the times the app wrote down: they decide what a count had already seen.
 */
export function play(model: Model, step: Step, moments: number[], { items }: World): Answer {
  switch (step.do) {
    case 'save': return model.save(step.movement, [step.by]);
    case 'fill batches': return model.fillBatches(step.movement, [step.by]);
    case 'post': return model.post(step.movement, [step.by]);
    case 'reverse': return model.reverse(step.movement, step.as, { date: step.date, by: [step.by] });
    case 'start count': {
      const countedAt = step.countedAfter === undefined ? undefined : moments[step.countedAfter];
      return model.startCount({ id: step.count, warehouse: step.warehouse, countedAt }, [step.by]);
    }
    case 'load stock': return model.loadStock(step.count, [step.by]);
    case 'enter': return model.enter(step.count, step.item, step.batch, step.quantity, [step.by]);
    case 'post count': return model.postCount(step.count, [step.by]);
    case 'close': return model.close(step.through, [step.by]);
    case 'change unit': return model.saveUnit(step.item, step.unit, step.holds);
    case 'switch item': {
      const { units: _, ...item } = items.find(({ code }) => code === step.item)!;
      return model.saveItem({ ...item, active: step.active });
    }
    case 'close warehouse': return model.saveWarehouse(step.warehouse, false);
  }
}

// ---- The generator ----

export const KINDS = [
  'receipt', 'issue', 'transfer', 'reversal', 'count', 'closing', 'fill batches', 'master data',
  /** Not documents of their own, but what the others may contain. */
  'batches', 'dates in the past', 'refusals',
] as const;
export type Kind = (typeof KINDS)[number];

export interface StoryOptions {
  seed: number;
  /** About how many steps. */
  length?: number;
  today: Day;
  /** Everything is on unless switched off. `fill batches` needs `batches`. */
  kinds?: Partial<Record<Kind, boolean>>;
}

/** Numbers from 0 to 1 that depend on the seed alone (mulberry32). */
function dice(seed: number) {
  let state = seed >>> 0;
  const roll = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const between = (from: number, to: number) => from + Math.floor(roll() * (to - from + 1));
  return { between, chance: (share: number) => roll() < share, pick: <T>(list: readonly T[]): T => list[between(0, list.length - 1)] };
}

/**
 * With `refusals`, a story also holds steps that break a rule, by accident or on purpose. Without, every step is accepted.
 */
export function story({ seed, length = 200, today, kinds = {} }: StoryOptions): Step[] {
  const { between, chance, pick } = dice(seed);
  const on = (kind: Kind) => kinds[kind] !== false;
  const places = world(today);
  const items = places.items.filter((item) => on('batches') || !item.batches);
  const batchesOf = (item: string) => places.batches.filter((batch) => batch.item === item);

  // The story is played while it is written, so that most of it makes sense. One step a second, from midnight.
  const steps: Step[] = [];
  const moments: number[] = [];
  const midnight = Date.parse(today);
  const model = createModel({ now: () => midnight + (steps.length + 1) * 1000 });
  settle(model, places);

  /** Adds the step, or leaves it out when it is refused and refusals are switched off. */
  const tell = (step: Step): Answer => {
    const answer = play(model, step, moments, places);
    if (answer.ok || on('refusals')) {
      moments.push(midnight + (steps.length + 1) * 1000);
      steps.push(step);
    }
    return answer;
  };

  let documents = 0;
  const posted: string[] = [];
  const reversed: string[] = [];
  const openCounts: string[] = [];
  const newId = (letter: string) => `${letter}${String(++documents).padStart(4, '0')}`;
  const anyone = (): Who => pick(['clerk', 'manager']);
  const date = () => (on('dates in the past') && chance(0.5) ? addDays(today, -between(1, 12)) : today);
  const decimal = (whole: number, decimals: number) => (whole / 10 ** decimals).toFixed(decimals);

  /** A quantity in the base unit or another, in decimals the item takes. */
  const someOf = (code: string): Pick<MovementLine, 'quantity' | 'unit'> => {
    const { decimals, units = {} } = items.find((item) => item.code === code)!;
    const unit = chance(0.4) ? pick(Object.keys(units)) : undefined;
    if (unit === undefined) return { quantity: decimal(between(1, 60 * 10 ** decimals), decimals) };
    return { unit, quantity: decimals === 0 ? String(between(1, 3) * 2) : decimal(between(1, 60), 1) };
  };
  const received = (): MovementLine => {
    const item = pick(items);
    return { item: item.code, ...someOf(item.code), ...(item.batches ? { batch: pick(batchesOf(item.code)).number } : {}) };
  };
  /** Takes something that is there, mostly no more than there is. */
  const taken = (warehouse: string, withBatch = true): MovementLine | null => {
    const there = model.balances().filter((balance) => balance.warehouse === warehouse && (withBatch || balance.batch !== null)
      && items.some(({ code }) => code === balance.item));
    if (there.length === 0) return null;
    const { item, batch, onHand } = pick(there);
    const { decimals } = items.find(({ code }) => code === item)!;
    const all = Math.round(Number(onHand) * 10 ** decimals);
    const quantity = chance(0.2) ? someOf(item) : { quantity: decimal(between(1, chance(0.2) ? all : Math.ceil(all / 3)), decimals) };
    return { item, ...quantity, ...(batch !== null && withBatch ? { batch } : {}) };
  };

  /** Breaks a rule on purpose. */
  const spoil = (movement: Movement & { date: Day }): Movement & { date: Day } => {
    const [first, ...rest] = movement.lines;
    const tracked = items.find(({ code }) => code === first.item)!.batches;
    const withFirst = (line: MovementLine) => ({ ...movement, lines: [line, ...rest] });
    const spoilt = [
      withFirst({ ...first, quantity: '0' }),
      withFirst({ ...first, quantity: '-1' }),
      withFirst({ ...first, quantity: '1.234567' }),
      withFirst({ ...first, unit: undefined, quantity: '0.123456' }),
      withFirst({ item: 'WIRE', quantity: '1.005' }),
      withFirst({ item: 'BOLT', quantity: '0.333', unit: 'box' }),
      withFirst({ item: 'WIRE', quantity: '0.0001', unit: 'roll' }),
      withFirst({ ...first, unit: undefined, quantity: movement.type === 'receipt' ? '0' : '99999' }),
      ...(on('batches') ? [withFirst({ ...first, batch: tracked ? undefined : 'R1' })] : []),
      { ...movement, lines: [] },
      { ...movement, date: addDays(today, 1) },
      movement.type === 'receipt' ? { ...movement, to: places.inactiveWarehouse } : { ...movement, from: places.inactiveWarehouse },
      ...(movement.type === 'transfer' ? [{ ...movement, to: movement.from }] : []),
    ];
    return pick(spoilt);
  };

  const tellMovement = (type: Movement['type'], fill = false) => {
    const from = type === 'receipt' ? undefined : pick(places.warehouses);
    const to = type === 'issue' ? undefined : pick(places.warehouses.filter((code) => code !== from));
    const lines = Array.from({ length: between(1, 4) }, () => (from === undefined ? received() : taken(from, !fill))).filter((line) => line !== null);
    if (lines.length === 0) return;
    const reason = {
      receipt: () => pick(['purchase', 'purchase', 'returned', 'other', 'opening stock', 'found']),
      issue: () => pick(['sale', 'sale', 'own use', 'sample', 'returned to supplier', 'scrap', 'other']),
      transfer: () => undefined,
    }[type]();
    let movement: Movement & { date: Day } = { id: newId('M'), type, reason, date: date(), from, to, lines };
    if (on('refusals') && chance(0.15)) movement = spoil(movement);

    if (!tell({ do: 'save', movement, by: anyone() }).ok) return;
    if (fill) tell({ do: 'fill batches', movement: movement.id, by: anyone() });
    let by = anyone();
    if (!on('refusals') && ['opening stock', 'found', 'scrap'].includes(reason ?? '')) by = 'manager';
    if (tell({ do: 'post', movement: movement.id, by }).ok) posted.push(movement.id);
    if (on('refusals') && chance(0.05)) tell({ do: 'post', movement: movement.id, by: 'manager' });
    if (on('refusals') && chance(0.05)) tell({ do: 'save', movement: { ...movement, date: today }, by: 'manager' });
  };

  const tellReversal = () => {
    const again = on('refusals') && chance(0.1) ? reversed : posted;
    if (again.length === 0) return;
    const movement = pick(again);
    const original = model.movement(movement).date;
    const as = newId('M');
    const day = chance(0.3) && original < today ? original : on('refusals') && chance(0.05) ? addDays(original, -1) : today;
    const by: Who = on('refusals') && chance(0.05) ? 'clerk' : 'manager';
    if (tell({ do: 'reverse', movement, as, date: day, by }).ok) {
      posted.splice(posted.indexOf(movement), 1);
      reversed.push(movement, as);
    }
  };

  /** What a person would find: mostly what the system holds, sometimes a little more or less, now and then nothing at all. */
  const found = (item: string, warehouse: string, batch: string | null) => {
    const { decimals } = items.find(({ code }) => code === item)!;
    const held = Math.round(Number(model.onHand(item, warehouse, batch)) * 10 ** decimals);
    if (chance(0.1)) return '0';
    return decimal(Math.max(0, chance(0.4) ? held : held + between(-5, 5)), decimals);
  };
  const startCount = () => {
    const count = newId('C');
    const onPaper = steps.length > 0 && chance(0.25);
    const countedAfter = onPaper ? between(Math.max(0, steps.length - 15), steps.length - 1) : undefined;
    if (!tell({ do: 'start count', count, warehouse: pick(places.warehouses), countedAfter, by: anyone() }).ok) return;
    openCounts.push(count);
    if (chance(0.8)) tell({ do: 'load stock', count, by: anyone() });
  };
  const goOnCounting = () => {
    const count = pick(openCounts);
    const { warehouse, lines } = model.count(count);
    if (lines.some((line) => line.counted !== null) ? chance(0.4) : on('refusals') && chance(0.05)) {
      const by: Who = on('refusals') && chance(0.05) ? 'clerk' : 'manager';
      const answer = tell({ do: 'post count', count, by });
      if (answer.ok) openCounts.splice(openCounts.indexOf(count), 1);
      else for (const { item, batch } of answer.again ?? []) {
        tell({ do: 'enter', count, item, batch, quantity: null, by: 'clerk' });
        tell({ do: 'enter', count, item, batch, quantity: found(item, warehouse, batch), by: 'clerk' });
      }
      // A count that was written on paper keeps its moment, so counting again does not help it: it stays a draft.
      if (!answer.ok && chance(0.5)) openCounts.splice(openCounts.indexOf(count), 1);
      return;
    }
    for (let entries = between(1, 3); entries > 0; entries--) {
      let line: { item: string; batch: string | null };
      if (lines.length > 0 && chance(0.8)) line = pick(lines);
      else {
        const item = pick(items);
        line = { item: item.code, batch: item.batches ? pick(batchesOf(item.code)).number : null };
      }
      const quantity = on('refusals') && chance(0.05) ? '0.123456' : found(line.item, warehouse, line.batch);
      tell({ do: 'enter', count, item: line.item, batch: line.batch, quantity, by: anyone() });
    }
  };

  const tellMasterData = () => {
    const change = between(1, on('refusals') ? 5 : 4);
    if (change === 5) tell({ do: 'close warehouse', warehouse: pick(places.warehouses.filter((code) => model.balances().some((b) => b.warehouse === code)).concat(places.inactiveWarehouse)) });
    else if (change >= 3) tell({ do: 'switch item', item: 'LAMP', active: chance(0.7) });
    else {
      const { item, unit, holds } = pick([
        { item: 'BOLT', unit: 'box', holds: ['100', '200', '250'] },
        { item: 'PNT1', unit: 'can', holds: ['1.0005', '0.7505', '2.12345'] },
      ]);
      tell({ do: 'change unit', item, unit, holds: pick(holds) });
    }
  };

  const tellClosing = () => {
    const ahead = on('refusals') && chance(0.1);
    const by: Who = on('refusals') && chance(0.1) ? 'clerk' : 'manager';
    tell({ do: 'close', through: addDays(today, ahead ? 1 : -between(5, 14)), by });
  };

  const tellers: [Kind, weight: number, () => void][] = [
    ['receipt', 6, () => tellMovement('receipt')],
    ['issue', 6, () => tellMovement('issue')],
    ['transfer', 3, () => tellMovement('transfer')],
    ['fill batches', 2, () => tellMovement(pick((['issue', 'transfer'] as const).filter(on)), true)],
    ['reversal', 2, tellReversal],
    ['count', 5, () => (openCounts.length === 0 || (openCounts.length < 3 && chance(0.2)) ? startCount() : goOnCounting())],
    ['closing', 0.5, tellClosing],
    ['master data', 1, tellMasterData],
  ];
  const bag = tellers
    .filter(([kind]) => on(kind) && (kind !== 'fill batches' || (on('batches') && (on('issue') || on('transfer')))))
    .flatMap(([, weight, teller]) => Array<() => void>(weight * 2).fill(teller));
  if (bag.length === 0) throw new Error('Every kind of document is switched off');
  // Some kinds have nothing to do until others have run, so the tries are limited and not only the steps.
  for (let tries = 0; steps.length < length && tries < length * 20; tries++) pick(bag)();
  return steps;
}
