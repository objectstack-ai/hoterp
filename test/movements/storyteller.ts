import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostMovement } from '../../src/actions/post-movement.action';
import { day } from '../fixtures/stock-company';
import { createModel, type Again, type Model } from '../oracle/model';
import { play, settle, story, world, type Kind, type Step, type World } from '../oracle/story';
import type { RequestStep } from '../oracle/request-story';
import type { MoneyExtra, MoneyKind, MoneyStep } from '../oracle/money-story';
import type { BlanketStep } from '../oracle/blanket-story';
import type { TradeKind, TradeStep } from '../oracle/trade-story';
import type { QualityKind, QualityStep } from '../oracle/quality-story';
import type { CorrectingStep } from '../oracle/correcting-story';
import type { CostKind, CostStep } from '../oracle/cost-story';
import type { Answer } from '../kit/app';
import { reserveAhead } from '../orders/reserving/settings';
import { blockingBetween, blockOrUnblock } from '../quality/blocking';
import { openStockroom } from './stockroom';
import { ALL_ON_SHELVES } from '../shelves/all-on-shelves';

/** How many stories, and from which seed: `STORIES=40 FROM_SEED=100 pnpm vitest run test/movements/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);

/** About how many steps a story has. */
export const LENGTH = 120;

/** Where a story is told: the company in the app, and what the documents of the story are there. */
export interface Stage {
  room: Awaited<ReturnType<typeof openStockroom>>;
  /** By the name the story gives a document. Not `whole`: the app did not take every line of it, so it is not posted. */
  documents: Map<string, { id: string; whole: boolean }>;
  /** When each step so far was done, on the app's clock. */
  moments: readonly number[];
  /** The code of a unit of the story. */
  unitOf: (name: string) => string;
}
/** Of the steps that cost goods, a story of bills has the one that corrects a rate. */
type AnyStep = Step | TradeStep | BlanketStep | RequestStep | MoneyStep | QualityStep | CostStep | CorrectingStep;
/** Does one step in the app. `again`: the goods it answers are to be counted again. `left`: the items that left what was reversed without a cost, each with the day of the right receipt. `late`: what the customer has overdue. */
type Act<Does extends AnyStep['do']> = (step: Extract<AnyStep, { do: Does }>, stage: Stage) => Promise<{ ok: boolean; again?: string; message?: string; left?: { item: string; date: string }[]; late?: string }>;
export type Acts = { [Does in AnyStep['do']]?: Act<Does> };

/** What a story with orders needs on top: `test/orders/storyteller.ts`. */
export interface Trade {
  switches: Partial<Record<TradeKind, boolean>>;
  /** Purchase requests too. */
  requests?: boolean;
  /** With requests: drafts for a part of a piece before the buttons that ask for goods again. */
  halfPieces?: boolean;
  /** With requests: *Order* with a warehouse for the lines without one, and lines that have none. */
  warehouseForLines?: boolean;
  /** Blanket orders, and orders that are taken from them: `test/orders/blanket/storyteller.ts`. */
  blankets?: boolean;
  /** Bills and payments too: `test/money/storyteller.ts`. */
  money?: Partial<Record<MoneyKind | MoneyExtra, boolean>>;
  /** Before every story, before the stockroom is emptied. */
  empty?: (room: Stage['room']) => Promise<void>;
  /** Before every story, on the empty stockroom. */
  prepare: (room: Stage['room'], places: World, unitOf: Stage['unitOf']) => Promise<void>;
  /** Steps whose card is not built yet. The second calculation has done the step, and the app is brought to where that is. */
  follow?: { [Does in AnyStep['do']]?: (step: Extract<AnyStep, { do: Does }>, stage: Stage, model: Model) => Promise<void> };
  /** Steps that neither the app nor the second calculation does, because no card has built them yet. Such a step keeps its place. */
  skip?: (step: AnyStep, stage: Stage, model: Model) => boolean;
  /** After every step that was accepted. */
  same: (stage: Stage, model: Model) => Promise<void>;
  /** After that, for what a button says and no record keeps. `expected` is the answer of the second calculation. */
  said?: (step: AnyStep, stage: Stage, expected: unknown) => Promise<void>;
}

