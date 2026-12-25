import { afterAll, beforeAll, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { day } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';

// A number that a seed writes is not seen by the counter of that field once it has given a number itself. The next document then gets one that is
// there already. Saved by itself it takes another, but not in a transaction, and in one the form saves a document with its lines, and every button works.
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
  for (const object of ['erp_warehouse', 'erp_customer', 'erp_supplier', 'erp_equipment', 'erp_item']) for (const row of await room.rows(object)) room.know(row.code, row.id);
  // Bills are converted into it, and it is chosen before the first one.
  const chosen = await room.stack.raw('/api/settings/localization', {
    method: 'PUT', headers: { authorization: `Bearer ${await room.stack.signIn()}`, 'content-type': 'application/json' }, body: JSON.stringify({ currency: 'USD' }),
  });
  expect(chosen.ok, await chosen.text()).toBe(true);
  BANK = (await room.stack.seed('erp_money_account', [{ name: 'Bank', kind: 'bank', currency: 'USD' }]))[0].id as string;
});
afterAll(() => room?.close());

/** A released work order of the demo company. */
const LIBRARY = 'demo-work-order-library';
/** The demo company has no money accounts until card 9 of stage 3. */
let BANK: string;
/** What the demo company has none of until card 9 of stage 3. ⛔ That card empties this list. */
const NONE_YET = ['erp_sales_bill', 'erp_purchase_bill', 'erp_customer_payment', 'erp_supplier_payment', 'erp_cost_entry']; // the last one is card 12's
/** What each kind of document asks for, and who writes it. */
const NEW = {
  erp_stock_movement: ['clerk', () => ({ movement_type: 'receipt', reason: 'purchase', movement_date: day(0), to_warehouse: room.idOf('WORKSHOP') })],
  erp_stock_count: ['clerk', () => ({ warehouse: room.idOf('WORKSHOP') })],
  erp_sales_order: ['sales', () => ({ customer: room.idOf('C-2001'), currency: 'USD' })],
  erp_purchase_order: ['purchasing', () => ({ supplier: room.idOf('S-1004'), currency: 'USD' })],
  erp_purchase_request: ['employee', () => ({})],
  erp_purchase_receipt: ['clerk', () => ({ supplier: room.idOf('S-1004'), receipt_date: day(0), warehouse: room.idOf('WORKSHOP') })],
  erp_work_order: ['production', () => ({ product: room.idOf('CHR-OAK'), quantity: 1, product_warehouse: room.idOf('WORKSHOP') })],
  erp_material_issue: ['production', () => ({ kind: 'issue', work_order: LIBRARY, warehouse: room.idOf('WORKSHOP') })],
  erp_production_report: ['production', () => ({ work_order: LIBRARY, operation: `${LIBRARY}-op-20` })],
  erp_delivery: ['clerk', () => ({ customer: room.idOf('C-2001'), delivery_date: day(0), warehouse: room.idOf('WORKSHOP') })],
  erp_sales_bill: ['accounts', () => ({ customer: room.idOf('C-2001'), currency: 'USD' })],
  erp_purchase_bill: ['accounts', () => ({ supplier: room.idOf('S-1004'), currency: 'USD', supplier_bill_number: 'INV-1' })],
  erp_customer_payment: ['accounts', () => ({ customer: room.idOf('C-2001'), money_account: BANK, currency: 'USD', amount: 1 })],
  erp_supplier_payment: ['accounts', () => ({ supplier: room.idOf('S-1004'), money_account: BANK, currency: 'USD', amount: 1 })],
  erp_cost_entry: ['accounts', () => ({ kind: 'added_cost', entry_date: day(0), amount: 1 })],
  erp_maintenance_job: ['technician', () => ({ equipment: room.idOf('DRILL-1'), subject: 'The table slips' })],
} as const;
/** Only a posting or a button writes these. ⛔ Card 7 of quality gives the demo company some: then the button that makes one is tried here. */
const NOT_IN_THE_DEMO_YET = ['erp_hold', 'erp_inspection', 'erp_accounting_export']; // the last one until card 15 of stage 3
// A planning run is no document: the demo company has none, and nobody enters one.
const numbered = config.objects!.filter(({ managedBy }) => managedBy !== 'engine-owned').flatMap(({ name, fields }) =>
  Object.entries(fields).filter(([, { type }]) => type === 'autonumber').map(([field]) => ({ object: name, field })));

it('every kind of document is tried', () => {
  expect(numbered.map(({ object }) => object).sort()).toEqual([...Object.keys(NEW), ...NOT_IN_THE_DEMO_YET].sort());
});

it.each(NOT_IN_THE_DEMO_YET)('the demo company has no %s, whose number the next one could get again', async (object) => {
  expect(await room.rows(object)).toEqual([]);
});

it.each(numbered.filter(({ object }) => object in NEW))('the first new $object of the demo company gets the number after the last one', async ({ object, field }) => {
  const [by, values] = NEW[object as keyof typeof NEW];
  const there = (await room.rows(object)).map((row) => row[field] as string).sort();
  if (NONE_YET.includes(object)) expect(there).toEqual([]);
  const answer = await room.call(by, 'POST', '/batch', { operations: [{ object, action: 'create', data: values() }], atomic: true });
  expect(answer).toMatchObject({ ok: true });
  const [added, ...others] = (await room.rows(object)).map((row) => row[field] as string).filter((number) => !there.includes(number));
  expect(others).toEqual([]);
  expect(Number(added.replace(/\D/g, ''))).toBe((NONE_YET.includes(object) ? 0 : Number(there.at(-1)!.replace(/\D/g, ''))) + 1);
});
