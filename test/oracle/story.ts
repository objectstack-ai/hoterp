/**
 * Random documents, the same for the same seed. `story()` returns plain steps; a test plays each one on the model (`play`) and on
 * the app, and compares the answers, every balance and every ledger row.
 *
 * A story begins on the day `today` and goes on for up to three more days, with documents dated up to 12 days back. Codes are
 * capitals and digits of one length, so that they sort the same everywhere.
 *
 * With `trade` it also holds the orders, receipts, deliveries and returns of stage 2, which `trade-story.ts` tells, with `money` the
 * bills and payments of stage 3, which `money-story.ts` tells, and with `making` the bills of materials, work orders, issues and
 * reports of stage 4, which `making-story.ts` tells. With `costs` goods have a cost, and `cost-story.ts` tells what belongs to that.
 * With `conversions` goods are converted, which `converting-story.ts` tells.
 * With `blankets` orders are taken from blanket orders, which `blanket-story.ts` tells.
 * Goods on shelves have a story of their own, `shelves-story.ts`.
 * With `quality` some goods and pieces are inspected, and `quality-story.ts` tells the inspections, holds, decisions and blocked batches.
 */
import { onTestFailed } from 'vitest';
import { COST_STEPS, costTellers, playCosts, type CostKind, type CostStep } from './cost-story';
import { CORRECTIONS, createModel, type Again, type Answer, type ConversionLine, type Day, type Item, type Model, type Movement, type MovementLine, type ReorderLevel } from './model';
import { BLANKET_STEPS, blanketTellers, playBlanket, type BlanketStep } from './blanket-story';
import { CONVERTING_STEPS, convertingTellers, playConverting, type ConvertingStep } from './converting-story';
import { halfTellers } from './half-story';
import { madeBatches, madeItems, makingTellers, playMaking, workshop, type MakingKind, type MakingStep, type Workshop } from './making-story';
import { books, MONEY_STEPS, moneyTellers, office, playMoney, type MoneyExtra, type MoneyKind, type MoneyStep, type Office, type Rates } from './money-story';
import { isOn, laboratory, playQuality, QUALITY_STEPS, qualityTellers, type Laboratory, type QualityStep, type QualitySwitches } from './quality-story';
import { isRequest, playRequest, requestTellers, type RequestStep } from './request-story';
import { CORRECTING_STEPS, correctingTellers, playCorrecting, type CorrectingStep } from './correcting-story';
import { playShelves, SHELF_STEPS, type ShelfStep } from './shelves-story';
import { market, playTrade, tradeTellers, type Market, type TradeKind, type TradeStep } from './trade-story';

const DAY = 86_400_000;
export const addDays = (day: Day, days: number): Day => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

// ---- The company a story starts from ----

export interface World {
  groups: { code: string; parent?: string }[];
  items: (Item & { group: string; units?: Record<string, string> })[];
  warehouses: string[];
  /** Holds nothing and is inactive from the start. */
  inactiveWarehouse: string;
  batches: { item: string; number: string; expires?: Day }[];
  levels: ReorderLevel[];
  /** For a story with `trade` only. */
  market?: Market;
  /** For a story with `money` or `costs` only. */
  rates?: Rates;
  office?: Office;
  /** For a story with `making` only. */
  workshop?: Workshop;
  /** For a story with `quality` only. */
  laboratory?: Laboratory;
}

