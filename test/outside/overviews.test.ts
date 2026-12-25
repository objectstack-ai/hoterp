import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProductionHome } from '../../src/dashboards/production.dashboard';
import { PurchasingHome } from '../../src/dashboards/purchasing-home.dashboard';
import { day, type Role } from '../fixtures/stock-company';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

const TILES = [...PurchasingHome.widgets, ...ProductionHome.widgets].filter(({ id }) => /^(outside|suggestions|plan)/.test(id!));
const OF = { purchasing: PurchasingHome, production: ProductionHome };

/** What the overviews of Purchasing and Production say of the plan and of outside work (docs/stages/05/design.md, *Screens*, *Home*), asked for as the page asks. */
describe('The overviews of who buys and who makes', () => {
  let room: ThereAndBack;
  beforeAll(async () => {
    room = await openThereAndBack();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_suggestion', 'erp_plan', 'erp_planning_run'])
      for (const { id } of await room.rows(object)) await room.stack.kernel.getService<any>('objectql').delete(object, { where: { id }, context: { isSystem: true, skipTriggers: true } });
    await room.empty();
    await room.ready();
  });

  /** The number on a tile, or 403 when it is refused: the page leaves it out then. */
  const tile = async (id: string, by: Role) => {
    const { dataset, values, filter } = TILES.find((widget) => widget.id === id) as any;
    const answer = await room.call(by, 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter: filter } });
    return answer.ok ? Number(answer.data.rows[0]?.[values[0]] ?? 0) : answer.status;
  };
  /** The tiles that are not zero. */
  const shown = async (by: keyof typeof OF) => {
    const ids = OF[by].widgets.map(({ id }) => id!).filter((id) => TILES.some((one) => one.id === id));
    const counted = await Promise.all(ids.map(async (id) => [id, await tile(id, by)] as const));
    return Object.fromEntries(counted.filter(([, count]) => count !== 0));
  };

  it('outside work is late when something of it is on order and was expected before today', async () => {
    const { id: work } = await room.usualOrder();
    const expected = async (on: number, quantity: number) => {
      const { id, lines: [line] } = await room.purchase('Bright Coating', [{ for: [work], quantity }]);
      await room.good(room.call('purchasing', 'PATCH', `/data/erp_purchase_order/${id}`, { order_date: day(-10) }));
      await room.good(room.editLine(line!, { expected_on: day(on) }));
      await room.good(room.confirmOrder(id));
      return line!;
    };
    const late = await expected(-1, 5);
    await expected(0, 5);
    for (const by of ['purchasing', 'production'] as const) expect(await shown(by)).toEqual({ outside_work_late: 1 });
    await room.received(late, 5);
    for (const by of ['purchasing', 'production'] as const) expect(await shown(by)).toEqual({});
  });

  it('suggestions that should be ordered or started by today, and those that will be late', async () => {
    const suggestion = (kind: 'order' | 'make', start: number, late_by: number, status = 'open') => ({
      kind, status, item: room.idOf(kind === 'order' ? 'TUBE' : 'FRAME'), item_code: kind, warehouse: room.idOf('MAIN'), base_unit: 'H87', quantity: 5, start_on: day(start), needed_on: day(start + 3), late_by,
    });
    await room.stack.seed('erp_suggestion', [
      suggestion('order', -1, 0), suggestion('order', 0, 2), suggestion('order', 1, 3), suggestion('order', 0, 4, 'accepted'), suggestion('make', 0, 0), suggestion('make', 5, 0),
    ]);
    expect(await shown('purchasing')).toEqual({ suggestions_to_order_today: 2, suggestions_to_order_late: 2 });
    expect(await shown('production')).toEqual({ suggestions_to_make_today: 1 });
  });

  it('a plan that is older than two days, and runs that failed', async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    await room.stack.seed('erp_plan', [{ key: 'plan', calculated_at: ago(3.5) }]);
    await room.stack.seed('erp_planning_run', [{ status: 'failed', asked_at: ago(0) }, { status: 'done', asked_at: ago(1) }, { status: 'failed', asked_at: ago(4) }]);
    for (const by of ['purchasing', 'production'] as const) expect(await shown(by)).toEqual({ plan_old: 1, planning_failed: 1 });
    const [{ id }] = await room.rows('erp_plan') as [{ id: string }];
    await room.stack.kernel.getService<any>('objectql').update('erp_plan', { id, calculated_at: ago(1) }, { context: { isSystem: true, skipTriggers: true } });
    expect(await shown('purchasing')).toEqual({ planning_failed: 1 });
  });

  it('who may not read the plan gets no tile of it', async () => {
    for (const { id } of TILES.filter((one) => /^(suggestions|plan)/.test(one.id!))) expect(await tile(id!, 'sales'), id).toEqual(expect.any(Number));
    for (const { id } of TILES.filter((one) => /^(suggestions|plan)/.test(one.id!))) expect(await tile(id!, 'clerk'), id).toBe(403);
  });
});
