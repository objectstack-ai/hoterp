import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProductionHome } from '../../../src/dashboards/production.dashboard';
import { MaterialsUsedAgainstPlanned, MinutesUsedAgainstPlanned } from '../../../src/reports/used-against-planned.report';
import { day, type Role } from '../../fixtures/stock-company';
import { FULL } from '../work-orders/jobs';
import { openPlanning, type Planning } from './planning';

// The overview of production and *used against planned* (docs/stages/04/design.md, *Screens*), asked for as the page asks. That a click lists what was counted: test/browser/production-screens.spec.ts.
type Row = Record<string, any>;
/** What is counted of pieces that wait for inspection or are held: test/quality/workshop/overview.test.ts. */
const OF_PIECES = ['pieces_to_inspect', 'pieces_held', 'scrap_decided'];
/** What is counted of the plan and of outside work: test/outside/overviews.test.ts. */
const OF_THE_PLAN = ['outside_work_late', 'suggestions_to_make_today', 'suggestions_to_make_late', 'plan_old', 'planning_failed'];
const TILES = ['orders_to_start', 'orders_due', 'orders_late', 'orders_reopened', 'orders_ready_to_finish', 'orders_resting', 'orders_owing'] as const;
/** The first and last day of this week, from Monday, as `day` counts: 0 when today is one. */
const SUNDAY = (7 - new Date(`${day()}T12:00:00Z`).getUTCDay()) % 7;
const MONDAY = SUNDAY - 6;