/** What a story with inspections needs on top: `test/quality/story-acts.ts`. */
export interface Quality {
  switches: Partial<Record<QualityKind, boolean>>;
  /** Before every story, after what its orders need. */
  prepare: (room: Stage['room'], places: World, stage: Stage) => Promise<void>;
  /** After every step that was accepted. */
  same: (stage: Stage, model: Model) => Promise<void>;
}

/** What a story with *Correct* needs on top: `test/correct/story-acts.ts`. */
export interface Corrections {
  /** After every step that was accepted. `expected` is the answer of the second calculation. */
  same: (step: AnyStep, stage: Stage, model: Model, expected: ReturnType<typeof play>) => Promise<void>;
}

/** Looks at the app and at the second calculation between two steps, and leaves both as they were. */
export interface Meanwhile {
  everySteps: number;
  look: (stage: Stage, model: Model, places: World) => Promise<unknown>;
}

/** What a story about what goods cost needs on top: `test/costs/story-acts.ts`. */
export interface Costs {
  switches: Partial<Record<CostKind, boolean>>;
  /** The company with its costing job. */
  open: () => Promise<Stage['room']>;
  /** Before every story, after what its orders need. */
  prepare: (room: Stage['room'], places: World) => Promise<void>;
  /** After every run of the costing job, and after the one with which the story ends. */
  valued: (stage: Stage, model: Model) => Promise<void>;
  /** After every step that closed the accounts or opened them again. */
  closed?: (stage: Stage, model: Model) => void;
  /** For a company that comes from a version with bills and without costs. The second calculation keeps none until the story ends: then this is done in the app, and the job runs for the first time. */
  upgrade?: (stage: Stage) => Promise<void>;
  /** After the story: more steps, which are told in the app and in the second calculation as those of the story are. */
  more?: (tell: (step: AnyStep) => Promise<void>) => Promise<void>;
}

/** An action refuses with one of these codes: those it declares, unless a story also presses a button the platform keeps from the caller. */
export const refusedWith = (answer: Answer, codes: string[]) => {
  if (!answer.ok) expect(codes, answer.message).toContain(answer.code);
  const { count_again, left_since, right_date, late } = answer.data ?? {};
  return { ok: answer.ok, again: count_again as string | undefined, message: answer.message, left: ((left_since as string | undefined)?.split(', ') ?? []).map((item) => ({ item, date: right_date as string })), late: late as string | undefined };
};

/** A movement names the customer it is sold to or brought back by, and otherwise the supplier. */
const isCustomer = (reason?: string) => reason === 'sale' || reason === 'brought back';

export const ACTS: Acts = {
  async save({ movement, by }, { room, documents, unitOf }) {
    const { id, type, reason, date, from, to, note, partner, lines } = movement;
    const old = documents.get(id);
    // A story saves a movement a second time only to give it another date.
    if (old) return room.call(by, 'PATCH', `/data/erp_stock_movement/${old.id}`, { movement_date: date });
    const draft = await room.draft({ type, reason: reason?.replaceAll(' ', '_'), date, from, to, note, lines: [], ...(partner ? { [isCustomer(reason) ? 'customer' : 'supplier']: room.idOf(partner) } : {}) }, by);
    let whole = true;
    for (const { unit, quantity, unitCost, ...line } of lines) {
      const saved = await room.addLine(draft.id, { ...line, quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}), ...(unitCost === undefined ? {} : { unit_cost: Number(unitCost) }) }, by);
      // Whoever does not see costs types none (rule 75).
      if (!saved.ok && unitCost !== undefined && saved.message?.includes('[unit_cost]')) return refusedWith(saved, ['PERMISSION_DENIED']);
      // The model takes any quantity into a draft and refuses it at posting; the app has no field for more than 5 decimals.
      if (!saved.ok) expect(quantity, saved.message).toMatch(/\.\d{6,}$/);
      whole &&= saved.ok;
    }
    documents.set(id, { id: draft.id, whole });
    return { ok: true };
  },
  async post({ movement, by }, { room, documents }) {
    const { id, whole } = documents.get(movement)!;
    return whole ? refusedWith(await room.post(id, by), Object.keys(PostMovement.refusals!)) : { ok: false };
  },
  // The second calculation knows nothing of rule 403 of docs/stages/07/design.md: a correction that waits stops no closing there.
  close: ({ through, by }, { room }) => room.call(by, 'POST', '/data/erp_stock_closing', { closed_through: through, closed_anyway: true }),
  async 'change unit'({ item, unit, holds }, { room, unitOf }) {
    await room.unitHolds(item, unitOf(unit), Number(holds));
    return { ok: true };
  },
  async 'next day'({ day }) {
    vi.setSystemTime(Date.parse(day));
    return { ok: true };
  },
  'switch item': ({ item, active }, { room }) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { active }),
};

