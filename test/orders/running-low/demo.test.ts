import { afterAll, beforeAll, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { openOrderroom } from '../orderroom';

/** What a visitor of the demo company finds under *Running Low*, and what *Order* and *Make* make of it. */
let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  room = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
  await room.stack.kernel.getService<any>('job').trigger('erp_check_reorder_levels');
});
afterAll(() => room?.close());

it('what is on order is not low, and Order buys the rest from the preferred supplier', async () => {
  const code = new Map([...(await room.rows('erp_item')), ...(await room.rows('erp_supplier'))].map((row) => [row.id, row.code]));
  const levels = await room.rows('erp_reorder_level');
  const levelOf = (item: string) => levels.find((level) => code.get(level.item) === item)!;
  // 8 panels are there and 20 are to come.
  expect(levelOf('BRD-MDF-18')).toMatchObject({ is_low: false, usable_quantity: 8, projected_quantity: 28, minimum: 20 });

  const chairs = levelOf('CHR-UPH');
  const answer = await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', levels.map(({ id }) => id), 'purchasing');
  expect(answer).toMatchObject({ ok: true, data: { made: ['Northwood Panel Mill', 'Greenfold Packaging'].map((supplier) => ({ supplier, lines: '1' })), no_supplier: 'CHR-UPH @ WORKSHOP' } });
  // 26 can be used and the work orders need them all. The target is 60.
  const [line] = await room.rows('erp_purchase_order_line', { item: levelOf('PCK-DESK').item, quantity: 60 });
  expect(line).toBeDefined();
  // The legs are planned by need: the plan orders them, and this list leaves them alone.
  expect(levelOf('LEG-710')).toMatchObject({ is_low: false, usable_quantity: 16, minimum: 24 });
  expect(await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', [chairs.id], 'purchasing')).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER' });
});

it('Make has the chairs made that are missing beside the ten on the bench', async () => {
  const chairs = (await room.rows('erp_reorder_level', { item: (await room.rows('erp_item', { code: 'CHR-UPH' }))[0].id }))[0];
  expect(chairs).toMatchObject({ is_low: true, projected_quantity: 10, suggested_quantity: 10 });
  expect(await room.pressTicked('erp_reorder_level', 'erp_make_low_stock', [chairs.id], 'production')).toMatchObject({ ok: true, data: { made: [{ item: 'CHR-UPH', quantity: 10 }] } });
  expect(await room.pressTicked('erp_reorder_level', 'erp_make_low_stock', [chairs.id], 'production')).toMatchObject({ ok: false, code: 'NOTHING_TO_MAKE' });
});
