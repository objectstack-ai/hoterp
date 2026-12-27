import { devices, expect, test, type Page } from '@playwright/test';
import { startApp, type RunningApp, type User } from '../kit/app';
import { openAs } from './sign-in';

// The menu of docs/stages/01/design.md, *Screens*, and the line *Menu* of each stage, for who holds a position. Costs, closing the accounts and the export are not in it yet (hoterp#411).
const REPORTS = {
  stock: ['Ledger', 'Stock on a Past Date', 'Batches Expiring Soon'],
  maintenance: ['Standstills by Month', 'Work Done by Machine', 'Cost of Outside Work', 'Parts Taken', 'Parts Brought Back', 'Parts Taken by Job', 'Parts Brought Back by Job'],
};
/** The groups that are named here with all their entries in order, and entries that this person has elsewhere or not at all. */
const MENUS: { who: string; positions: string[]; groups: Record<string, string[]>; without?: string[] }[] = [
  {
    who: 'Sales', positions: ['erp_sales'], without: ['Planning'],
    groups: { Sales: ['Overview', 'Customers', 'Sales Orders', 'To Deliver', 'Deliveries', 'Prices', 'Late for Customers'] },
  },
  {
    who: 'Purchasing', positions: ['erp_purchasing'],
    groups: {
      Sales: ['Overview', 'Customers', 'Sales Orders', 'To Deliver', 'Deliveries'],
      Purchasing: ['Overview', 'Suppliers', 'Purchase Requests', 'To Order', 'Purchase Orders', 'To Receive', 'Outside Work', 'Receipts', 'Supplier Items'],
      Production: ['Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Production Reports', 'Work Centers', 'Reports: Materials Used, Minutes Used'],
      Planning: ['The Plan', 'Suggestions', 'Late for Customers', 'Messages', 'Could Not Be Planned', 'Runs'],
    },
  },
  {
    who: 'Production', positions: ['erp_production'],
    groups: {
      Sales: ['Overview', 'Customers', 'Sales Orders', 'To Deliver', 'Deliveries'],
      Purchasing: ['Overview', 'Suppliers', 'Purchase Requests', 'Purchase Orders', 'To Receive', 'Receipts'],
      Production: [
        'Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Issues and Returns', 'Production Reports', 'Outside Work', 'Bills of Materials', 'Work Centers',
        'Reports: Materials Used, Minutes Used',
      ],
    },
  },
  {
    who: 'somebody who buys, plans the workshop and stands in it', positions: ['erp_purchasing', 'erp_production', 'erp_shop_floor'],
    groups: {
      Purchasing: ['Overview', 'Suppliers', 'Purchase Requests', 'To Order', 'Purchase Orders', 'To Receive', 'Receipts', 'Supplier Items'],
      Production: [
        'Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Issues and Returns', 'Production Reports', 'Outside Work', 'Bills of Materials', 'Work Centers',
        'Reports: Materials Used, Minutes Used',
      ],
    },
  },
  { who: 'an inspector', positions: ['erp_inspector'], groups: { Quality: ['Overview', 'Inspections', 'Held Goods', 'Inspection Plans', 'Reports: Supplier Quality, Workshop Quality, Reasons'] } },
  {
    who: 'a quality manager', positions: ['erp_quality_manager'],
    groups: { Quality: ['Overview', 'Inspections', 'Held Goods', 'Inspection Plans', 'Reports: Supplier Quality, Workshop Quality, Reasons'] },
  },
  {
    who: 'a stock manager', positions: ['erp_stock_manager'],
    groups: {
      Stock: ['On Hand', 'Movements', 'Counts', 'Reorder Levels', 'Batches', 'Closing', `Reports: ${REPORTS.stock.join(', ')}`],
      'Master Data': ['Items', 'Item Groups', 'Warehouses', 'HotERP Settings'],
    },
  },
  {
    who: 'a maintenance manager', positions: ['erp_maintenance_manager'], without: ['Production', 'Quality', 'Money'],
    groups: { Maintenance: ['Overview', 'Maintenance Jobs', 'Plans', 'Equipment', 'Equipment Groups', 'Standstills', `Reports: ${REPORTS.maintenance.join(', ')}`] },
  },
  {
    who: 'an accounts manager', positions: ['erp_accounts_manager'], without: ['Costs', 'Planning', 'Late for Customers'],
    groups: {
      Money: [
        'Overview', 'To Bill', 'Bills to Customers', 'Payments Received', 'Receivables', 'Received, Not Billed', 'Bills from Suppliers', 'Payments Made', 'Payables', 'Goods Without an Order',
        'Ledgers: Receivable Entries, Payable Entries', 'Settings: Payment Terms, Tax Rates, Bill Categories, Money Accounts, Exchange Rates',
      ],
    },
  },
  {
    who: 'somebody without a position', positions: [], without: ['Sales', 'Production', 'Money', 'Quality'],
    groups: { Purchasing: ['Purchase Requests'], Stock: ['On Hand', 'Reorder Levels', 'Batches', 'Reports: Batches Expiring Soon'] },
  },
];