const stockroom = (today: Day): World => ({
  groups: [{ code: 'GOODS' }, { code: 'PARTS', parent: 'GOODS' }, { code: 'FLUIDS', parent: 'GOODS' }, { code: 'SMALL', parent: 'PARTS' }],
  items: [
    { code: 'BOLT', group: 'SMALL', unit: 'piece', decimals: 0, units: { box: '200', strip: '12.5' } },
    { code: 'LAMP', group: 'GOODS', unit: 'piece', decimals: 0 },
    // One can comes out as exactly half a millilitre more than its litre.
    { code: 'PNT1', group: 'FLUIDS', unit: 'litre', decimals: 3, units: { can: '1.0005', gallon: '3.78541' } },
    { code: 'WIRE', group: 'PARTS', unit: 'metre', decimals: 2, units: { roll: '30.455' } },
    { code: 'DUST', group: 'FLUIDS', unit: 'gram', decimals: 5, units: { pinch: '0.33333' } },
    { code: 'RESN', group: 'FLUIDS', unit: 'kilogram', decimals: 3, batches: true, units: { pail: '2.5' } },
    { code: 'SEAL', group: 'SMALL', unit: 'piece', decimals: 0, batches: true, units: { box: '24' } },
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

/**
 * `trade` adds customers, suppliers, prices and a service, and what some items may exceed an order by; `making` adds work centers, and
 * three items with a bill of materials; `money` exchange and tax rates, terms, categories and money accounts, for a story with `money`,
 * `costs` or both, and needs `trade`; `quality` inspection plans.
 */
export const world = (today: Day, trade = false, making = false, money = false, quality = false): World => (
  { ...withMoney(today, trade, making, money), ...(quality ? { laboratory: laboratory(making, trade) } : {}) }
);
const withMoney = (today: Day, trade: boolean, making: boolean, money: boolean): World => {
  if (!money) return withoutMoney(today, trade, making);
  const { market, items, ...places } = withoutMoney(today, true, making);
  const { market: { customers, suppliers, ...rest }, rates } = books(today, addDays, market!);
  const desk = office();
  const more = ({ code }: { code: string }) => ({ ...(desk.termsOf[code] ? { terms: desk.termsOf[code] } : {}), ...(desk.taxRateOf[code] ? { taxRate: desk.taxRateOf[code] } : {}) });
  return {
    ...places, rates, office: desk, items: items.map((item) => ({ ...item, ...more(item) })),
    market: { ...rest, customers: customers.map((one) => ({ ...one, ...more(one) })), suppliers: suppliers.map((one) => ({ ...one, ...more(one) })) },
  };
};
const withoutMoney = (today: Day, trade: boolean, making: boolean): World => {
  const room = stockroom(today);
  const places = !making ? room : { ...room, items: [...room.items, ...madeItems], batches: [...room.batches, ...madeBatches], workshop: workshop() };
  if (!trade) return places;
  const more: Record<string, Partial<Item>> = { WIRE: { mayExceed: '5' }, LAMP: { supplier: 'SU1' }, RESN: { mayExceed: '2.5', supplier: 'SU2' } };
  return {
    ...places,
    items: [
      ...places.items.map((item) => ({ ...item, ...more[item.code] })),
      { code: 'FITT', group: 'GOODS', unit: 'hour', decimals: 2, kind: 'service', units: { day: '7.5' } },
    ],
    market: market(today, addDays),
  };
};

/** Puts the world into a model. The app's test creates the same records in the app. */
export function settle(model: Model, { groups, items, warehouses, inactiveWarehouse, batches, levels, market, workshop, rates, office: desk, laboratory: lab }: World) {
  for (const { code, parent } of groups) model.saveGroup(code, parent);
  const answers = [
    ...(rates?.exchange.map((rate) => model.money.saveExchangeRate(rate)) ?? []),
    ...(rates?.tax.map((rate) => model.money.saveTaxRate(rate)) ?? []),
    ...(desk?.terms.map((terms) => model.money.saveTerms(terms)) ?? []),
    ...(desk?.categories.map((category) => model.money.saveCategory(category)) ?? []),
    ...(desk?.accounts.map((account) => model.money.saveMoneyAccount(account)) ?? []),
    ...items.flatMap(({ units = {}, ...item }) => [
      model.saveItem(item),
      ...Object.entries(units).map(([unit, holds]) => model.saveUnit(item.code, unit, holds)),
    ]),
    ...warehouses.map((code) => model.saveWarehouse(code)),
    model.saveWarehouse(inactiveWarehouse, false),
    ...batches.map((batch) => model.saveBatch(batch)),
    ...levels.map((level) => model.saveLevel(level)),
    ...(market?.customers.map((customer) => model.saveCustomer(customer)) ?? []),
    ...(market?.suppliers.map((supplier) => model.saveSupplier(supplier)) ?? []),
    ...(market?.prices.map((price) => model.addSalesPrice(price)) ?? []),
    ...(market?.offers.map((offer) => model.saveSupplierItem(offer)) ?? []),
    ...(workshop?.centers.map((center) => model.making.saveWorkCenter(center)) ?? []),
    ...(workshop?.bills.flatMap((bill) => [model.making.saveBill(bill), model.making.activate(bill.id)]) ?? []),
    ...(lab?.plans.map((plan) => model.quality.savePlan(plan)) ?? []),
    ...Object.entries(lab?.itemPlans ?? {}).map(([item, plans]) => model.quality.setItemPlans(item, plans)),
    ...(lab?.trusted.map(({ item, supplier }) => model.quality.trust(item, supplier)) ?? []),
  ];
  const refused = answers.find((answer) => !answer.ok);
  if (refused) throw new Error(`The world was refused: ${JSON.stringify(refused)}`);
  for (const [warehouse, keeper] of Object.entries(lab?.keepers ?? {})) model.quality.saveKeeper(warehouse, keeper);
}

// ---- Steps ----

export type Who = 'clerk' | 'manager';
/** Any step that a story may hold. */
export type AnyStep = CorrectingStep | ShelfStep | BlanketStep | ConvertingStep | CostStep | RequestStep | Step | TradeStep | MakingStep | MoneyStep | QualityStep;
export type Step =
  /** Midnight: from here on it is `day`. The test moves its clock and the app's there. */
  | { do: 'next day'; day: Day }
  | { do: 'save'; movement: Movement & { date: Day }; by: Who }
  | { do: 'fill batches'; movement: string; by: Who }
  | { do: 'post'; movement: string; by: Who }
  | { do: 'reverse'; movement: string; as: string; date: Day; by: Who }
  /**
   * A count written on paper has a *counted at*: right after an earlier step of the story (`countedAfter`, its index), or a moment
   * on a day before the story (`countedAt`), when the system held nothing yet.
   */
  | { do: 'start count'; count: string; warehouse: string; group?: string; countedAfter?: number; countedAt?: string; shelf?: string; by: Who }
  | { do: 'load stock'; count: string; by: Who }
  | { do: 'enter'; count: string; item: string; batch: string | null; shelf?: string; quantity: string | null; by: Who }
  | { do: 'work out'; count: string; by: Who }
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
export function play(model: Model, step: AnyStep, moments: number[], { items }: World): Answer {
  switch (step.do) {
    case 'next day': return { ok: true };
    case 'save': return model.save(step.movement, [step.by]);
    case 'fill batches': return model.fillBatches(step.movement, [step.by]);
    case 'post': return model.post(step.movement, [step.by]);
    case 'reverse': return model.reverse(step.movement, step.as, { date: step.date, by: [step.by] });
    case 'start count': {
      const { count, warehouse, group, shelf, countedAfter } = step;
      const countedAt = countedAfter !== undefined ? moments[countedAfter] : step.countedAt && Date.parse(step.countedAt);
      return model.startCount({ id: count, warehouse, group, shelf, countedAt: countedAt || undefined }, [step.by]);
    }
    case 'load stock': return model.loadStock(step.count, [step.by]);
    case 'enter': return model.enter(step.count, step.item, step.batch, step.quantity, [step.by], step.shelf ?? null);
    case 'work out': return model.workOut(step.count, [step.by]);
    case 'post count': return model.postCount(step.count, [step.by]);
    case 'close': return model.close(step.through, [step.by]);
    case 'change unit': return model.saveUnit(step.item, step.unit, step.holds);
    case 'switch item': {
      const { units: _, ...item } = items.find(({ code }) => code === step.item)!;
      const { mayExceed, mayBeDeliveredAbove } = model.item(step.item);
      return model.saveItem({ ...item, mayExceed, mayBeDeliveredAbove, active: step.active });
    }
    case 'close warehouse': return model.saveWarehouse(step.warehouse, false);
    default: return isCorrecting(step) ? playCorrecting(model, step) : isOfShelves(step) ? playShelves(model, step) : isConverting(step) ? playConverting(model, step) : isBlanket(step) ? playBlanket(model, step) : isRequest(step) ? playRequest(model, step) : isQuality(step) ? playQuality(model, step) : isMoney(step) ? playMoney(model, step) : isCosts(step) ? playCosts(model, step) : isMaking(step) ? playMaking(model, step) : playTrade(model, step);
  }
}
const isCorrecting = <T extends { do: string }>(step: T | CorrectingStep): step is CorrectingStep => CORRECTING_STEPS.has(step.do);
const isOfShelves = <T extends { do: string }>(step: T | ShelfStep): step is ShelfStep => SHELF_STEPS.has(step.do);
const isConverting = <T extends { do: string }>(step: T | ConvertingStep): step is ConvertingStep => CONVERTING_STEPS.has(step.do);
const isBlanket = <T extends { do: string }>(step: T | BlanketStep): step is BlanketStep => BLANKET_STEPS.has(step.do);
const isQuality = (step: TradeStep | MakingStep | MoneyStep | CostStep | QualityStep): step is QualityStep => QUALITY_STEPS.has(step.do);
const isMoney = (step: TradeStep | MakingStep | MoneyStep | CostStep): step is MoneyStep => MONEY_STEPS.has(step.do);
const isCosts = (step: TradeStep | MakingStep | CostStep): step is CostStep => COST_STEPS.has(step.do);
const isMaking = (step: TradeStep | MakingStep): step is MakingStep => MAKING_STEPS.has(step.do);
const MAKING_STEPS = new Set<string>([
  'save bill', 'activate', 'new version', 'save work order', 'load bill', 'release work order', 'reopen work order', 'cancel work order', 'delete work order',
  'finish', 'copy work order', 'change work dates', 'reserve for work order', 'free materials', 'save level', 'make low', 'make missing', 'request materials',
  'submit materials request', 'withdraw materials request', 'delete materials request', 'issue materials', 'return materials', 'save material issue', 'fill material issue', 'post material issue',
  'delete material issue', 'save report', 'post report', 'delete report', 'start work', 'report work', 'stop work', 'reverse made',
] satisfies MakingStep['do'][]);

// ---- The generator ----

export const KINDS = [
  'receipt', 'issue', 'transfer', 'reversal', 'count', 'closing', 'fill batches', 'master data', 'next day',
  /** Not documents of their own, but what the others may contain. */
  'batches', 'dates in the past', 'refusals',
] as const;
export type Kind = (typeof KINDS)[number];

export interface StoryOptions {
  seed: number;
  /** About how many steps. */
  length?: number;
  /** The first day. */
  today: Day;
  /** Everything is on unless switched off. `fill batches` needs `batches`. */
  kinds?: Partial<Record<Kind, boolean>>;
  /**
   * Stage 2: orders and what follows from them, left out unless asked for. `true` for all of it, or switches; what is not switched off
   * is on. The switches in `kinds` hold for these documents too, where they fit.
   */
  trade?: boolean | Partial<Record<TradeKind, boolean>>;
  /** Part 2B of stage 2: purchase requests and what is ordered from them, left out unless asked for. It needs `trade`. */
  requests?: boolean;
  /** Drafts for a part of a piece before the buttons that ask for goods again (`half-story.ts`), left out unless asked for. It needs `requests`. */
  halfPieces?: boolean;
  /**
   * Rule 47: *Order* on lines of requests with a warehouse for lines without one, now and then an inactive one, and requests with such lines, left out
   * unless asked for. It needs `requests`.
   */
  warehouseForLines?: boolean;
  /** Part 7B of stage 7: blanket orders and orders from them, left out unless asked for. It needs `trade`. */
  blankets?: boolean;
  /** Part 7D of stage 7: conversions, left out unless asked for. */
  conversions?: boolean;
  /** Part 7F of stage 7: *Correct* on whatever the story has posted, left out unless asked for. */
  corrections?: boolean;
  /** Stage 3, parts 3A and 3B: bills and payments, left out unless asked for, with switches as `trade` has them. It needs `trade`. */
  money?: boolean | Partial<Record<MoneyKind | MoneyExtra, boolean>>;
  /** Stage 3, part 3C: what goods cost, in the same way. It needs `trade`; with `money` too, an added cost may come from a supplier's bill. */
  costs?: boolean | Partial<Record<CostKind, boolean>>;
  /** Part 4C is installed: for a story with `costs` and `making`. */
  productCosts?: boolean;
  /** Stage 4, part 4A, in the same way. */
  making?: boolean | Partial<Record<MakingKind, boolean>>;
  /** Stage 4, part 4B: goods are reserved for work orders, and these are made for somebody. It needs `making`. */
  workOrderReservations?: boolean;
  /** The rest of part 4B: what is missing is made, and requested for work orders. It needs `workOrderReservations`, and sees what there is of `trade` and `requests`. */
  makeMissing?: boolean;
  /** Stage 6, inspection, in the same way. With `making` pieces are inspected too. */
  quality?: QualitySwitches;
}

/** Numbers from 0 to 1 that depend on the seed alone (mulberry32). */
export function dice(seed: number) {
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

/** Prints how to tell the story again when the running test fails, or at once when it is told outside a test. */
export function nameOnFailure(options: { seed: number }, teller = 'story') {
  const print = () => console.error(`The story was ${teller}(${JSON.stringify(options)})`);
  try {
    onTestFailed(print);
  } catch {
    print();
  }
}

/**
 * Most documents of a story are posted. With `refusals`, it also holds steps that break a rule, by accident or on purpose.
 * Without, every step is accepted. The seed is printed when the test fails.
 */
export function story(options: StoryOptions & { trade?: false; blankets?: false; conversions?: false; corrections?: false; requests?: false; making?: false; money?: false; costs?: false; quality?: false }): Step[];
export function story(options: StoryOptions & { blankets?: false; conversions?: false; corrections?: false; requests?: false; making?: false; money?: false; costs?: false; quality?: false }): (Step | TradeStep)[];
export function story(options: StoryOptions): AnyStep[];
export function story(options: StoryOptions): AnyStep[] {
  nameOnFailure(options);
  const { seed, length = 200, today, kinds = {}, trade = false, requests = false, halfPieces = false, warehouseForLines = false, blankets = false, conversions = false, corrections = false, making = false, workOrderReservations = false, makeMissing = false, money = false, costs = false, productCosts = false, quality = false } = options;
  if (productCosts && !(costs && making)) throw new Error('A story of what products cost needs costs and making');
  if ((money || costs) && !trade) throw new Error('A story of bills or costs needs orders: trade');
  if (requests && !trade) throw new Error('A story of requests needs orders: trade');
  if (blankets && !trade) throw new Error('A story of blanket orders needs orders: trade');
  if (halfPieces && !requests) throw new Error('A story of drafts for a part of a piece needs requests');
  if (warehouseForLines && !requests) throw new Error('A story of a warehouse for lines of requests needs requests');
  if (workOrderReservations && !making) throw new Error('A story of reservations for work orders needs them: making');
  if (makeMissing && !workOrderReservations) throw new Error('A story of what is missing needs reservations: workOrderReservations');
  const { between, chance, pick } = dice(seed);
  const on = (kind: Kind) => kinds[kind] !== false;
  /** Now and then something goes wrong, if the story may hold refusals. */
  const slip = (share: number) => on('refusals') && chance(share);
  const places = world(today, trade !== false, making !== false, money !== false || costs !== false, quality !== false);
  const items = places.items.filter((item) => (on('batches') || !item.batches) && item.kind !== 'service');
  const itemOf = (wanted: string) => places.items.find(({ code }) => code === wanted)!;
  const batchesOf = (item: string) => places.batches.filter((batch) => batch.item === item);
  const expiryOf = (item: string, batch: string | null) => places.batches.find((b) => b.item === item && b.number === batch)?.expires;

  // The story is played while it is written, so that most of it makes sense. One step a second, each day from midnight.
  const steps: AnyStep[] = [];
  const moments: number[] = [];
  let day = today;
  const now = () => Date.parse(day) + (steps.length + 1) * 1000;
  const model = createModel({ now, billing: money !== false || costs !== false, costs: costs !== false, workOrderCosts: productCosts, workOrderReservations });
  settle(model, places);

  /** Rule 213 for returns, which a story with `quality` tells of when it is asked to. */
  const fromHolds = isOn(quality, 'back from a hold');
  /** Rule 214 for what comes back from *Rework*, the same way. */
  const fromWorkshop = isOn(quality, 'back from the workshop');
  const hasOfHolds = (order: string) => model.making.issues().map((id) => model.making.issue(id)).some((issue) => issue.order === order && issue.status === 'posted' && issue.lines.some(({ hold }) => hold !== undefined));
  /** Adds the step, or leaves it out when it is refused and refusals are switched off. */
  const tell = (step: AnyStep): Answer => {
    if (!fromWorkshop && step.do === 'return materials' && hasOfHolds(step.order)) return { ok: false, rule: 214, says: 'This story does not tell of it' };
    const answer = play(model, step, moments, places);
    if (answer.ok || (on('refusals') && (fromHolds || !(answer.broughtBack || answer.fromItsHold)) && (fromWorkshop || !answer.outFrom))) {
      moments.push(now());
      steps.push(step);
    }
    // Rule 46: most that are asked whether it was meant say yes.
    return step.do === 'confirm' && 'order' in step && !answer.ok && answer.orderedTwice && chance(0.7) ? tell({ ...step, anyway: true }) : answer;
  };

  let documents = 0;
  let closedThrough = addDays(today, -100);
  let lampIsActive = true;
  const posted: string[] = [];
  const reversed: string[] = [];
  const openCounts: { count: string; paperDay?: Day }[] = [];
  const newId = (letter: string) => `${letter}${String(++documents).padStart(4, '0')}`;
  const anyone = (): Who => pick(['clerk', 'manager']);

  /** How many days back is still open, 12 at most. */
  const daysOpen = () => Math.min(12, (Date.parse(day) - Date.parse(closedThrough)) / DAY - 1);
  const someDate = () => {
    if (!on('dates in the past') || chance(0.5)) return day;
    const back = slip(0.05) ? 12 : daysOpen();
    return back > 0 ? addDays(day, -between(1, back)) : day;
  };
  const daysTold = () => (Date.parse(day) - Date.parse(today)) / DAY;

  // Quantities are drawn as whole numbers of the item's smallest quantity.
  const decimal = (whole: number, decimals: number) => (whole / 10 ** decimals).toFixed(decimals);
  const inSteps = (item: string, quantity: string) => Math.round(Number(quantity) * 10 ** itemOf(item).decimals);
  /** What neither waits nor is held, now and then with that; nothing of a blocked batch. */
  const usableHere = (item: string, warehouse: string, batch: string | null) => {
    if (slip(0.04)) return Infinity;
    if (model.quality.blocked().some((one) => one.item === item && one.batch === batch)) return 0;
    const here = model.inStock().find((one) => one.item === item && one.warehouse === warehouse && one.batch === batch);
    return here ? inSteps(item, here.usable) : 0;
  };
  /** What can be taken out on a day without leaving that day or a later one below zero. */
  const room = (item: string, warehouse: string, batch: string | null, date: Day) => {
    const rows = model.ledger().filter((row) => row.item === item && row.warehouse === warehouse && row.batch === batch);
    const endOf = (day: Day) => rows.reduce((sum, row) => (row.date <= day ? sum + inSteps(item, row.quantity) : sum), 0);
    const there = Math.min(...[date, ...rows.map((row) => row.date).filter((day) => day > date)].map(endOf));
    return quality === false ? there : Math.min(there, usableHere(item, warehouse, batch));
  };
  /** Part of what there is, in the base unit or another. */
  const partOf = (code: string, most: number): Pick<MovementLine, 'quantity' | 'unit'> => {
    const { decimals, units = {} } = itemOf(code);
    if (chance(0.3) && Object.keys(units).length > 0) {
      const unit = pick(Object.keys(units));
      const fits = Math.floor(most / 10 ** decimals / Number(units[unit]));
      // Two strips of 12.5 are whole pieces, one is not.
      if (decimals === 0 && fits >= 2) return { unit, quantity: String(2 * between(1, Math.min(3, Math.floor(fits / 2)))) };
      if (decimals > 0 && fits >= 1) return { unit, quantity: decimal(between(1, Math.min(60, fits * 10)), 1) };
    }
    return { quantity: decimal(between(1, chance(0.2) ? most : Math.ceil(most / 3)), decimals) };
  };

  const received = (): MovementLine => {
    const item = pick(items.filter(({ code }) => code !== 'LAMP' || lampIsActive || slip(0.1)));
    const most = (item.units && chance(0.4) ? 6 * Math.max(...Object.values(item.units).map(Number)) : 60) * 10 ** item.decimals;
    const unitCost = costs && chance(0.7) ? { unitCost: decimal(between(0, chance(0.5) ? 1_000 : 99_999_999), 5) } : {};
    return { item: item.code, ...partOf(item.code, most), ...unitCost, ...(item.batches ? { batch: pick(batchesOf(item.code)).number } : {}) };
  };

  const unreserved = (item: string, warehouse: string) => Math.max(0, inSteps(item, model.available(item, warehouse).free));
  /** Lines that take goods out of a warehouse, together mostly no more than there is. `blank`: some of them name no batch. */
  const takenLines = (warehouse: string, date: Day, expiredToo: boolean, blank: boolean) => {
    // Batches that have expired by today are not filled in, whatever the date.
    const goodOn = blank ? day : date;
    const there = model.balances()
      .filter((balance) => balance.warehouse === warehouse && items.some(({ code }) => code === balance.item))
      .filter(({ item, batch }) => expiredToo || (expiryOf(item, batch) ?? goodOn) >= goodOn || (!blank && slip(0.1)))
      .map(({ item, batch }) => ({ item, batch, left: Math.min(room(item, warehouse, batch, date), (trade || workOrderReservations) && !slip(0.1) ? unreserved(item, warehouse) : Infinity) }));
    const lines: MovementLine[] = [];
    const takeOne = (withBatch: boolean) => {
      const some = there.filter(({ batch, left }) => (withBatch || batch !== null) && (left > 0 || slip(0.02)));
      if (some.length === 0) return;
      const { item, batch } = pick(some);
      const sources = withBatch ? some.filter((other) => other.item === item && other.batch === batch) : some.filter((other) => other.item === item);
      const left = sources.reduce((sum, source) => sum + source.left, 0);
      const part = partOf(item, slip(0.06) ? left * 3 + 10 : Math.max(1, left));
      lines.push({ item, ...part, ...(withBatch && batch !== null ? { batch } : {}) });
      let open = Math.ceil(Number(part.quantity) * (part.unit ? Number(itemOf(item).units![part.unit]) : 1) * 10 ** itemOf(item).decimals);
      for (const source of sources) {
        const from = Math.min(open, source.left);
        source.left -= from;
        open -= from;
      }
    };
    if (blank) {
      if (chance(0.5)) takeOne(true);
      for (let n = between(1, 2); n > 0; n--) takeOne(false);
      // The lines that name a batch take theirs first, wherever they stand.
      if (chance(0.5)) lines.reverse();
    } else for (let n = between(1, 4); n > 0; n--) takeOne(true);
    return lines;
  };

  /** Breaks a rule on purpose. */
  const spoil = (movement: Movement & { date: Day }): Movement & { date: Day } => {
    const [first, ...rest] = movement.lines;
    const tracked = itemOf(first.item).batches;
    const withFirst = (line: MovementLine) => ({ ...movement, lines: [line, ...rest] });
    return pick([
      withFirst({ ...first, quantity: '0' }),
      withFirst({ ...first, quantity: '-1' }),
      withFirst({ ...first, quantity: '1.234567' }),
      withFirst({ item: 'WIRE', quantity: '1.005' }),
      withFirst({ item: 'BOLT', quantity: '0.333', unit: 'box' }),
      withFirst({ item: 'WIRE', quantity: '0.0001', unit: 'roll' }),
      ...(movement.type === 'receipt' ? [] : [withFirst({ ...first, unit: undefined, quantity: '99999' })]),
      ...(on('batches') ? [withFirst({ ...first, batch: tracked ? undefined : 'R1' })] : []),
      { ...movement, lines: [] },
      { ...movement, date: addDays(day, 1) },
      movement.type === 'receipt' ? { ...movement, to: places.inactiveWarehouse } : { ...movement, from: places.inactiveWarehouse },
      ...(movement.type === 'transfer' ? [{ ...movement, to: movement.from }] : []),
    ]);
  };

  /** Gives whether there is a draft of it now, or a posted one. */
  const saveAndPost = (movement: Movement & { date: Day }, fill = false) => {
    const writer = movement.lines.some(({ unitCost }) => unitCost !== undefined) ? (slip(0.03) ? 'clerk' : 'manager') : anyone();
    if (!tell({ do: 'save', movement, by: writer }).ok) return false;
    if (fill) tell({ do: 'fill batches', movement: movement.id, by: anyone() });
    // For a manager: corrections, and goods that left before their batch expired and are entered after it.
    const expired = ({ item, batch }: MovementLine) => batch !== undefined && (expiryOf(item, batch) ?? day) < day;
    const forManager = CORRECTIONS.includes(movement.reason ?? '') ||
      (movement.type === 'issue' && movement.reason !== 'returned to supplier' && movement.lines.some(expired));
    const by = forManager ? (slip(0.15) ? 'clerk' : 'manager') : anyone();
    if (tell({ do: 'post', movement: movement.id, by }).ok) posted.push(movement.id);
    return true;
  };

  const tellMovement = (type: Movement['type'], fill = false) => {
    const from = type === 'receipt' ? undefined : pick(places.warehouses);
    const to = type === 'issue' ? undefined : pick(places.warehouses.filter((code) => code !== from));
    // Batches are filled in from the stock of now, so an earlier date often does not fit.
    const date = fill && chance(0.7) ? day : someDate();
    const reason = {
      receipt: () => pick(['purchase', 'purchase', 'returned by customer', 'made', 'brought back', 'opening stock', 'found', 'other']),
      issue: () => pick(['sale', 'sale', 'used in making', 'own use', 'sample', 'returned to supplier', 'scrap', 'other']),
      transfer: () => undefined,
    }[type]();
    const expiredToo = !fill && (type === 'transfer' || reason === 'scrap' || reason === 'returned to supplier');
    const lines = from === undefined ? Array.from({ length: between(1, 4) }, received) : takenLines(from, date, expiredToo, fill);
    if (lines.length === 0) return;
    const movement: Movement & { date: Day } = { id: newId('M'), type, reason, date, from, to, lines };
    if (reason === 'other' && !slip(0.1)) movement.note = 'As the manager said';
    if ((money || costs) && (reason === 'purchase' || reason === 'sale') && chance(0.6)) movement.partner = reason === 'sale' ? 'CU1' : 'SU1';
    if (!saveAndPost(slip(0.1) ? spoil(movement) : movement, fill)) return;
    if (slip(0.04)) tell({ do: 'post', movement: movement.id, by: 'manager' });
    if (slip(0.04)) tell({ do: 'save', movement: { ...movement, date: day }, by: 'manager' });
  };

  /**
   * Rule 14 beyond the document's own day: goods come in, all go out again, new ones come in today. Taking some of the first ones
   * on a day between fits that day and today, but not the day on which everything had left.
   */
  const tellLaterGap = () => {
    const open = daysOpen();
    if (open < 3) return;
    const item = pick(items.filter(({ code }) => code !== 'LAMP'));
    const batch = item.batches ? pick(batchesOf(item.code).filter(({ expires }) => expires === undefined || expires > day)).number : undefined;
    const [warehouse, other] = chance(0.5) ? places.warehouses : [...places.warehouses].reverse();
    const cameIn = between(3, open);
    const allLeft = between(1, cameIn - 2);
    const goods = between(5, 60) * 10 ** item.decimals;
    const line = (whole: number): MovementLine[] => [{ item: item.code, quantity: decimal(whole, item.decimals), ...(batch ? { batch } : {}) }];
    const into = (back: number) =>
      saveAndPost({ id: newId('M'), type: 'receipt', reason: 'purchase', date: addDays(day, -back), to: warehouse, lines: line(goods) });
    const outOf = (back: number, whole: number) => {
      const movement = { id: newId('M'), date: addDays(day, -back), from: warehouse, lines: line(whole) };
      saveAndPost(chance(0.3) ? { ...movement, type: 'transfer', to: other } : { ...movement, type: 'issue', reason: 'sale' });
    };
    into(cameIn);
    outOf(allLeft, room(item.code, warehouse, batch ?? null, addDays(day, -allLeft)));
    into(0);
    outOf(between(allLeft + 1, cameIn), between(1, goods));
  };

  /** Whether the goods a movement brought are still there on the day it would be reversed. */
  const reversible = (movement: string, date: Day) => model.ledger().filter((row) => row.document === movement)
    .every((row) => inSteps(row.item, row.quantity) <= Math.max(0, room(row.item, row.warehouse, row.batch, date)));
  const tellReversal = () => {
    const dateFor = (movement: string) => {
      const { date } = model.movement(movement);
      return slip(0.03) ? addDays(date, -1) : date > closedThrough && chance(0.3) ? date : day;
    };
    const wanted = (slip(0.1) && reversed.length > 0 ? reversed : posted).map((movement) => ({ movement, date: dateFor(movement) }));
    const good = slip(0.15) ? wanted : wanted.filter(({ movement, date }) => reversible(movement, date));
    if (good.length === 0) return;
    const { movement, date } = pick(good);
    const as = newId('M');
    if (tell({ do: 'reverse', movement, as, date, by: slip(0.05) ? 'clerk' : 'manager' }).ok) {
      posted.splice(posted.indexOf(movement), 1);
      reversed.push(movement, as);
    }
  };

  /** What a person would find: mostly what the system holds, sometimes a little more or less, now and then nothing at all. */
  const found = (item: string, warehouse: string, batch: string | null) => {
    if (chance(0.05)) return '0';
    const held = inSteps(item, model.onHand(item, warehouse, batch));
    return decimal(Math.max(0, chance(0.4) ? held : held + between(-5, 5)), itemOf(item).decimals);
  };
  /** The items and batches a count names are emptied and counted again. */
  const countAgain = (count: string, warehouse: string, again: Again[]) => {
    for (const { item, batch } of again) {
      tell({ do: 'enter', count, item, batch, quantity: null, by: 'clerk' });
      tell({ do: 'enter', count, item, batch, quantity: found(item, warehouse, batch), by: 'clerk' });
    }
  };
  const startCount = () => {
    const count = newId('C');
    const warehouse = pick(places.warehouses);
    // A day before the story, so that everything the system holds came later.
    const paperDays = Math.min(3, daysOpen() - daysTold());
    const paperDay = on('dates in the past') && paperDays > 0 && chance(0.2) ? addDays(today, -between(1, paperDays)) : undefined;
    const countedAfter = paperDay === undefined && steps.length > 0 && chance(0.2) ? between(Math.max(0, steps.length - 15), steps.length - 1) : undefined;
    const group = chance(0.3) ? pick(places.groups).code : undefined;
    const countedAt = paperDay && `${paperDay}T12:00:00Z`;
    if (!tell({ do: 'start count', count, warehouse, group, countedAfter, countedAt, by: anyone() }).ok) return;
    openCounts.push({ count, paperDay });
    if (chance(paperDay ? 0.2 : 0.8)) tell({ do: 'load stock', count, by: anyone() });
  };
  const goOnCounting = () => {
    const open = pick(openCounts);
    const { count, paperDay } = open;
    const { warehouse, lines } = model.count(count);
    const done = () => openCounts.splice(openCounts.indexOf(open), 1);
    if (lines.some((line) => line.counted !== null) ? chance(0.4) : slip(0.05)) {
      if (chance(0.4)) {
        const looked = tell({ do: 'work out', count, by: slip(0.05) ? 'clerk' : 'manager' });
        if (looked.again && chance(0.5)) countAgain(count, warehouse, looked.again);
        // Some counts are left for later, perhaps for the next day.
        if (chance(0.3)) return;
      }
      const postIt = () => tell({ do: 'post count', count, by: slip(0.05) ? 'clerk' : 'manager' });
      const answer = postIt();
      if (answer.ok) return void done();
      const again = answer.again ?? [];
      countAgain(count, warehouse, again);
      // A count on paper keeps its moment, so counting again does not help it: some stay drafts.
      if (again.length > 0 && chance(0.7) ? postIt().ok || chance(0.5) : chance(0.3)) done();
      return;
    }
    for (let entries = between(1, 3); entries > 0; entries--) {
      const byHand = () => {
        const item = pick(items);
        return { item: item.code, batch: item.batches ? pick(batchesOf(item.code)).number : null };
      };
      const line = lines.length > 0 && chance(paperDay ? 0.3 : 0.8) ? pick(lines) : byHand();
      // Everything of a day before the story is entered late, and asks for a new count.
      const enteredLate = paperDay !== undefined && model.ledger().some((row) =>
        row.item === line.item && row.batch === line.batch && row.warehouse === warehouse && row.date <= paperDay);
      if (enteredLate && !slip(0.2)) continue;
      const quantity = slip(0.04) ? '0.123456' : found(line.item, warehouse, line.batch);
      tell({ do: 'enter', count, item: line.item, batch: line.batch, quantity, by: anyone() });
    }
  };

  const tellMasterData = () => {
    if (slip(0.2)) {
      const full = places.warehouses.filter((code) => model.balances().some((balance) => balance.warehouse === code));
      if (full.length > 0) tell({ do: 'close warehouse', warehouse: pick(full) });
    } else if (chance(0.5)) {
      lampIsActive = chance(0.7);
      tell({ do: 'switch item', item: 'LAMP', active: lampIsActive });
    } else {
      const { item, unit, holds } = pick([
        { item: 'BOLT', unit: 'box', holds: ['100', '200', '250'] },
        { item: 'PNT1', unit: 'can', holds: ['1.0005', '0.7505', '2.12345'] },
      ]);
      const size = pick(holds);
      tell({ do: 'change unit', item, unit, holds: size });
      itemOf(item).units![unit] = size;
    }
  };

  const tellClosing = (through = addDays(day, slip(0.1) ? 1 : -between(5, 14))) => {
    if (tell({ do: 'close', through, by: slip(0.1) ? 'clerk' : 'manager' }).ok) closedThrough = through;
  };

  /** Starts a count on the screen of some of these goods. */
  const countSome = (warehouse: string, goods: Again[]) => {
    const count = newId('C');
    tell({ do: 'start count', count, warehouse, by: 'clerk' });
    for (const { item, batch } of goods) tell({ do: 'enter', count, item, batch, quantity: found(item, warehouse, batch), by: 'clerk' });
    return count;
  };
  const postOrKeep = (count: string) => {
    if (!tell({ do: 'post count', count, by: 'manager' }).ok) openCounts.push({ count });
  };
  /** Rule 23: goods that nobody found are sold before the count is posted. */
  const tellFoundLater = () => {
    const there = model.balances().filter(({ item, batch, onHand }) =>
      items.some(({ code }) => code === item) && inSteps(item, onHand) > 1 && (expiryOf(item, batch) ?? day) >= day);
    if (there.length === 0) return;
    const { item, warehouse, batch, onHand } = pick(there);
    const count = newId('C');
    tell({ do: 'start count', count, warehouse, by: 'clerk' });
    tell({ do: 'enter', count, item, batch, quantity: '0', by: 'clerk' });
    const quantity = decimal(between(1, inSteps(item, onHand) - 1), itemOf(item).decimals);
    const lines = [{ item, quantity, ...(batch === null ? {} : { batch }) }];
    saveAndPost({ id: newId('M'), type: 'issue', reason: 'sale', date: day, from: warehouse, lines });
    postOrKeep(count);
  };
  /** Rule 22a: what is to be counted again is counted again, not always at once. */
  const tellRecount = () => {
    const marked = model.countings().filter(({ againSince }) => againSince !== null);
    if (marked.length === 0) return;
    const { warehouse } = pick(marked);
    postOrKeep(countSome(warehouse, marked.filter((goods) => goods.warehouse === warehouse)));
  };
  /** Midnight, often in the middle of a count. */
  const tellNextDay = () => {
    if (daysTold() >= 3) return;
    const warehouse = pick(places.warehouses);
    const there = model.balances().filter((balance) => balance.warehouse === warehouse);
    const from = between(0, Math.max(0, there.length - 3));
    const count = on('count') && there.length > 0 && chance(0.7) ? countSome(warehouse, there.slice(from, from + 2)) : undefined;
    day = addDays(day, 1);
    tell({ do: 'next day', day });
    if (count === undefined) return;
    for (const { item, batch } of there.slice(from + 2, from + 3)) {
      if (chance(0.7)) tell({ do: 'enter', count, item, batch, quantity: found(item, warehouse, batch), by: 'clerk' });
    }
    // What was counted yesterday can then no longer be posted.
    if (on('closing') && slip(0.2)) tellClosing(addDays(day, -1));
    if (chance(0.8)) postOrKeep(count);
    else openCounts.push({ count });
  };
  /** Rule 22: a sheet of paper from just before a counting that found no difference is entered after it. */
  const tellOldPaper = () => {
    const quiet = model.countings().flatMap(({ item, warehouse, batch, countedAt }) => {
      const countedAfter = moments.filter((moment) => moment < countedAt).length - 1;
      const touched = model.ledger().some((row) =>
        row.item === item && row.warehouse === warehouse && row.batch === batch && row.postedAt > moments[countedAfter]);
      return countedAfter < 0 || touched ? [] : [{ item, warehouse, batch, countedAfter }];
    });
    if (quiet.length === 0) return;
    const { item, warehouse, batch, countedAfter } = pick(quiet);
    const count = newId('C');
    tell({ do: 'start count', count, warehouse, countedAfter, by: 'clerk' });
    tell({ do: 'enter', count, item, batch, quantity: found(item, warehouse, batch), by: 'clerk' });
    tell({ do: 'post count', count, by: 'manager' });
  };

  /** Rule 129: what left for an order comes back after the same goods were bought at another price, now and then to be reversed. */
  const tellLateReturn = () => {
    const ledger = model.ledger();
    const undone = new Set(ledger.map(({ reverses }) => reverses));
    const orderOf = (document: string) => (model.making.issues().includes(document) ? model.making.issue(document) : model.making.reportOf(document)).order;
    const left = ledger.filter(({ row, reason, reverses, date, document }) => reason === 'used in making' && reverses === null && !undone.has(row) && date < day
      && (model.making.issues().includes(document) || model.making.reports().includes(document)) && model.making.order(orderOf(document)).status === 'released');
    if (left.length === 0) return;
    const { document, item, batch, warehouse, date, quantity } = pick(left);
    const later = (than: Day) => addDays(than, between(0, Math.max(0, (Date.parse(day) - Date.parse(than)) / DAY)));
    const first = [addDays(date, 1), addDays(closedThrough, 1)].sort()[1];
    if (first > day) return;
    const bought = later(first);
    const goods = { item, ...(batch === null ? {} : { batch }) };
    const { decimals } = itemOf(item);
    const some = (most: number) => decimal(between(1, most), decimals);
    const unitCost = decimal(between(1, 99_999), 2);
    saveAndPost({ id: newId('M'), type: 'receipt', reason: 'purchase', date: bought, to: warehouse, lines: [{ ...goods, quantity: some(20 * 10 ** decimals), unitCost }] });
    const id = newId('I');
    const issue = { id, kind: 'return' as const, order: orderOf(document), warehouse, date: later(bought), lines: [{ ...goods, quantity: some(Math.round(-Number(quantity) * 10 ** decimals)) }] };
    if (!tell({ do: 'save material issue', issue, by: 'manager' }).ok || !tell({ do: 'post material issue', issue: id, by: 'manager' }).ok) return;
    if (on('reversal') && chance(0.5)) tell({ do: 'reverse made', document: id, as: newId('R'), date: later(issue.date), by: 'manager' });
  };

  const tellers: [weight: number, teller: () => void, ...needs: Kind[]][] = [
    [12, () => tellMovement('receipt'), 'receipt'],
    [12, () => tellMovement('issue'), 'issue'],
    [6, () => tellMovement('transfer'), 'transfer'],
    [2, () => tellMovement('issue', true), 'fill batches', 'batches', 'issue'],
    [2, () => tellMovement('transfer', true), 'fill batches', 'batches', 'transfer'],
    [2, tellLaterGap, 'refusals', 'dates in the past', 'receipt', 'issue', 'transfer'],
    [4, tellReversal, 'reversal'],
    [10, () => (openCounts.length === 0 || (openCounts.length < 3 && chance(0.2)) ? startCount() : goOnCounting()), 'count'],
    [1, () => tellClosing(), 'closing'],
    [2, tellMasterData, 'master data'],
    [2, tellNextDay, 'next day'],
    [2, tellRecount, 'count'],
    [1, tellFoundLater, 'refusals', 'count', 'issue'],
    [1, tellOldPaper, 'refusals', 'count'],
  ];
  if (trade) {
    const switches = trade === true ? {} : trade;
    const all = places.items.filter((item) => on('batches') || !item.batches);
    tellers.push(...tradeTellers({
      model, tell, between, chance, pick, slip, on, does: (kind) => switches[kind] !== false, newId, today: () => day, someDate, addDays, decimal,
      ...(money && places.office ? { terms: places.office.terms.map(({ code }) => code) } : {}),
      inSteps, partOf, room, fromHolds, items: all, warehouses: places.warehouses, batches: places.batches,
      levels: places.levels.filter(({ item }) => all.some(({ code }) => code === item)),
      customers: places.market!.customers.filter(({ active }) => active !== false),
      suppliers: places.market!.suppliers.filter(({ active }) => active !== false),
      wanting: () => (!workOrderReservations ? [] : model.making.orders().map((id) => model.making.order(id)).filter(({ status }) => status === 'released')
        .flatMap(({ id: order, materials }) => materials.filter(({ stillNeeded, reserved }) => Number(stillNeeded) > Number(reserved))
          .map(({ line, item, warehouse }) => ({ item, warehouse: warehouse!, for: { order, line, isMaterial: true } })))),
    }));
  }
  if (blankets) {
    tellers.push(...blanketTellers({
      model, tell, between, chance, pick, slip, newId, today: () => day, addDays, decimal, partOf, warehouses: places.warehouses,
      items: places.items.filter((item) => on('batches') || !item.batches),
      customers: places.market!.customers.filter(({ active }) => active !== false), suppliers: places.market!.suppliers.filter(({ active }) => active !== false),
    }));
  }
  if (requests) {
    const tools = {
      model, tell, between, chance, pick, slip, newId, today: () => day, addDays, partOf, warehouses: places.warehouses,
      items: places.items.filter((item) => on('batches') || !item.batches), levels: places.levels,
      suppliers: places.market!.suppliers.filter(({ active }) => active !== false),
      ...(warehouseForLines ? { inactiveWarehouse: places.inactiveWarehouse } : {}),
    };
    tellers.push(...requestTellers(tools));
    if (halfPieces) tellers.push(...halfTellers({ ...tools, customer: places.market!.customers.find(({ active }) => active !== false)!.code, makes: makeMissing }));
  }
  if (making) {
    const switches = making === true ? {} : making;
    tellers.push(...makingTellers({
      model, tell, between, chance, pick, slip, on, does: (kind) => switches[kind] !== false, isAskedFor: (kind) => switches[kind] === true, reserves: workOrderReservations, newId,
      ...(makeMissing ? { makes: { levels: places.levels, orders: trade !== false, requests } } : {}),
      today: () => day, someDate, addDays, decimal, inSteps, room,
      items: places.items.filter((item) => on('batches') || !item.batches), warehouses: places.warehouses,
    }));
    if (costs && switches['material returns'] !== false) tellers.push([8, tellLateReturn, 'dates in the past', 'receipt']);
  }
  if (conversions) {
    tellers.push(...convertingTellers({
      model, tell, between, chance, pick, slip, on, hasCosts: costs !== false, newId, today: () => day, someDate, addDays, decimal, inSteps, room, partOf, takenLines, saveAndPost,
      reverseMovement: (movement, date) => {
        const as = newId('M');
        if (!tell({ do: 'reverse', movement, as, date, by: 'manager' }).ok) return;
        posted.splice(posted.indexOf(movement), 1);
        reversed.push(movement, as);
      },
      items, batches: places.batches, warehouses: places.warehouses,
    }));
  }
  if (money) {
    const switches = money === true ? {} : money;
    // With costs a closing waits for the costing job, and `costTellers` tells both.
    tellers.push(...moneyTellers({
      model, tell, between, chance, pick, slip, on, does: (kind) => switches[kind] !== false && (kind !== 'closed accounts' || !costs), isAskedFor: (kind) => switches[kind] === true, newId, today: () => day, addDays, decimal,
      comesOut: (item, unit, quantity) => {
        const { unit: base, decimals, units } = places.items.find(({ code }) => code === item)!;
        return decimals > 0 || Number.isInteger(quantity * (unit === base ? 1 : Number(units?.[unit])));
      },
      stockClosedThrough: () => closedThrough,
    }));
  }
  if (costs) {
    const switches = costs === true ? {} : costs;
    tellers.push(...costTellers({
      model, tell, between, chance, pick, slip, on, does: (kind) => switches[kind] !== false, newId, today: () => day, addDays, decimal,
      stockClosedThrough: () => closedThrough,
    }));
  }
  if (corrections) {
    tellers.push(...correctingTellers({
      model, tell, between, chance, pick, slip, on, newId, today: () => day, addDays, unitsOf: (item) => itemOf(item).units ?? {}, wasPosted: (movement) => void posted.push(movement),
      wasCorrected: (movement) => {
        if (posted.includes(movement)) posted.splice(posted.indexOf(movement), 1);
        reversed.push(movement);
      },
    }));
  }
  if (quality) {
    tellers.push(...qualityTellers({
      model, tell, between, chance, pick, slip, on, does: (kind) => isOn(quality, kind), requests, newId, today: () => day, decimal, inSteps,
      items: places.items.filter((item) => on('batches') || !item.batches), batches: on('batches') ? places.batches : [],
      suppliers: places.market?.suppliers.filter(({ active }) => active !== false).map(({ code }) => code) ?? [], wasPosted: (movement) => void posted.push(movement),
    }));
  }
  const bag = tellers.filter(([, , ...needs]) => needs.every(on)).flatMap(([weight, teller]) => Array<() => void>(weight).fill(teller));
  if (bag.length === 0) throw new Error('Every kind of document is switched off');
  // Some kinds have nothing to do until others have run, so the tries are limited and not only the steps.
  for (let tries = 0; steps.length < length && tries < length * 20; tries++) pick(bag)();
  return steps;
}

/**
 * A short story of rings and little else: a few pieces of four items for a few cents, converted into each other to and fro within three days,
 * with sales, receipts and conversions that are undone, and issues dated back. It is for `world(today, true, false, true)` with costs, and `length`
 * is the number of tries.
 */
export function ringStory({ seed, today, length = 30 }: { seed: number; today: Day; length?: number }): (Step | ConvertingStep | CostStep)[] {
  nameOnFailure({ seed }, 'ringStory');
  const { between, chance, pick } = dice(seed);
  const items = ['BOLT', 'LAMP', 'PNT1', 'WIRE'].slice(0, between(2, 4));
  /** In some stories nearly everything goes on, so that items end the day with nothing and a cent has nowhere to stay. */
  const [goesRound, few] = pick([[0.6, false], [0.95, true]] as const);
  const steps: (Step | ConvertingStep | CostStep)[] = [];
  const moments: number[] = [];
  const places = world(today, true, false, true);
  const model = createModel({ now: () => Date.parse(today) + (steps.length + 1) * 1000, costs: true });
  settle(model, places);
  let documents = 0;
  const newId = (letter: string) => `${letter}${String(++documents).padStart(4, '0')}`;
  /** Only what is accepted is told. */
  const tell = (step: Step | ConvertingStep | CostStep) => {
    const { ok } = play(model, step, moments, places);
    if (!ok) return false;
    moments.push(Date.parse(today) + (steps.length + 1) * 1000);
    steps.push(step);
    return true;
  };
  const date = () => addDays(today, -pick([0, 1, 1, 1, 2]));
  /** What can still leave on a day. */
  const there = (item: string, on: Day) => {
    const rows = model.ledger().filter((row) => row.item === item);
    const endOf = (day: Day) => rows.reduce((sum, row) => (row.date <= day ? sum + Number(row.quantity) : sum), 0);
    return Math.min(...[on, ...rows.map((row) => row.date).filter((day) => day > on)].map(endOf));
  };
  const part = (most: number) => String(chance(goesRound) ? most : between(1, most));
  const move = (movement: Pick<Movement, 'type' | 'reason' | 'from' | 'to' | 'lines'>, on: Day) => {
    const id = newId('M');
    if (!tell({ do: 'save', movement: { id, date: on, ...movement }, by: 'manager' }) || !tell({ do: 'post', movement: id, by: 'manager' })) return;
    if (chance(0.3)) tell({ do: 'reverse', movement: id, as: newId('M'), date: chance(0.7) ? on : today, by: 'manager' });
  };
  const receive = () => move({ type: 'receipt', reason: pick(['purchase', 'purchase', 'found']), to: 'WH1', lines: [{ item: pick(items), quantity: String(between(1, 9)), ...(chance(0.85) ? { unitCost: decimalOf(between(0, 40), 2) } : {}) }] }, date());
  const issue = () => {
    const [on, item] = [date(), pick(items)];
    const most = there(item, on);
    if (most > 0) move({ type: 'issue', reason: 'own use', from: 'WH1', lines: [{ item, quantity: part(most) }] }, on);
  };
  const convert = () => {
    const on = chance(0.8) ? addDays(today, -1) : date();
    const out = items.filter((item) => there(item, on) > 0 && chance(0.6)).slice(0, 2);
    const comeIn = items.filter((item) => !out.includes(item) && chance(0.7));
    if (out.length === 0 || comeIn.length === 0) return;
    const conversion = newId('V');
    const lines: ConversionLine[] = [
      ...out.map((item): ConversionLine => ({ side: 'out', item, quantity: part(there(item, on)) })),
      ...comeIn.map((item, at): ConversionLine => ({ side: 'in', item, quantity: String(between(1, 9)), share: at === 0 ? between(1, 3) : between(0, 3) })),
    ];
    if (!tell({ do: 'save conversion', conversion: { id: conversion, date: on, warehouse: 'WH1', shareBy: 'typed shares', lines }, by: 'manager' })) return;
    if (tell({ do: 'post conversion', conversion, by: 'manager' }) && chance(0.2)) {
      tell({ do: 'reverse conversion', conversion, as: newId('V'), date: chance(0.6) ? on : today, by: 'manager' });
    }
  };
  receive();
  for (let tries = 0; tries < length; tries++) pick([...(few && !chance(0.3) ? [] : [receive, issue]), convert, convert, convert, convert])();
  tell({ do: 'value' });
  return steps;
}
const decimalOf = (whole: number, decimals: number) => (whole / 10 ** decimals).toFixed(decimals);
