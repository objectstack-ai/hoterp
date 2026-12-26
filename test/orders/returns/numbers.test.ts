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
/** Only a posting or a button writes these: the inspections and the hold of the desk tops. */
const MADE_BY_A_BUTTON = {
  erp_inspection: () => room.press('erp_hold', 'erp_held_goods_inspect_again', 'demo-hold-tops', 'qualityManager', {}),
  erp_hold: async () => {
    const waits = 'demo-inspection-tops-2';
    expect(await room.press('erp_inspection', 'erp_start_inspection', waits, 'inspector')).toMatchObject({ ok: true });
    for (const { id, kind, lowest, highest } of await room.rows('erp_inspection_check', { inspection: waits }))
      expect(await room.call('inspector', 'PATCH', `/data/erp_inspection_check/${id}`, kind === 'measured' ? { value: Number(lowest ?? highest) } : { result: 'ok' })).toMatchObject({ ok: true });
    return room.press('erp_inspection', 'erp_finish_inspection', waits, 'inspector', { rejected: 1, reason: 'work' });
  },
};
// A planning run is no document: the demo company has none, and nobody enters one.
const numbered = config.objects!.filter(({ managedBy }) => managedBy !== 'engine-owned').flatMap(({ name, fields }) =>
  Object.entries(fields).filter(([, { type }]) => type === 'autonumber').map(([field]) => ({ object: name, field })));

it('every kind of document is tried', () => {
  expect(numbered.map(({ object }) => object).sort()).toEqual([...Object.keys(NEW), ...Object.keys(MADE_BY_A_BUTTON)].sort());
});

const numbersOf = async (object: string, field: string) => (await room.rows(object)).map((row) => row[field] as string).sort();
const countOf = (number: string) => Number(number.replace(/\D/g, ''));

it.each(numbered.filter(({ object }) => object in MADE_BY_A_BUTTON))('the first $object that a button makes in the demo company gets the number after the last one', async ({ object, field }) => {
  const there = await numbersOf(object, field);
  expect(there).not.toEqual([]);
  expect(await MADE_BY_A_BUTTON[object as keyof typeof MADE_BY_A_BUTTON]()).toMatchObject({ ok: true });
  const all = await numbersOf(object, field);
  expect(all.map(countOf)).toEqual([...there.map(countOf), countOf(there.at(-1)!) + 1]);
});

it.each(numbered.filter(({ object }) => object in NEW))('the first new $object of the demo company gets the number after the last one', async ({ object, field }) => {
  const [by, values] = NEW[object as keyof typeof NEW];
  const there = await numbersOf(object, field);
  if (NONE_YET.includes(object)) expect(there).toEqual([]);
  const answer = await room.call(by, 'POST', '/batch', { operations: [{ object, action: 'create', data: values() }], atomic: true });
  expect(answer).toMatchObject({ ok: true });
  const [added, ...others] = (await numbersOf(object, field)).filter((number) => !there.includes(number));
  expect(others).toEqual([]);
  expect(countOf(added)).toBe((NONE_YET.includes(object) ? 0 : countOf(there.at(-1)!)) + 1);
});