let app: RunningApp;
const people: Record<string, User> = {};
test.beforeAll(async () => {
  test.setTimeout(240_000);
  app = await startApp('objectstack.config.ts');
  for (const { who, positions } of [...MENUS, { who: 'the shop floor', positions: ['erp_shop_floor'] }]) {
    const [user] = await app.users(1);
    const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    for (const position of positions) expect(await app.owner.call('POST', '/data/sys_user_position', { user_id: id, position })).toMatchObject({ ok: true });
    people[who] = user;
  }
});
test.afterAll(() => app?.stop());

const menuOf = (page: Page) => page.getByRole('navigation', { name: 'App navigation' });
const groupsOf = (page: Page, state: { expanded?: boolean }) => menuOf(page).getByRole('button', { name: /^(?!More actions|Recent)/, ...state });
/** Opens every group, those inside a group too, and reads the menu from the top: `# ` stands before a group. */
const readAll = async (page: Page) => {
  await expect(async () => {
    while (await groupsOf(page, { expanded: false }).count()) await groupsOf(page, { expanded: false }).first().click({ timeout: 2000 });
  }).toPass();
  const shown = await menuOf(page).ariaSnapshot();
  return [...shown.matchAll(/^ *- (?:link|button) "((?!More actions|Recent)[^"]+)"(.*)$/gm)].map(([, name, state]) => (state.includes('[expanded]') ? `# ${name}` : name));
};
/** The entries of each group. A group inside one is an entry of it, with its own after a colon. */
const GROUPS = ['Sales', 'Purchasing', 'Stock', 'Production', 'Planning', 'Maintenance', 'Money', 'Costs', 'Quality', 'Master Data'];
const byGroup = (entries: string[]) => {
  const groups: Record<string, string[]> = { '': [] };
  let [group, inside] = ['', false];
  for (const entry of entries) {
    const name = entry.replace('# ', '');
    if (entry !== name && GROUPS.includes(name)) [groups[name], group, inside] = [[], name, false];
    else if (entry !== name) [inside] = [groups[group].push(`${name}:`) > 0];
    else if (inside) groups[group][groups[group].length - 1] += `${groups[group].at(-1)!.endsWith(':') ? '' : ','} ${name}`;
    else groups[group].push(name);
  }
  return groups;
};

for (const { who, positions, groups, without = [] } of MENUS)
  test(`the menu of ${who}`, async ({ page }) => {
    await openAs(page, app, people[who], positions.length ? 'dashboard/erp_stock_home' : '');
    await expect(menuOf(page).getByRole('link', { name: 'User Manual' })).toBeVisible();
    await expect(groupsOf(page, {}).first()).toBeVisible();
    // Home is in no group, so all of them are closed.
    await expect(groupsOf(page, { expanded: true })).toHaveCount(0);
    const entries = await readAll(page);
    const menu = byGroup(entries);
    expect(menu['']).toEqual(['Home']);
    for (const [group, itsEntries] of Object.entries(groups)) {
      const mine = group === 'Master Data' ? menu[group].slice(0, itsEntries.length) : menu[group]; // what follows the last group stands outside it
      expect({ [group]: mine }).toEqual({ [group]: itsEntries });
    }
    for (const name of without) expect(entries.map((entry) => entry.replace('# ', ''))).not.toContain(name);
    // One place for each person, wherever two were possible.
    for (const name of ['To Do', 'Inspections', 'Outside Work', 'Late for Customers', 'Goods Without an Order']) expect(entries.filter((entry) => entry === name).length).toBeLessThan(2);
  });