/** The names of the documents by their id. A report that a receipt of outside work makes is called after its line there: `G0007/1`. */
export const namesOfDocuments = async (room: Stage['room'], documents: Stage['documents']) => {
  const names = new Map([...documents].map(([name, { id }]) => [id, name]));
  const received = (await room.rows('erp_production_report')).filter(({ receipt_line }) => receipt_line);
  if (!received.length) return names;
  const lines = new Map((await room.rows('erp_purchase_receipt_line')).map((line) => [line.id, line]));
  // The report that takes one back names the line of the first receipt too, and belongs to the receipt that took that one back.
  const back = new Map((await room.rows('erp_purchase_receipt')).filter(({ reverses }) => reverses).map(({ id, reverses }) => [reverses, id]));
  for (const { id, receipt_line, reverses } of received) {
    const { purchase_receipt, line_number } = lines.get(receipt_line)!;
    names.set(id, `${names.get(reverses ? back.get(purchase_receipt) : purchase_receipt)}/${line_number}`);
  }
  return names;
};

/** The app and the second calculation hold the same balances and ledger rows, and in the app the two agree. */
export const expectSameStock = async (room: Stage['room'], model: Model, documents: Stage['documents']) => {
  const placeOf = ({ item, batch, warehouse }: { item: string; batch: string | null; warehouse: string }) => [item, batch, warehouse].filter(Boolean).join(' ');
  const balances = model.balances().map((balance): [string, number] => [placeOf(balance), Number(balance.onHand)]);
  expect(await room.onHand()).toEqual(Object.fromEntries(balances));

  const documentOf = await namesOfDocuments(room, documents);
  const inOrder = (rows: Record<string, any>[]) => rows.map((row) => JSON.stringify(row)).sort();
  const inApp = await room.ledger();
  // A row that reverses another one is compared with what it reverses: document, line and place.
  const nameInApp = (row: Record<string, any>) => [documentOf.get(row.source_record), row.source_line_number, placeOf(row as any)].join(' ');
  const reversedInApp = new Map(inApp.map((row) => [row.id, nameInApp(row)]));
  const inModel = model.ledger();
  const nameInModel = (row: (typeof inModel)[number]) => [row.document, row.line, placeOf(row)].join(' ');
  expect(inOrder(inApp.map((row) => ({
    row: nameInApp(row), quantity: row.quantity, date: String(row.ledger_date).slice(0, 10), reason: row.reason.replaceAll('_', ' '),
    reverses: row.reverses == null ? null : reversedInApp.get(row.reverses),
  })))).toEqual(inOrder(inModel.map((row) => ({
    row: nameInModel(row), quantity: Number(row.quantity), date: row.date, reason: row.reason,
    reverses: row.reverses === null ? null : nameInModel(inModel[row.reverses - 1]),
  }))));
  await room.addsUp();

  const counts = new Map((await room.rows('erp_stock_count')).map(({ id }) => [id, documentOf.get(id)]));
  const moment = (value: unknown) => (value == null ? null : Date.parse(String(value)));
  const countings = (await room.rows('erp_stock_balance')).filter(({ last_stocktake }) => last_stocktake != null).map((row) => ({
    place: placeOf({ item: room.codeOf(row.item)!, batch: room.codeOf(row.batch), warehouse: room.codeOf(row.warehouse)! }),
    countedAt: moment(row.last_counted_at), count: counts.get(row.last_stocktake), againSince: moment(row.count_again_since),
  }));
  expect(inOrder(countings)).toEqual(inOrder(model.countings().map((counting) => ({
    place: placeOf(counting), countedAt: counting.countedAt, count: counting.count, againSince: counting.againSince,
  }))));
};

/** The goods the second calculation wants counted again, as the app names them. Counts have a number there and a name in the story. */
const named = (again: Again[] = []) =>
  again.map(({ item, batch, warehouse }) => item + (batch === null ? '' : ` (${batch})`) + (warehouse ? ` @ ${warehouse}` : '')).sort();

