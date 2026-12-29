import { expect } from 'vitest';
import type { Month } from './month';

/** The company of docs/company-test/story.md, *The company*, and who works in it: one person for each permission set that the story names. The head of production holds *Sees Costs* too, for the hourly rates. */
export const PEOPLE = {
  masterData: 'erp_master_data', stockClerk: 'erp_stock_clerk', stockManager: 'erp_stock_manager', sales: 'erp_sales', purchasing: 'erp_purchasing', production: 'erp_production', headOfProduction: 'erp_production', shopFloor: 'erp_shop_floor',
  inspector: 'erp_inspector', qualityManager: 'erp_quality_manager', accounts: 'erp_accounts', accountsManager: 'erp_accounts_manager',
} as const;
export type Person = keyof typeof PEOPLE;

export const [PIECE, METRE, BOX, MILLIMETRE] = ['H87', 'MTR', 'XBX', 'MMT'];
/** The accounts of the cost journal, by the field in Settings. */
export const ACCOUNTS = {
  stock_account: '1400 Stock', received_not_billed_account: '2100 Received, Not Billed', billed_not_here_account: '1450 Billed, Not Here', delivered_not_billed_account: '1460 Delivered, Not Billed', cost_of_goods_account: '5000 Cost of Goods', own_use_account: '6100 Own Use',
  samples_account: '6200 Samples', scrap_account: '5300 Scrap', count_differences_account: '5400 Count Differences', brought_back_account: '5500 Brought Back', opening_stock_account: '3000 Opening Stock',
  production_account: '5600 Production',
} as const;
export const FREIGHT_ACCOUNT = '5700 Freight';
export const BANK_ACCOUNT = '1200 Bank';

