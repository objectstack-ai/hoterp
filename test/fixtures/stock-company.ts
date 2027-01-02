import type { VerifyStack } from '@objectstack/verify';
import type { RunningApp, User } from '../kit/app';

/**
 * The items, warehouses, customers and suppliers the worked examples use (docs/stages/01, 02 and 04, examples.md), and one user
 * for each permission set.
 * `bootCompany` prepares them in process, `runCompany` on the running app and PostgreSQL. Stock starts empty.
 *
 * "Can" and "pail" are units of the company's own, which the platform keeps in `sys_unit`.
 */
export const UNITS = {
  piece: 'H87',
  box: 'XBX',
  litre: 'LTR',
  usGallon: 'GLL',
  kilogram: 'KGM',
  can: 'CAN_OIL',
  pail: 'PAIL',
  hour: 'HUR',
} as const;

const OWN_UNITS = [
  { code: UNITS.can, label: 'Can' },
  { code: UNITS.pail, label: 'Pail' },
];

const ITEMS = {
  DESK: { name: 'Desk', base_unit: UNITS.piece, decimals: 0, batch_tracked: false, units: {} },
  SCREW: { name: 'Screw', base_unit: UNITS.piece, decimals: 0, batch_tracked: false, units: { [UNITS.box]: 200 } },
  OIL: {
    name: 'Oil',
    base_unit: UNITS.litre,
    decimals: 3,
    batch_tracked: false,
    units: { [UNITS.usGallon]: 3.78541, [UNITS.can]: 1.0005 },
  },
  GLUE: { name: 'Glue', base_unit: UNITS.kilogram, decimals: 3, batch_tracked: true, units: { [UNITS.pail]: 2.5 } },
  // What stage 4 makes desks of.
  TOP: { name: 'Top', base_unit: UNITS.piece, decimals: 0, batch_tracked: false, units: {} },
  LEG: { name: 'Leg', base_unit: UNITS.piece, decimals: 0, batch_tracked: false, units: {} },
  BOARD: { name: 'Board', base_unit: UNITS.piece, decimals: 0, batch_tracked: false, units: {} },
  PANEL: { name: 'Panel', base_unit: UNITS.piece, decimals: 0, batch_tracked: true, units: {} },
  PAINT: { name: 'Paint', base_unit: UNITS.litre, decimals: 3, batch_tracked: true, shelf_life_days: 90, units: {} },
  ASSEMBLY: { name: 'Assembly', kind: 'service', base_unit: UNITS.hour, decimals: 2, batch_tracked: false, units: {} },
};
const WAREHOUSES = { MAIN: 'Main Warehouse', SHOP: 'Shop' };
const CUSTOMERS = { NORTH: 'North', SOUTH: 'South' };
const SUPPLIERS = { MILL: 'Mill', PAINTCO: 'Paintco' };
/** What orders are in unless an example says otherwise. */
const CURRENCY = 'USD';

/** One user holds exactly one set, besides Employee, which everyone has. */
export const PERMISSION_SETS = {
  employee: undefined,
  clerk: 'erp_stock_clerk',
  manager: 'erp_stock_manager',
  masterData: 'erp_master_data',
  seesCosts: 'erp_sees_costs',
  sales: 'erp_sales',
  purchasing: 'erp_purchasing',
  production: 'erp_production',
  shopFloor: 'erp_shop_floor',
  fetchesMaterials: 'erp_fetches_materials',
  technician: 'erp_technician',
  maintenanceManager: 'erp_maintenance_manager',
  inspector: 'erp_inspector',
  qualityManager: 'erp_quality_manager',
  accounts: 'erp_accounts',
  accountsManager: 'erp_accounts_manager',
} as const;
export type Role = keyof typeof PERMISSION_SETS;

/** Record ids, by the code the examples use. */
export interface Company {
  items: Record<keyof typeof ITEMS, string>;
  warehouses: Record<keyof typeof WAREHOUSES, string>;
  customers: Record<keyof typeof CUSTOMERS, string>;
  suppliers: Record<keyof typeof SUPPLIERS, string>;
}