test('the group of the page that is open opens by itself, one inside a group too', async ({ page }) => {
  await openAs(page, app, people['a quality manager'], 'erp_hold/view/open');
  await expect(menuOf(page).getByRole('link', { name: 'Held Goods' })).toBeVisible();
  await expect(groupsOf(page, { expanded: true })).toHaveText([/Quality/]);
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/report/erp_workshop_quality`);
  await expect(menuOf(page).getByRole('link', { name: 'Workshop Quality' })).toBeVisible();
  await expect(groupsOf(page, { expanded: true })).toHaveText([/Quality/, /Reports/]);
});

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
test.describe('on a phone', () => {
  test.use(phone);
  for (const [who, group, name, view] of [['the shop floor', 'Production', 'To Do', 'erp_work_order_operation/view/to_do'], ['an inspector', 'Quality', 'Inspections', 'erp_inspection/view/to_inspect']] as const)
    test(`${who} finds ${name} under ${group}`, async ({ page }) => {
      await openAs(page, app, people[who], '');
      const entry = page.getByRole('link', { name, exact: true }).filter({ visible: true });
      await expect(async () => {
        if (!(await entry.isVisible())) await page.getByRole('button', { name: new RegExp(`^${group}`) }).tap({ timeout: 2000 });
        await entry.tap({ timeout: 2000 });
      }).toPass();
      await expect(page).toHaveURL(new RegExp(view));
    });
});

// Of a purchase order Purchasing finds *Billed, Not Here* above *To Receive*, because the entry *Received, Not Billed* is for Accounts.
const VIEWS: Record<string, Record<string, string[]>> = {
  Sales: { 'erp_sales_order_line/view/to_deliver': ['All Lines', 'To Deliver', 'Reserved'] },
  Purchasing: { 'erp_purchase_order_line/view/to_receive': ['All Lines', 'To Receive', 'Billed, Not Here'], 'erp_suggestion/view/to_order': ['All Suggestions', 'To Order', 'To Make'] },
  'a stock manager': {
    erp_reorder_level: ['All Levels', 'Running Low'],
    erp_batch: ['All Batches', 'Blocked Batches'],
    erp_production_report: ['All Production Reports', 'Being Worked On', 'Drafts'],
    'erp_stock_movement_line/view/bought_not_here': ['All Lines', 'Billed, Not Here'],
  },
  'an accounts manager': {
    'erp_sales_order_line/view/to_bill': ['All Lines', 'To Deliver', 'Reserved', 'To Bill', 'To Credit'],
    'erp_purchase_order_line/view/to_bill': ['All Lines', 'To Receive', 'To Bill', 'To Credit', 'Billed, Not Here'],
    'erp_stock_movement_line/view/sold_to_bill': ['All Lines', 'Sold Without an Order', 'Bought Without an Order', 'Billed, Not Here'],
  },
  'a maintenance manager': {
    'erp_maintenance_job/view/mine': ['All Maintenance Jobs', 'My Maintenance Jobs', 'Not Finished', 'Open Repairs', 'Overdue', 'Calendar'],
    'erp_maintenance_plan/view/coming_up': ['All Plans', 'Coming Up'],
  },
  'an inspector': { 'erp_inspection/view/to_inspect': ['All Inspections', 'To Inspect'] },
};
for (const [who, lists] of Object.entries(VIEWS))
  test(`${who} finds the other lists in the views above a list, and those of Accounts only where they are theirs`, async ({ page }) => {
    await openAs(page, app, people[who], '');
    for (const [path, offered] of Object.entries(lists)) {
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
      const search = page.getByPlaceholder('Search views');
      // It closes again when the list is drawn anew with its number of records.
      await expect(async () => {
        await page.getByRole('main').getByRole('button', { name: new RegExp(`^(${offered.join('|')})( \\d+)?$`) }).first().click();
        await expect(search).toBeVisible({ timeout: 2000 });
      }).toPass();
      const views = page.locator('[data-radix-popper-content-wrapper]').filter({ has: search }).getByRole('button', { name: /^(?!Add view)/ });
      await expect.poll(async () => ({ [path]: [...new Set((await views.allInnerTexts()).map((text) => text.trim()).filter(Boolean))].sort() })).toEqual({ [path]: [...offered].sort() });
    }
  });
