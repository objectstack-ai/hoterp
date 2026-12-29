/**
 * The steps of part 7E, and a random story of a warehouse with shelves: goods are received, put away, picked, counted, held, moved and used in making, some of it entered
 * late, while the shelves change. `play` of `story.ts` plays its steps. The other stories have no shelves; `shelved.ts` puts their goods on some.
 */
import { createModel, type Answer, type Day, type Model, type Movement, type MovementLine, type Shelf } from './model';
import type { ConvertingStep } from './converting-story';
import type { MakingStep } from './making-story';
import type { QualityStep } from './quality-story';
import { addDays, dice, nameOnFailure, play, settle, world, type Step } from './story';

type Clerk = 'clerk' | 'manager';
export type ShelfStep =
  | { do: 'save shelf'; shelf: Shelf; by: Clerk }
  | { do: 'delete shelf'; shelf: string; by: Clerk | 'master data' }
  /** `null` takes it away. */
  | { do: 'set usual shelf'; item: string; warehouse: string; shelf: string | null; by: Clerk }
  /** *Move* on an inspection or a hold. `null`: off its shelf. */
  | { do: 'move'; id: string; shelf: string | null; by: Clerk }
  /** The drafts are known as `as-1`, `as-2` and so on. */
  | { do: 'put away'; rows: { item: string; warehouse: string; batch: string | null }[]; as: string; by: Clerk };
export const SHELF_STEPS = new Set<string>(['save shelf', 'delete shelf', 'set usual shelf', 'move', 'put away'] satisfies ShelfStep['do'][]);

export function playShelves({ shelves, quality }: Model, step: ShelfStep): Answer {
  switch (step.do) {
    case 'save shelf': return shelves.save(step.shelf, [step.by]);
    case 'delete shelf': return shelves.delete(step.shelf, [step.by]);
    case 'set usual shelf': return shelves.setUsual(step.item, step.warehouse, step.shelf, [step.by]);
    case 'move': return quality.move(step.id, step.shelf, { user: step.by, sets: [step.by] });
    case 'put away': return shelves.putAway(step.rows, step.as, [step.by]);
  }
}

export type StepOnShelves = Step | ShelfStep | QualityStep | MakingStep | ConvertingStep;

const ITEMS = ['BOLT', 'LAMP', 'WIRE', 'RESN', 'SEAL'] as const;
const BATCHES: Record<string, string[]> = { RESN: ['R1', 'R3', 'R4', 'R5'], SEAL: ['S1', 'S3'] };
const WAREHOUSE = 'WH1';