/** Creates a record and returns its id. */
type Create = (object: string, values: Record<string, unknown>) => Promise<string>;

const createCompany = async (create: Create, keeper: string): Promise<Company> => {
  for (const unit of OWN_UNITS) await create('sys_unit', { ...unit, dimension: 'package' });
  const warehouses: Record<string, string> = {};
  for (const [code, name] of Object.entries(WAREHOUSES)) warehouses[code] = await create('erp_warehouse', { code, name, keeper });
  const items: Record<string, string> = {};
  for (const [code, { units, ...item }] of Object.entries(ITEMS)) {
    items[code] = await create('erp_item', { code, ...item });
    for (const [unit, base_units_per_unit] of Object.entries(units)) {
      await create('erp_item_unit', { item: items[code], unit, base_units_per_unit });
    }
  }
  const partners = async (object: string, names: Record<string, string>) => {
    const ids: Record<string, string> = {};
    for (const [code, name] of Object.entries(names)) ids[code] = await create(object, { code, name, currency: CURRENCY });
    return ids;
  };
  const customers = await partners('erp_customer', CUSTOMERS);
  const suppliers = await partners('erp_supplier', SUPPLIERS);
  return { items, warehouses, customers, suppliers } as Company;
};

/** Today in the time zone of the company, moved by some days, as the examples write it: `day(-5)` is T−5. */
export const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/**
 * Rule 403 of docs/stages/07/design.md: closing asks for a check of the last 24 hours. The company had one, and it ended so late that no test, and no clock that a story sets forward, has to wait for another.
 * What a closing does without one is in test/checks.
 */
const CHECKED = { status: 'done', why: 'night', asked_at: '2020-01-01T03:00:00.000Z', ended_at: '2099-01-01T03:00:00.000Z', all_lines: true };

/** That row on PostgreSQL. Nobody can write one in the app. */
export const checkedLongAhead = (query: (sql: string) => Promise<unknown>) =>
  query(`insert into erp_check (id, organization_id, status, why, asked_at, ended_at, all_lines) select 'checked_for_tests', id, '${CHECKED.status}', '${CHECKED.why}', '${CHECKED.asked_at}', '${CHECKED.ended_at}', true from sys_organization`);

/** The company on `bootStack`: its records, and a token for a user of each permission set. */
export const bootCompany = async (stack: VerifyStack): Promise<Company & { tokens: Record<Role, string> }> => {
  await stack.signIn();
  const tokens = {} as Record<Role, string>;
  for (const [role, permissionSet] of Object.entries(PERMISSION_SETS) as [Role, string | undefined][]) {
    const email = `${role.toLowerCase()}@example.com`;
    tokens[role] = await stack.signUp(email);
    if (permissionSet) {
      const [user] = await stack.rows('sys_user', { email });
      await stack.seed('sys_user_permission_set', [{ user_id: user.id, permission_set: permissionSet }]);
    }
  }
  const [keeper] = await stack.rows('sys_user', { email: 'manager@example.com' });
  const company = await createCompany(async (object, values) => String((await stack.seed(object, [values]))[0].id), String(keeper.id));
  await stack.seed('erp_check', [CHECKED]);
  return { ...company, tokens };
};

/** The company on the running app: its records, and a signed-in user of each permission set. More users: `app.users`. */
export const runCompany = async (app: RunningApp): Promise<Company & { users: Record<Role, User> }> => {
  const users = {} as Record<Role, User>;
  for (const [role, permissionSet] of Object.entries(PERMISSION_SETS) as [Role, string | undefined][]) {
    [users[role]] = await app.users(1, permissionSet);
  }
  // Master data is entered by the person who keeps it; only a unit of the company's own is set up by the administrator.
  const create: Create = async (object, values) =>
    (await (object === 'sys_unit' ? app.owner : users.masterData).create(object, values)).id;
  await checkedLongAhead(app.database.query);
  const me = await app.owner.call('GET', '/auth/get-session');
  return { ...(await createCompany(create, me.data.user.id)), users };
};