/** Everything there is before the first step, entered by the people whose work it is. ⛔ Nothing of it is checked here: that is what the steps do. */
export const loadCompany = async (month: Month) => {
  const { enter, change, of } = month;
  // The currency is chosen once, in the settings of the platform, which only the administrator opens (rule 93).
  expect(await month.day.owner.call('PUT', '/../settings/localization', { currency: 'USD', timezone: 'UTC' })).toMatchObject({ ok: true }); // outside /api/v1
  const settings = (await month.only('masterData', 'erp_settings')).id;
  const userOf = async (person: Person) => (await month.day.people[person].call('GET', '/auth/get-session')).data.user.id as string;

  await enter('10 %', 'accountsManager', 'erp_tax_rate', { name: '10 percent', percentage: 10 });
  await enter('30 days', 'accountsManager', 'erp_payment_terms', { name: '30 days', days: 30 });
  await enter('14 days', 'accountsManager', 'erp_payment_terms', { name: '14 days', days: 14 });
  await enter('Bank', 'accountsManager', 'erp_money_account', { name: 'Bank', kind: 'bank', currency: 'USD', account: BANK_ACCOUNT });
  await enter('Freight', 'accountsManager', 'erp_bill_category', { name: 'Freight', account: FREIGHT_ACCOUNT });
  await change('accountsManager', 'erp_settings', settings, { approve_payments_above: 250, ...ACCOUNTS });

  await enter('MAIN', 'masterData', 'erp_warehouse', { code: 'MAIN', name: 'Main Warehouse', keeper: await userOf('stockManager') });
  await change('masterData', 'erp_settings', settings, { main_warehouse: of('MAIN') });
  await enter('Outside Work', 'masterData', 'erp_item_group', { name: 'Outside Work' });
  await change('accountsManager', 'erp_item_group', 'Outside Work', { purchase_account: ACCOUNTS.production_account });

  const partner = { currency: 'USD', payment_terms: of('30 days') };
  await enter('NORTH', 'masterData', 'erp_customer', { code: 'NORTH', name: 'North', ...partner });
  await enter('SOUTH', 'masterData', 'erp_customer', { code: 'SOUTH', name: 'South', ...partner });
  const supplier = { ...partner, tax_rate: of('10 %') };
  await enter('MILL', 'masterData', 'erp_supplier', { code: 'MILL', name: 'Mill', ...supplier });
  await enter('METALCO', 'masterData', 'erp_supplier', { code: 'METALCO', name: 'Metalco', ...supplier, payment_terms: of('14 days') });
  await enter('COATCO', 'masterData', 'erp_supplier', { code: 'COATCO', name: 'Coatco', ...supplier });

  const item = (code: string, name: string, values: Record<string, unknown>) => enter(code, 'masterData', 'erp_item', { code, name, base_unit: PIECE, decimals: 0, tax_rate: of('10 %'), ...values });
  await item('DESK', 'Desk', { planned_by: 'need', get_it_by: 'making', days_to_get_it: 4, days_together: 7, in_multiples_of: 5 });
  await item('FRAME', 'Frame', { planned_by: 'need', get_it_by: 'making', days_to_get_it: 7 });
  await item('TOP', 'Top', { planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5, preferred_supplier: of('MILL') });
  await item('TUBE', 'Tube', { base_unit: METRE, decimals: 1, batch_tracked: true, planned_by: 'need', get_it_by: 'buying', days_to_get_it: 3, in_multiples_of: 10, preferred_supplier: of('METALCO') });
  await item('SCREW', 'Screw', { planned_by: 'level' });
  await enter('box of SCREW', 'masterData', 'erp_item_unit', { item: of('SCREW'), unit: BOX, base_units_per_unit: 200 });
  await item('COATING', 'Coating', { kind: 'service', item_group: of('Outside Work'), preferred_supplier: of('COATCO') });
  await item('DELIVERY', 'Delivery', { kind: 'service' });

  const price = (of_: string, code: string, unit: string, amount: number) => enter(`${of_} for ${code}`, 'purchasing', 'erp_supplier_item', { item: of(code), supplier: of(of_), unit, currency: 'USD', price: amount });
  await price('MILL', 'TOP', PIECE, 20);
  await price('METALCO', 'TUBE', METRE, 3);
  await price('COATCO', 'COATING', PIECE, 6);

  const responsible = await userOf('qualityManager');
  await enter('Tops', 'qualityManager', 'erp_inspection_plan', { name: 'Tops', responsible, look_at_percent: 100, look_at_least: 0 });
  await enter('Tops, thickness', 'qualityManager', 'erp_inspection_plan_check', { inspection_plan: of('Tops'), what: 'Thickness', kind: 'measured', unit: MILLIMETRE, lowest: 24.5, highest: 25.5, pieces: 3 });
  await enter('Tops, scratches', 'qualityManager', 'erp_inspection_plan_check', { inspection_plan: of('Tops'), what: 'No scratches', kind: 'yes_or_no' });
  await enter('Desks', 'qualityManager', 'erp_inspection_plan', { name: 'Desks', responsible, look_at_percent: 100, look_at_least: 0 });
  await change('qualityManager', 'erp_item', 'TOP', { inspect_when_received: of('Tops') });
  await change('qualityManager', 'erp_item', 'DESK', { inspect_when_returned: of('Desks') });

  // Production alone sees no hourly rate, and enters none.
  const headOf = await userOf('headOfProduction');
  const given = await month.day.owner.call('POST', '/data/sys_user_permission_set', { user_id: headOf, permission_set: 'erp_sees_costs', valid_until: '2027-12-31T00:00:00Z', reason: 'Hourly rates' });
  if (!given.ok) expect.fail(`Sees Costs is not given: ${given.message}`);
  await enter('WELDING', 'headOfProduction', 'erp_work_center', { code: 'WELDING', name: 'Welding Place', hourly_rate: 60 });
  await enter('BENCH', 'headOfProduction', 'erp_work_center', { code: 'BENCH', name: 'Bench', hourly_rate: 45 });
  await enter('COATER', 'production', 'erp_work_center', { code: 'COATER', name: 'At Coatco', supplier: of('COATCO') });

  await enter('bill of FRAME', 'production', 'erp_bill_of_materials', { item: of('FRAME'), makes: 1 });
  await enter('Weld of FRAME', 'production', 'erp_bill_of_materials_operation', { bill: of('bill of FRAME'), operation_number: 10, name: 'Weld', reported: true, setup_minutes: 10, minutes: 6, work_center: of('WELDING') });
  await enter('Coat of FRAME', 'production', 'erp_bill_of_materials_operation', { bill: of('bill of FRAME'), operation_number: 20, name: 'Coat', service: of('COATING'), work_center: of('COATER') });
  await enter('TUBE of FRAME', 'production', 'erp_bill_of_materials_line', { bill: of('bill of FRAME'), item: of('TUBE'), quantity: 2.4, waste_percent: 5, how_taken: 'by_hand', operation: of('Weld of FRAME') });
  await month.press('production', 'erp_bill_of_materials', 'erp_activate_bill', 'bill of FRAME');

  await enter('bill of DESK', 'production', 'erp_bill_of_materials', { item: of('DESK'), makes: 1 });
  await enter('Assemble of DESK', 'production', 'erp_bill_of_materials_operation', {
    bill: of('bill of DESK'), operation_number: 10, name: 'Assemble', reported: true, setup_minutes: 20, minutes: 30, work_center: of('BENCH'), plan: of('Desks'),
  });
  for (const [code, quantity, waste_percent] of [['FRAME', 1, 0], ['TOP', 1, 0], ['SCREW', 8, 5]] as const)
    await enter(`${code} of DESK`, 'production', 'erp_bill_of_materials_line', { bill: of('bill of DESK'), item: of(code), quantity, waste_percent, how_taken: 'when_reported', operation: of('Assemble of DESK') });
  await month.press('production', 'erp_bill_of_materials', 'erp_activate_bill', 'bill of DESK');
};
