import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProductionHome } from '../../../src/dashboards/production.dashboard';
import { openShop, type Shop } from './shop';

const done = { ok: true };
type Row = Record<string, any>;

/** *Production Overview* asked for as the page asks, by whoever plans production: docs/stages/06-quality/design.md, *What changes in the earlier stages*. */
describe('What the overview of production says of pieces that are inspected', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await openShop();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.inspectsMade('DESK');
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.inspections.waitsAddUp();
  });

  const asked = async (id: string): Promise<Row[]> => {
    const { dataset, dimensions = [], values, filter } = ProductionHome.widgets.find((widget) => widget.id === id) as Row;
    const { ok, message, data } = await shop.call('production', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions, measures: values, runtimeFilter: filter } });
    assert.ok(ok, message);
    return data.rows;
  };
  /** How many inspections wait and how much is held in the workshop, and the scrap that was decided, by reason. */
  const says = async () => [
    Number((await asked('pieces_to_inspect'))[0]?.inspections ?? 0), Number((await asked('pieces_held'))[0]?.holds ?? 0),
    Object.fromEntries((await asked('scrap_decided')).map(({ reason, quantity }) => [reason, Number(quantity)])),
  ];

  it('counts what waits and what is held, and what was scrapped with the reason of its hold', async () => {
    const { id } = await shop.released('DESK', 20, { bill: null, lines: [] });
    const looks = async () => (await shop.lookedAt(id, 10)).find(({ status }) => status === 'open')!.id as string;
    const rejects = async (rejected: number, reason: string) => {
      const { data, ...answer } = await shop.inspections.finish(await looks(), { rejected, reason });
      expect(answer).toMatchObject(done);
      return data.hold_id as string;
    };
    expect(await says()).toEqual([0, 0, {}]);
    const first = await shop.did(id, 10, 10);
    expect(await says()).toEqual([1, 0, {}]);
    const crooked = await rejects(4, 'work');
    expect(await says()).toEqual([0, 1, {}]);
    expect(await shop.held.decide(crooked, 'scrap', 3)).toMatchObject(done);
    expect(await says()).toEqual([0, 1, { Work: 3 }]);
    expect(await shop.held.decide(crooked, 'scrap', 1)).toMatchObject(done);
    await shop.did(id, 10, 5);
    const stained = await rejects(2, 'material');
    expect(await shop.held.decide(stained, 'scrap', 2)).toMatchObject(done);
    expect(await says()).toEqual([0, 0, { Work: 4, Material: 2 }]);

    // What was taken back is no scrap, and neither is anything of a report that was reversed.
    const [scrapped] = await shop.held.decisionsOn(stained);
    expect(await shop.held.takeBack(scrapped.id)).toMatchObject(done);
    expect(await says()).toEqual([0, 1, { Work: 4 }]);
    await shop.good(shop.reverse(first.id));
    expect(await says()).toEqual([0, 1, {}]);
  });

  it('leaves out goods in stock: they are on the overview of quality', async () => {
    await shop.receive('MAIN', [{ item: 'PANEL', quantity: 10 }]);
    const [{ id, status }] = await shop.inspections.inspections({ item: shop.idOf('PANEL') });
    expect([status, await says()]).toEqual(['open', [0, 0, {}]]);
    await shop.inspections.finished(id, 2);
    expect(await says()).toEqual([0, 0, {}]);
    expect(await shop.held.decide((await shop.inspections.holdOf(id)).id, 'scrap', 2)).toMatchObject(done);
    expect(await says()).toEqual([0, 0, {}]);
  });
});