/** For `world(today, false, true, false, true)`. A step may be refused. `length` is about how many steps. */
export function shelfStory({ seed, today: firstDay, length = 200 }: { seed: number; today: Day; length?: number }): StepOnShelves[] {
  nameOnFailure({ seed }, 'shelfStory');
  const { between, chance, pick } = dice(seed);
  const steps: StepOnShelves[] = [];
  const moments: number[] = [];
  const places = world(firstDay, false, true, false, true);
  let [today, moment] = [firstDay, Date.parse(firstDay)];
  const model = createModel({ now: () => moment });
  settle(model, places);
  let documents = 0;
  const newId = (letter: string) => `${letter}${String(++documents).padStart(4, '0')}`;
  const tell = (step: StepOnShelves): Answer => {
    moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000;
    moments.push(moment);
    steps.push(step);
    return play(model, step, moments, places);
  };
  const slip = (share: number) => chance(share);
  const by = (): Clerk => (slip(0.2) ? 'clerk' : 'manager');

  const onShelves = (warehouse = WAREHOUSE) => model.shelves.all(warehouse)!;
  const lowest = (warehouse = WAREHOUSE) => onShelves(warehouse).filter(({ id, active }) => active && !onShelves(warehouse).some(({ standsIn }) => standsIn === id)).map(({ id }) => id);
  /** Mostly a shelf that will do, now and then any, and often none. */
  const some = (warehouse = WAREHOUSE): string | null => {
    const all = slip(0.05) ? [...onShelves('WH1'), ...onShelves('WH2')].map(({ id }) => id) : lowest(warehouse);
    return all.length === 0 || chance(0.25) ? null : pick(all);
  };
  const date = () => (chance(0.7) ? today : addDays(today, -between(1, 6)));
  const decimalsOf = (item: string) => places.items.find(({ code }) => code === item)!.decimals;
  /** A part of so much, or all of it. */
  const part = (most: string | number, item: string) => {
    const units = 10 ** Math.min(1, decimalsOf(item));
    const all = Math.floor(Number(most) * 10 ** decimalsOf(item) + 1e-6) / 10 ** decimalsOf(item);
    const whole = Math.floor(all * units + 1e-9);
    return (whole < 1 || chance(0.4) ? all : between(1, whole) / units).toFixed(decimalsOf(item));
  };
  const there = (warehouse = WAREHOUSE) => model.inStock().filter((one) => one.warehouse === warehouse && (Number(one.usable) > 0 || slip(0.05)));

  const move = (movement: Omit<Movement, 'id' | 'date' | 'lines'>, lines: MovementLine[], { fill = false, on = date() }: { fill?: boolean; on?: Day } = {}) => {
    const id = newId('M');
    if (!tell({ do: 'save', movement: { id, date: on, ...movement, lines }, by: by() }).ok) return;
    if (fill) tell({ do: 'fill batches', movement: id, by: by() });
    if (slip(0.08)) return;
    const posted = tell({ do: 'post', movement: id, by: by() }).ok;
    if (posted && chance(0.12)) tell({ do: 'reverse', movement: id, as: newId('M'), date: chance(0.6) ? on : today, by: 'manager' });
  };
  const receive = () => {
    const warehouse = slip(0.15) ? 'WH2' : WAREHOUSE;
    const lines = Array.from({ length: between(1, 4) }, (): MovementLine => {
      const item = pick(ITEMS);
      return { item, ...(BATCHES[item] ? { batch: pick(BATCHES[item]) } : {}), quantity: part(between(2, 40), item), ...(chance(0.2) ? {} : { shelf: some(warehouse) }) };
    });
    move({ type: 'receipt', reason: pick(['opening stock', 'opening stock', 'purchase']), to: warehouse }, lines);
  };
  /** Lines for what is there: on the shelf where it lies, or without one for *Fill In*. */
  const taken = (warehouse: string, fill: boolean): MovementLine[] => {
    const rows = there(warehouse);
    if (rows.length === 0) return [];
    return Array.from({ length: between(1, 3) }, () => {
      const { item, batch, shelf, usable } = pick(rows);
      const all = rows.filter((one) => one.item === item).reduce((sum, one) => sum + Number(one.usable), 0);
      const names = !fill || chance(0.3);
      return {
        item, ...(batch !== null && (names || chance(0.3)) ? { batch } : {}), shelf: names ? shelf ?? null : null,
        quantity: part(fill && !names ? (all * between(5, 11)) / 10 : Number(usable), item),
      };
    });
  };
  const issue = () => {
    const fill = chance(0.5);
    const lines = taken(WAREHOUSE, fill);
    if (lines.length > 0) move({ type: 'issue', reason: 'own use', from: WAREHOUSE }, lines, { fill, on: fill && chance(0.7) ? today : date() });
  };
  const carry = () => {
    const [from, to] = pick([[WAREHOUSE, WAREHOUSE], [WAREHOUSE, WAREHOUSE], [WAREHOUSE, WAREHOUSE], [WAREHOUSE, 'WH2'], ['WH2', WAREHOUSE]]);
    const fill = chance(0.3);
    const lines = taken(from, fill).map((line) => (chance(0.1) ? line : { ...line, toShelf: some(to) }));
    if (lines.length > 0) move({ type: 'transfer', from, to }, lines, { fill, on: chance(0.8) ? today : date() });
  };
  const reverse = () => {
    const posted = model.movements().filter((id) => model.movement(id).status === 'posted' && model.movement(id).lines.every(({ hold }) => hold === undefined || chance(0.3)));
    if (posted.length > 0) tell({ do: 'reverse', movement: pick(posted), as: newId('M'), date: today, by: 'manager' });
  };
  const putAway = () => {
    const rows = model.shelves.notOnAShelf().filter(() => chance(0.7)).map(({ item, warehouse, batch }) => ({ item, warehouse, batch }));
    if (rows.length === 0) return;
    const { made = [] } = tell({ do: 'put away', rows, as: newId('M'), by: by() }) as { made?: string[] };
    for (const id of made) {
      const { type, from, to, date: on, lines } = model.movement(id);
      if (chance(0.7)) tell({ do: 'save', movement: { id, type, from, to, date: on, lines: lines.map((line) => ({ ...line, toShelf: line.toShelf ?? some(to) })) }, by: by() });
      tell({ do: 'post', movement: id, by: 'manager' });
    }
  };

  const count = () => {
    const id = newId('C');
    const of = chance(0.5) ? pick([...onShelves().map(({ id: one }) => one), undefined]) : undefined;
    // On the evening before, now and then.
    const countedAt = chance(0.2) ? new Date(moment - 86_400_000 * between(1, 2)).toISOString() : undefined;
    if (!tell({ do: 'start count', count: id, warehouse: WAREHOUSE, ...(of === undefined ? {} : { shelf: of }), ...(countedAt === undefined ? {} : { countedAt }), by: by() }).ok) return;
    tell({ do: 'load stock', count: id, by: by() });
    enter(id);
    if (chance(0.5)) pick([issue, carry, reverse, moveKept, finish])();
    if (!slip(0.15)) postCount(id);
  };
  /** Two shelves are counted by two people on one day, and both counts are posted on a later one. */
  const countTwo = () => {
    const two = onShelves().map(({ id }) => id);
    if (two.length < 2) return;
    const countedAt = new Date(moment - 86_400_000).toISOString();
    const ids = [two.splice(between(0, two.length - 1), 1)[0], pick(two)].map((shelf) => {
      const id = newId('C');
      return tell({ do: 'start count', count: id, warehouse: WAREHOUSE, shelf, countedAt, by: by() }).ok ? id : undefined;
    });
    for (const id of ids) {
      if (id === undefined) continue;
      tell({ do: 'load stock', count: id, by: by() });
      enter(id);
    }
    for (const id of ids) if (id !== undefined) postCount(id);
  };
  const enter = (id: string) => {
    const { lines, shelf: of } = model.count(id);
    for (const { item, batch, shelf } of lines.filter(() => chance(0.6)).slice(0, 5)) {
      const held = Number(model.onHand(item, WAREHOUSE, batch, shelf ?? null));
      const found = chance(0.6) ? held : Math.max(0, held + between(-3, 3));
      tell({ do: 'enter', count: id, item, batch, ...(shelf === undefined ? {} : { shelf }), quantity: found.toFixed(decimalsOf(item)), by: by() });
    }
    if (chance(0.3)) {
      const item = pick(ITEMS);
      const on = of ?? some();
      tell({ do: 'enter', count: id, item, batch: BATCHES[item] ? pick(BATCHES[item]) : null, ...(on === null ? {} : { shelf: on }), quantity: String(between(0, 6)), by: by() });
    }
  };
  const postCount = (id: string) => {
    const answer = tell({ do: 'post count', count: id, by: 'manager' });
    // Who is told to count again does.
    if (answer.ok || chance(0.3)) return;
    for (const { item, batch, shelf } of answer.again ?? []) {
      const line = { do: 'enter', count: id, item, batch, ...(shelf === undefined ? {} : { shelf }), by: 'manager' } as const;
      tell({ ...line, quantity: null });
      tell({ ...line, quantity: model.onHand(item, WAREHOUSE, batch, shelf ?? null) });
    }
    tell({ do: 'post count', count: id, by: 'manager' });
  };
  const countAgain = () => {
    const drafts = Array.from({ length: documents }, (_, at) => `C${String(at + 1).padStart(4, '0')}`).filter((id) => steps.some((step) => step.do === 'start count' && step.count === id)).filter((id) => model.count(id).status === 'draft');
    if (drafts.length > 0) postCount(pick(drafts));
  };

  const goods = (rows: ReturnType<typeof there>) => {
    const { item, warehouse, batch, shelf, usable } = pick(rows);
    return { item, warehouse, batch, shelf: slip(0.1) ? some() : shelf ?? null, quantity: part(usable, item) };
  };
  const withGoods = (work: (some: ReturnType<typeof goods>) => void) => {
    const rows = there();
    if (rows.length > 0) work(goods(rows));
  };
  const hold = () => withGoods((some) => void tell({ do: 'hold goods', goods: some, reason: 'other', by: 'quality manager' }));
  const inspect = () => withGoods((some) => void tell({ do: 'inspect goods', goods: some, plan: 'LOOK', by: 'inspector' }));
  const { quality } = model;
  const openHolds = () => quality.holds().filter((id) => quality.hold(id).status === 'open' || slip(0.03));
  const openInspections = () => quality.inspections().filter((id) => ['open', 'in progress'].includes(quality.inspection(id).status) || slip(0.02));
  const moveKept = () => {
    const all = [...openHolds(), ...openInspections()];
    if (all.length > 0) tell({ do: 'move', id: pick(all), shelf: some(), by: by() });
  };
  const decide = () => {
    const all = openHolds();
    if (all.length === 0) return;
    const id = pick(all);
    const { left, item, isGoods } = quality.hold(id);
    const decision = pick(['Good after All', 'Good after All', 'Use as Is', 'Scrap', 'Scrap', ...(isGoods ? ['Return to Supplier', 'Inspect Again'] as const : [])] as const);
    const answer = tell({
      do: 'decide', hold: id, decision, by: 'quality manager',
      how: { ...(chance(0.6) ? {} : { quantity: part(left, item) }), ...(decision === 'Use as Is' ? { note: 'It will do' } : {}), ...(decision === 'Return to Supplier' ? { supplier: 'SU1' } : {}) },
    });
    if (!answer.ok) return;
    const made = quality.hold(id).decisions.at(-1)?.document ?? (decision === 'Return to Supplier' ? model.movements().at(-1)! : null);
    if (made === null || !model.movements().includes(made)) return;
    if (chance(0.4)) moveKept();
    if (model.movement(made).status === 'draft') tell({ do: 'post', movement: made, by: 'manager' });
    if (chance(0.5)) moveKept();
    if (chance(0.5) && model.movement(made).status === 'posted') tell({ do: 'reverse', movement: made, as: newId('M'), date: today, by: 'manager' });
  };
  const takeBack = () => {
    const all = quality.holds().filter((one) => !quality.hold(one).isGoods && quality.hold(one).decisions.length > 0);
    if (all.length > 0) tell({ do: 'take back', hold: pick(all), decision: 1, by: 'quality manager' });
  };
  const finish = () => {
    const all = openInspections();
    if (all.length === 0) return;
    const id = pick(all);
    const { quantity, item, status } = quality.inspection(id);
    if (chance(0.2) && Number(quantity) > 1) tell({ do: 'split inspection', inspection: id, quantity: part(Number(quantity) - 1, item), by: 'inspector' });
    if (status === 'open') tell({ do: 'start inspection', inspection: id, by: 'inspector' });
    tell({ do: 'finish inspection', inspection: id, by: 'inspector', ...(chance(0.5) ? {} : { rejected: part(quality.inspection(id).quantity, item), reason: 'material' }) });
  };

  const make = () => {
    const waiting = model.making.orders().filter((id) => model.making.order(id).status === 'released');
    if (waiting.length === 0 || chance(0.3)) {
      const order = newId('W');
      const materials = ['BOLT', 'LAMP', 'WIRE'].filter(() => chance(0.6)).map((item) => ({ item, quantity: String(between(1, 3)), how: 'when reported' as const, warehouse: WAREHOUSE }));
      if (materials.length === 0) return;
      tell({ do: 'save work order', order: { id: order, product: pick(['FRAM', 'LAMP']), quantity: String(between(3, 20)), from: WAREHOUSE, to: WAREHOUSE, bill: null, materials }, by: 'production' });
      if (tell({ do: 'release work order', order, by: 'production' }).ok) waiting.push(order);
      if (waiting.length === 0) return;
    }
    const as = newId('R');
    const answer = tell({ do: 'report work', work: { order: pick(waiting), operation: 10, good: String(between(1, 6)), scrapped: '0', anyway: chance(0.3) }, person: 'Ann', as, by: 'production' });
    if (answer.ok && chance(0.3)) tell({ do: 'reverse made', document: as, as: newId('R'), date: today, by: 'production' });
  };
  const convert = () => {
    const [line] = taken(WAREHOUSE, false);
    if (!line) return;
    const conversion = newId('V');
    const into = pick(['BOLT', 'LAMP'].filter((item) => item !== line.item));
    const by2 = 'manager';
    if (!tell({ do: 'save conversion', conversion: { id: conversion, date: today, warehouse: WAREHOUSE, lines: [{ side: 'out', ...line }, { side: 'in', item: into, quantity: String(between(1, 9)), ...(chance(0.5) ? {} : { shelf: some() }) }] }, by: by2 }).ok) return;
    if (chance(0.3)) tell({ do: 'fill conversion', conversion, by: by2 });
    if (tell({ do: 'post conversion', conversion, by: by2 }).ok && chance(0.3)) tell({ do: 'reverse conversion', conversion, as: newId('V'), date: today, by: by2 });
  };

  const change = () => {
    const all = onShelves();
    const old = pick(all);
    const same = { id: old.id, warehouse: old.warehouse, code: old.code, standsIn: old.standsIn, walk: old.walk, active: old.active };
    const shelf: Shelf = pick([
      () => ({ id: newId('S'), warehouse: WAREHOUSE, standsIn: chance(0.7) ? pick(all).id : null, ...(chance(0.4) ? { walk: between(0, 9) } : {}) }),
      () => ({ ...same, standsIn: chance(0.7) ? pick(all).id : null }),
      () => ({ ...same, walk: chance(0.8) ? between(0, 9) : null }),
      () => ({ ...same, active: !old.active }),
      () => ({ ...same, code: chance(0.8) ? `K${between(1, 20)}` : pick(all).code }),
    ])();
    tell({ do: 'save shelf', shelf, by: slip(0.1) ? 'clerk' : 'manager' });
  };
  const remove = () => {
    let shelf = pick(onShelves()).id;
    // One that was made by mistake goes at once; most others have been used, and stay.
    if (chance(0.4)) tell({ do: 'save shelf', shelf: { id: (shelf = newId('S')), warehouse: WAREHOUSE }, by: 'manager' });
    tell({ do: 'delete shelf', shelf, by: slip(0.1) ? 'manager' : 'master data' });
  };
  const setUsual = () => void tell({ do: 'set usual shelf', item: pick([...ITEMS, 'FRAM']), warehouse: WAREHOUSE, shelf: chance(0.1) ? null : some() ?? pick(onShelves()).id, by: 'manager' });
  const goOn = () => {
    if (today >= addDays(firstDay, 3)) return;
    today = addDays(today, 1);
    tell({ do: 'next day', day: today });
  };

  for (const [id, standsIn] of [['A', null], ['A1', 'A'], ['A2', 'A'], ['B', null], ['B1', 'B']] as const) tell({ do: 'save shelf', shelf: { id, warehouse: WAREHOUSE, standsIn }, by: 'manager' });
  tell({ do: 'save shelf', shelf: { id: 'Z', warehouse: 'WH2' }, by: 'manager' });
  setUsual();
  receive();
  receive();
  const bag = ([
    [9, receive], [12, issue], [12, carry], [5, reverse], [4, putAway], [8, count], [3, countTwo], [3, countAgain], [6, hold], [3, inspect], [8, moveKept], [7, decide], [2, takeBack], [6, finish], [6, make], [4, convert],
    [6, change], [2, remove], [3, setUsual], [1, goOn],
  ] satisfies [number, () => void][]).flatMap(([weight, teller]) => Array<() => void>(weight).fill(teller));
  for (let tries = 0; steps.length < length && tries < length * 10; tries++) pick(bag)();
  return steps;
}
