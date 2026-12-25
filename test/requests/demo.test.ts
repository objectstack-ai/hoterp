import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { openGoods } from '../orders/goods/acts';
import { requesting } from './acts';

// The development server creates the people itself, and its seeds find them by name only. The tests below seed them, and would find an e-mail address too.
it('demo data names people by their names', () => {
  const people = new Set(config.demoStaff!.map(({ name }) => name));
  const named = config.objects!.flatMap(({ name: object, fields }) => {
    const users = Object.entries(fields).filter(([field, { type, reference }]) => field === 'owner_id' || type === 'user' || reference === 'sys_user').map(([field]) => field);
    const records = config.data!.filter((seed) => seed.object === object).flatMap((seed) => seed.records as Record<string, unknown>[]);
    return records.flatMap((record) => [...new Set([...users, 'owner_id'])].filter((field) => record[field] != null).map((field) => `${object}.${field}: ${record[field]}`));
  });
  expect(named.some((line) => line.startsWith('erp_purchase_request.owner_id'))).toBe(true);
  expect(named.filter((line) => !people.has(line.split(': ')[1]))).toEqual([]);
});

/** The requests of Maple Lane Furniture are data. Here it is seen that they are what the buttons write, and that there is something to try. */
describe('The requests of the demo company', () => {
  let room: Awaited<ReturnType<typeof openGoods>> & ReturnType<typeof requesting>;
  beforeAll(async () => {
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    const opened = await openGoods({ ...config, data: [staff, ...config.data!] } as typeof config);
    room = { ...opened, ...requesting(opened) };
  });
  afterAll(() => room?.close());

  it('belong to those who wrote them, one is ordered in part, and all adds up', async () => {
    const people = new Map((await room.rows('sys_user')).map(({ id, name }) => [id, name]));
    const requests = (await room.rows('erp_purchase_request')).sort((a, b) => (a.request_number < b.request_number ? -1 : 1));
    expect(requests.map(({ owner_id, status }) => [people.get(owner_id), status])).toEqual([
      ['Marcus Reyes', 'submitted'], ['Owen Castellano', 'submitted'], ['Priya Nair', 'rejected'], ['Marcus Reyes', 'draft'],
    ]);
    const rejected = requests[2];
    expect(rejected.rejection_title).toBe(`${rejected.request_number} was rejected`);
    expect(await room.stillAsked('maple_lane_rq_workshop_1')).toEqual([100, 50]);
    await room.ordersAddUp();
  });

  it('can be ordered, but for what says no item yet', async () => {
    const lines = (await room.rows('erp_purchase_request_line')).filter(({ purchase_request }) => ['maple_lane_rq_workshop', 'maple_lane_rq_hotel'].includes(purchase_request));
    const { data } = await room.order(lines.map(({ id }) => id));
    expect(data).toMatchObject({ made: [{ lines: '1' }], no_item: expect.stringMatching(/ · 3$/), no_supplier: expect.stringMatching(/SCR-6X60.*CHR-UPH/) });
    await room.ordersAddUp();
  });

  it('are not touched when the orders they name are reopened and confirmed', async () => {
    const order = { id: 'maple_lane_po_fittings' };
    await room.did('purchase', 'reopen', order);
    await room.did('purchase', 'confirm', order);
    expect(await room.stillAsked('maple_lane_rq_workshop_1')).toEqual([100, 50]);
  });
});