/**
 * On shelves a story goes without counts: a draft count with a counted line asks there for a new count of what is entered late (rule 388 of docs/stages/07/design.md), and the second calculation of
 * stages 1 to 6 has no shelves.
 */
export const NO_COUNTS = { count: false };

/**
 * Tells random stories to the app and to the second calculation (test/oracle/README.md), and compares every answer, balance and ledger
 * row. Without options they are of receipts, issues, transfers, closings and master data. A card that builds more switches its `kinds`
 * on and says in `acts` how the app does their steps. With `blocking` batches are blocked and unblocked in between, and with `ahead` stock is reserved at most so many days ahead. `seeds` tells stories chosen for what happens in them, unless STORIES asks for others.
 */
export const tellStories = (
  title: string,
  { kinds, acts, seeds, length = LENGTH, trade, quality, costs, blocking = false, meanwhile, ahead = null, corrections }:
    { kinds?: Partial<Record<Kind, boolean>>; acts?: Acts; seeds?: number[]; length?: number; trade?: Trade; quality?: Quality; costs?: Costs; blocking?: boolean; meanwhile?: Meanwhile; ahead?: number | null; corrections?: Corrections } = {},
) => describe(title, () => {
  const today = day();
  const billing = trade?.money !== undefined || costs !== undefined;
  const places = world(today, trade !== undefined, false, billing, quality !== undefined);
  const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;
  const does = { ...ACTS, ...acts };
  let room: Stage['room'];

  beforeAll(async () => {
    room = await (costs?.open ?? openStockroom)();
    const [admin, keeper] = [await room.stack.signIn(), (await room.rows('sys_user', { email: 'manager@example.com' }))[0].id];
    for (const name of new Set(places.items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)]))) {
      const answer = await room.stack.apiAs(admin, 'POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' });
      expect(answer.status).toBe(201);
    }
    for (const code of [...places.warehouses, places.inactiveWarehouse]) {
      const active = code !== places.inactiveWarehouse;
      room.know(code, (await room.create('masterData', 'erp_warehouse', { code, name: code, keeper, active })).id);
    }
    for (const { code, parent } of places.groups) {
      room.know(code, (await room.create('masterData', 'erp_item_group', { name: code, parent_group: parent && room.idOf(parent) })).id);
    }
    for (const { code, group, unit, decimals, batches = false, kind = 'stock', units = {} } of places.items) {
      const values = { code, name: code, item_group: room.idOf(group), base_unit: unitOf(unit), decimals, batch_tracked: batches, kind };
      const item = (await room.create('masterData', 'erp_item', values)).id;
      room.know(code, item);
      for (const [name, holds] of Object.entries(units)) {
        await room.create('masterData', 'erp_item_unit', { item, unit: unitOf(name), base_units_per_unit: Number(holds) });
      }
    }
  });
  afterAll(() => room?.close());
  afterEach(() => vi.useRealTimers());

  beforeEach(async () => {
    await trade?.empty?.(room);
    await room.empty();
    // The app's clock stands still during a step and goes on by a second after it, from noon on, until the story says it is the next day.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(today) + 12 * 3_600_000 });
    // What the story before this one may have changed.
    await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('LAMP')}`, { active: true });
    for (const { code, units = {} } of places.items) for (const [name, holds] of Object.entries(units)) await room.unitHolds(code, unitOf(name), Number(holds));
    for (const { item, number, expires } of places.batches) await room.batch(item, number, expires);
    await trade?.prepare(room, places, unitOf);
    await costs?.prepare(room, places);
    await quality?.prepare(room, places, { room, documents: new Map(), moments: [], unitOf });
  });

  it.each(process.env.STORIES ? SEEDS : (seeds ?? SEEDS))('seed %i', async (seed) => {
    const moments: number[] = [];
    const model = createModel({ now: () => moments.at(-1) ?? Date.now(), costs: costs !== undefined && !costs.upgrade, billing });
    settle(model, places);
    await reserveAhead(room, ahead);
    model.planning.saveSettings({ reserveAhead: ahead });
    const documents: Stage['documents'] = new Map();

    const told = story({ seed, today, length, kinds: { count: false, reversal: false, 'fill batches': false, ...kinds, ...(ALL_ON_SHELVES ? NO_COUNTS : {}) }, trade: trade?.switches ?? false, requests: trade?.requests ?? false, halfPieces: trade?.halfPieces ?? false, warehouseForLines: trade?.warehouseForLines ?? false, blankets: trade?.blankets ?? false, money: trade?.money ?? false, quality: quality?.switches ?? false, costs: costs?.switches ?? false, corrections: corrections !== undefined }) as AnyStep[];
    const stage: Stage = { room, documents, moments, unitOf };
    let posted = 0;
    const between = blocking ? blockingBetween({ seed, steps: told, places, today }) : undefined;
    for (const [i, step] of told.entries()) {
      const first = between?.before.get(i);
      if (first) await blockOrUnblock(first, room, model, moments, places);
      if (between?.left.has(i)) {
        moments.push(Date.now());
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      const act = does[step.do] as Act<any> | undefined;
      // A story closes a warehouse only while it holds stock, which is refused and changes nothing. That refusal is issues/11. The step
      // keeps its place, because a later step may name an earlier one by its index.
      if ((!act && step.do === 'close warehouse') || trade?.skip?.(step, stage, model)) {
        moments.push(Date.now());
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      const follow = trade?.follow?.[step.do] as ((step: AnyStep, stage: Stage, model: Model) => Promise<void>) | undefined;
      if (!act && follow) {
        moments.push(Date.now());
        if (play(model, step, moments, places).ok) await follow(step, stage, model);
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      if (!act) throw new Error(`No such step here: ${step.do}`);
      const { ok, again, message, left } = await act(step, stage);
      moments.push(Date.now());
      const expected = play(model, step, moments, places);
      expect(ok, `step ${i}, ${JSON.stringify(step)}: ${message ?? ''} The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
      const inApp = again?.split(', ').map((goods) => goods.replace(/ \(SC-\d+\)$/, '')).sort() ?? [];
      expect(inApp, `step ${i}, ${JSON.stringify(step)}`).toEqual(expected.ok ? named(expected.again) : []);
      // Rule 77: the day of the right receipt.
      if (ok && (step.do === 'reverse' || step.do === 'reverse document'))
        expect(left, `step ${i}, ${JSON.stringify(step)}`).toEqual(model.costs.leftWithout(step.do === 'reverse' ? step.movement : step.document).sort((a, b) => (a.item < b.item ? -1 : 1)));
      for (const { same } of ok ? [trade, quality].filter((one) => one !== undefined) : []) {
        await same(stage, model).catch((error) => { throw new Error(`After step ${i}, ${JSON.stringify(step)}`, { cause: error }); });
      }
      if (ok) await trade?.said?.(step, stage, expected).catch((error) => { throw new Error(`After step ${i}, ${JSON.stringify(step)}`, { cause: error }); });
      if (ok) await corrections?.same(step, stage, model, expected).catch((error) => { throw new Error(`After step ${i}, ${JSON.stringify(step)}`, { cause: error }); });
      if (ok && step.do === 'close accounts') costs!.closed?.(stage, model);
      if (step.do === 'value' && !costs!.upgrade) await costs!.valued(stage, model).catch((error) => { throw new Error(`After step ${i}, ${JSON.stringify(step)}`, { cause: error }); });
      vi.setSystemTime(Date.now() + 1000);
      if (ok && ['post', 'post count', 'reverse', 'post document', 'reverse document'].includes(step.do)) posted++;
      if (meanwhile && i % meanwhile.everySteps === meanwhile.everySteps - 1) await meanwhile.look(stage, model, places);
    }
    // Orders take many of the steps.
    expect(posted).toBeGreaterThan(trade ? 10 : 20);

    await expectSameStock(room, model, documents);
    if (costs) {
      if (costs.upgrade) {
        await costs.upgrade(stage);
        model.costs.install();
      }
      await does.value!({ do: 'value' }, stage);
      play(model, { do: 'value' }, moments, places);
      await costs.valued(stage, model);
      await costs.more?.(async (step) => {
        vi.setSystemTime(Date.now() + 600_000);
        const { ok, message } = await (does[step.do] as Act<any>)(step, stage);
        moments.push(Date.now());
        const expected = play(model, step, moments, places);
        expect(ok, `after the story, ${JSON.stringify(step)}: ${message ?? ''} The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
        await trade?.same(stage, model);
      });
    }
    // Three minutes on a free machine and five on a busy one. Only a story that hangs shall fail by the clock: how fast HotERP is, test/postgres says.
  }, 600_000);
});
