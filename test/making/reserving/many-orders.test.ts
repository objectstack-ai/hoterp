import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { copyRecord } from '../../fixtures/copies';
import { openReservingForWork, type ReservingForWork } from './acts';

/** More of each than the thousand records of another object at which a condition on them ends for a job (issue 308). */
const EACH = 1_100;
const WAIT = 15;
const HAVE = EACH - WAIT;
const BATCHES = 1_200;
const BLOCKED = 100;

let shop: ReservingForWork;
beforeAll(async () => {
  vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true'); // without it no job runs; the deployment files set it
  shop = await openReservingForWork();
  await shop.begin();
  // With a time zone set the platform reads for a job in another way than for a button.
  const answer = await shop.stack.raw('/api/settings/localization', {
    method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${await shop.stack.signIn()}` }, body: JSON.stringify({ timezone: 'America/New_York' }),
  });
  expect(answer.status, await answer.text()).toBe(200);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await shop?.close();
});

/**
 * 1,100 confirmed sales orders and 1,100 released work orders want one LEG each. All but 15 of either have theirs. Those 30 are for 15 days, a sales order and a work
 * order for each, and come last by id too. Beside them 1,200 batches of GLUE with one litre in each, of which 100 are blocked, and a work order that wants more.
 */
it('rule 125: with 1,100 sales orders and 1,100 work orders, those that wait are served in one queue, and nothing of a blocked batch', async () => {
  const { kernel } = shop.stack;
  const driver = kernel.getService<any>('objectql').getDriverForObject('erp_work_order');
  const query = (text: string): Promise<Record<string, unknown>[]> => driver.execute(text);
  const copy = (...what: [object: string, of: string, name: string, times: number, values: Record<string, string>]) => copyRecord(query, ...what);
  const [last, dated] = [`(case when i < ${HAVE} then 'many-l' else 'many-z' end) || i`, (i: number) => i - HAVE];
  await shop.receive('MAIN', [{ item: 'LEG', quantity: 2 * HAVE }]);

  const { id: sale, lines: [line] } = await shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 1 }] });
  await copy('erp_sales_order', sale, 'many-o', EACH - 1, { order_number: `'MANY-' || (10000 + i)` });
  await copy('erp_sales_order_line', line, 'many-l', EACH - 1, { id: last, sales_order: `'many-o' || i`, reserved_quantity: `case when i < ${HAVE} then 1 else 0 end` });
  const { id: work } = await shop.draft('DESK', 1, { bill: null, lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'when_reported' }] });
  await shop.release(work);
  const [material] = await shop.materials(work);
  expect(Number(material.reserved_quantity)).toBe(1);
  await copy('erp_work_order', work, 'many-o', EACH - 1, { order_number: `'MANY-' || (10000 + i)` });
  await copy('erp_work_order_material', material.id, 'many-l', EACH - 1, { id: last, work_order: `'many-o' || i`, reserved_quantity: `case when i < ${HAVE} then 1 else 0 end` });
  for (let i = HAVE; i < EACH; i++) {
    // Whoever comes later by number is due earlier. On one day the sales order was confirmed when the work order was released, and goes before it.
    const on = day(WAIT - dated(i));
    await query(`update erp_sales_order_line set promised_on = '${on}' where id = 'many-z${i}'`);
    await query(`update erp_work_order set start_on = '${on}' where id = 'many-o${i}'`);
    await query(`update erp_work_order set first_released_at = (select first_confirmed_at from erp_sales_order where id = 'many-o${i}') where id = 'many-o${i}'`);
  }
  const served = async () => {
    const [sales, materials] = await Promise.all(['erp_sales_order_line', 'erp_work_order_material'].map(async (object) =>
      new Set((await shop.rows(object, { item: shop.idOf('LEG') })).filter((one) => Number(one.reserved_quantity) === 1).map((one) => one.id as string))));
    expect([sales, materials].map((some) => [...some].filter((id) => !id.startsWith('many-z')).length)).toEqual([HAVE, HAVE]);
    const numbers = Array.from({ length: WAIT }, (_, n) => EACH - 1 - n);
    return numbers.flatMap((i) => [sales, materials].map((some) => some.has(`many-z${i}`)));
  };

  await shop.batch('GLUE', 'GOOD', day(30));
  await shop.receive('MAIN', [{ item: 'GLUE', batch: 'GOOD', quantity: 1 }]);
  const [{ id: balance }] = await shop.rows('erp_stock_balance', { item: shop.idOf('GLUE') });
  await copy('erp_batch', shop.idOf('GOOD'), 'many-b', BATCHES - 1, { batch_number: `'MANY-' || i` });
  await copy('erp_stock_balance', balance, 'many-s', BATCHES - 1, { batch: `'many-b' || i`, batch_key: `'many-b' || i` });
  await query(`update erp_batch set blocked_since = '${new Date().toISOString()}', blocked_because = 'It does not dry' where id in (${Array.from({ length: BLOCKED }, (_, i) => `'many-b${7 * i + 1}'`).join(', ')})`);
  const { id: glueing } = await shop.draft('DESK', 1, { bill: null, lines: [{ item: 'GLUE', base_quantity: 5_000, how_taken: 'by_hand' }] });
  await shop.release(glueing);
  expect(await shop.at(glueing, 'GLUE')).toBe(BATCHES - BLOCKED);
  await query(`update erp_work_order_material set reserved_quantity = 0 where work_order = '${glueing}'`);

  const run = async () => {
    await kernel.getService<any>('job').trigger('erp_share_out_free_stock');
    expect((await shop.rows('sys_job_run')).filter(({ status }) => status !== 'success')).toEqual([]);
  };
  const firstOnes = (count: number) => Array.from({ length: 2 * WAIT }, (_, n) => n < count);
  expect(await served()).toEqual(firstOnes(0));
  await shop.receive('MAIN', [{ item: 'LEG', quantity: 11 }]);
  await run();
  expect(await served()).toEqual(firstOnes(11));
  expect(await shop.at(glueing, 'GLUE')).toBe(BATCHES - BLOCKED);
  await shop.receive('MAIN', [{ item: 'LEG', quantity: 2 * WAIT }]);
  await run();
  expect(await served()).toEqual(firstOnes(2 * WAIT));
  expect(await shop.free('LEG')).toBe(11);
}, 120_000);