describe('The overview of production', () => {
  let shop: Planning;
  beforeAll(async () => {
    shop = await openPlanning();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.start();
    await shop.holds(FULL);
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });

  const ask = async (datasetName: string, dimensions: string[], measures: string[], runtimeFilter: unknown, by: Role = 'production', others: Row = {}): Promise<Row[]> => {
    const { ok, message, data } = await shop.call(by, 'POST', '/analytics/dataset/query', { datasetName, selection: { dimensions, measures, runtimeFilter, ...others } });
    assert.ok(ok, message);
    return data.rows;
  };
  /** The tiles that do not stand at zero. */
  const counted = async (by?: Role) => {
    const found = await Promise.all(TILES.map(async (id) => {
      const { dataset, values, filter } = ProductionHome.widgets.find((widget) => widget.id === id) as Row;
      return [id, Number((await ask(dataset, [], values, filter, by))[0]?.[values[0]] ?? 0)] as const;
    }));
    return Object.fromEntries(found.filter(([, count]) => count));
  };

  it('has a test for each of its tiles', () => {
    expect(ProductionHome.widgets.map(({ id }) => id).filter((id) => ![...OF_PIECES, ...OF_THE_PLAN].includes(id))).toEqual([...TILES, 'scrap_by_reason']);
  });

  it('counts the orders to start and due from Monday to Sunday, and those that are late', async () => {
    await shop.receive('MAIN', [{ item: 'SCREW', quantity: 1000 }]); // each of these eight reserves 168
    expect(await counted()).toEqual({});
    for (const on of [MONDAY - 1, MONDAY, SUNDAY, SUNDAY + 1]) await shop.released('DESK', 10, { start_on: day(on) });
    expect(await counted()).toEqual({ orders_to_start: 2 });
    await shop.released('DESK', 10, { due_on: day(SUNDAY) });
    await shop.released('DESK', 10, { due_on: day(SUNDAY + 1) });
    expect(await counted()).toEqual({ orders_to_start: 2, orders_due: 1 });
    // Due today is not late. Eight days ago is late, and not of this week.
    await shop.released('DESK', 10, { due_on: day() });
    const late = await shop.released('DESK', 10, { due_on: day(-8) });
    expect(await counted()).toEqual({ orders_to_start: 2, orders_due: 2, orders_late: 1 });
    // Made in full it is no longer late, but it can be finished.
    await shop.did(late.id, 10, 10);
    await shop.did(late.id, 20, 10);
    expect(await counted()).toEqual({ orders_to_start: 2, orders_due: 2, orders_ready_to_finish: 1 });
    await shop.finish(late.id, true);
    expect(await counted()).toEqual({ orders_to_start: 2, orders_due: 2 });
  });

  it('counts no draft that was never released, and a reopened order only as being changed', async () => {
    await shop.draft('DESK', 10, { start_on: day(), due_on: day() });
    expect(await counted()).toEqual({});
    const { id } = await shop.released('DESK', 10, { start_on: day(), due_on: day() });
    expect(await counted()).toEqual({ orders_to_start: 1, orders_due: 1 });
    await shop.reopen(id);
    expect(await counted()).toEqual({ orders_reopened: 1 });
    await shop.release(id);
    expect((await shop.tryCancel(id)).ok).toBe(true);
    expect(await counted()).toEqual({});
  });

  it('counts an order for which nothing was posted for 14 days', async () => {
    const [resting, busy] = [await shop.released('DESK', 10), await shop.released('DESK', 10)];
    await shop.write('erp_work_order', { id: resting.id, last_posted_on: day(-15) });
    await shop.write('erp_work_order', { id: busy.id, last_posted_on: day(-14) });
    expect(await counted()).toEqual({ orders_resting: 1 });
    await shop.did(resting.id, 10, 1);
    expect(await counted()).toEqual({});
  });

  it('counts an order that owes two materials once, until a report takes them', async () => {
    const { id } = await shop.released('DESK', 10, { bill: null, lines: [{ item: 'TOP', base_quantity: 101, how_taken: 'when_reported' }, { item: 'LEG', base_quantity: 101, how_taken: 'when_reported' }] });
    await shop.did(id, 10, 10, 0, { report_anyway: true });
    expect(await counted()).toEqual({ orders_owing: 1, orders_ready_to_finish: 1 });
    await shop.receive('MAIN', [{ item: 'TOP', quantity: 200 }, { item: 'LEG', quantity: 200 }]);
    await shop.did(id, 10, 0, 1);
    expect(await counted()).toEqual({ orders_ready_to_finish: 1 });
  });

  it('shows the scrap of the last 30 days by reason and product, without what was reversed', async () => {
    const scrap = async () => {
      const { dataset, dimensions, values, filter } = ProductionHome.widgets.find(({ id }) => id === 'scrap_by_reason') as Row;
      return (await ask(dataset, dimensions, values, filter)).map(({ scrap_reason, scrapped }) => [scrap_reason, Number(scrapped)]);
    };
    const { id } = await shop.released('DESK', 20);
    expect(await scrap()).toEqual([]);
    await shop.did(id, 10, 5, 1);
    await shop.did(id, 10, 5, 2);
    await shop.did(id, 10, 1, 4, { scrap_reason: 'material' });
    const wrong = await shop.did(id, 10, 1, 3, { scrap_reason: 'machine' });
    expect((await shop.reverse(wrong.id)).ok).toBe(true);
    expect(Object.fromEntries(await scrap())).toEqual({ Work: 3, Material: 4 });
  });

  it('shows what finished orders used against what was planned', async () => {
    const { id, number } = await shop.released('DESK', 10);
    await shop.released('DESK', 10);
    // Two desks are lost at Check, and made again: 12 are assembled, for which 12 tops, 48 legs and 12 × 16.8 = 201.6 screws are taken.
    await shop.did(id, 10, 10, 0, { minutes: 170 });
    await shop.did(id, 20, 8, 2, { minutes: 35 });
    await shop.did(id, 10, 2, 0, { minutes: 30 });
    await shop.did(id, 20, 2, 0, { minutes: 10 });
    await shop.issues.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.7 }]);
    await shop.issues.returned(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.1 }]);
    // The page narrows a report to a period. The platform does that by a date of the rows themselves only, so the materials and operations keep the day as well.
    const report = ({ dataset, rows, values, runtimeFilter, dateRange }: Row, from = -30, to = 0) =>
      ask(dataset, rows, values, runtimeFilter, 'production', { timeDimensions: [{ dimension: dateRange.dimension, dateRange: [day(from), day(to)] }] });
    expect(await report(MaterialsUsedAgainstPlanned)).toEqual([]);
    await shop.finish(id);
    const materials = (await report(MaterialsUsedAgainstPlanned)).map((row) => [row.order_number, row.item_code, ...['required', 'used', 'more'].map((name) => Number(Number(row[name]).toFixed(5)))].join(' ')).sort();
    expect(materials).toEqual([`${number} GLUE 0.5 0.6 0.1`, `${number} LEG 40 48 8`, `${number} SCREW 168 202 34`, `${number} TOP 10 12 2`]);
    const steps = (await shop.operations(id)).map(({ planned_minutes }) => Number(planned_minutes));
    const minutes = (await report(MinutesUsedAgainstPlanned)).map((row) => [row.order_number, row.operation, ...['planned_minutes', 'reported_minutes', 'more'].map((name) => Number(row[name]))].join(' ')).sort();
    expect(minutes).toEqual([`${number} Assemble ${steps[0]} 200 ${200 - steps[0]}`, `${number} Check ${steps[1]} 45 ${45 - steps[1]}`]);
    // Yesterday it was not finished yet, and reopened it is not finished any more.
    for (const one of [MaterialsUsedAgainstPlanned, MinutesUsedAgainstPlanned]) expect(await report(one, -30, -1)).toEqual([]);
    await shop.reopen(id);
    for (const [object, rows] of [['materials', await shop.materials(id)], ['operations', await shop.operations(id)]] as const) expect(rows.map(({ finished_on }) => finished_on ?? null), object).toEqual(rows.map(() => null));
  });
});
