import { devices, expect, test, type Page } from '@playwright/test';
import { SOURCE_CODE } from '../../src/apps/source-code';
import { startApp, type RunningApp, type User } from '../kit/app';
import { openAs, openModule } from './sign-in';

// The menu of docs/stages/01/design.md, *Screens*, and the line *Menu* of each stage, for who holds a position.
const REPORTS = {
  stock: ['Ledger', 'Stock on a Past Date', 'Batches Expiring Soon'],
  maintenance: ['Standstills by Month', 'Work Done by Machine', 'Cost of Outside Work', 'Parts Taken', 'Parts Brought Back', 'Parts Taken by Job', 'Parts Brought Back by Job'],
};
/** Everybody has these, last under Master Data. */
const ABOUT = ['User Manual', 'About HotERP', 'Source Code'];
/** Installed HotERP and holds no position. */
const OWNER = 'the owner of the installation';
/** The groups that are named here with all their entries in order, and entries that this person has elsewhere or not at all. */
const MENUS: { who: string; positions: string[]; groups: Record<string, string[]>; without?: string[] }[] = [
  {
    who: 'Sales', positions: ['erp_sales'], without: ['Planning'],
    groups: { Sales: ['Overview', 'Customers', 'Sales Orders', 'Blanket Orders', 'What Is Left', 'To Deliver', 'Deliveries', 'Prices', 'Late for Customers'] },
  },
  {
    who: 'Purchasing', positions: ['erp_purchasing'],
    groups: {
      Sales: ['Overview', 'Customers', 'Sales Orders', 'Blanket Orders', 'What Is Left', 'To Deliver', 'Deliveries'],
      Purchasing: ['Overview', 'Suppliers', 'Purchase Requests', 'To Order', 'Purchase Orders', 'Blanket Orders', 'What Is Left', 'To Receive', 'Outside Work', 'Receipts', 'Supplier Items'],
      Production: ['Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Production Reports', 'Work Centers', 'Reports: Materials Used, Minutes Used'],
      Planning: ['The Plan', 'Suggestions', 'Late for Customers', 'Messages', 'Could Not Be Planned', 'Runs'],
    },
  },
  {
    who: 'Production', positions: ['erp_production'],
    groups: {
      Sales: ['Overview', 'Customers', 'Sales Orders', 'Blanket Orders', 'What Is Left', 'To Deliver', 'Deliveries'],
      Purchasing: ['Overview', 'Suppliers', 'Purchase Requests', 'Purchase Orders', 'Blanket Orders', 'What Is Left', 'To Receive', 'Receipts'],
      Production: [
        'Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Issues and Returns', 'Production Reports', 'Outside Work', 'Bills of Materials', 'Work Centers',
        'Reports: Materials Used, Minutes Used',
      ],
    },
  },
  {
    who: 'somebody who buys, plans the workshop and stands in it', positions: ['erp_purchasing', 'erp_production', 'erp_shop_floor'],
    groups: {
      Purchasing: ['Overview', 'Suppliers', 'Purchase Requests', 'To Order', 'Purchase Orders', 'Blanket Orders', 'What Is Left', 'To Receive', 'Receipts', 'Supplier Items'],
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
      Stock: ['Overview', 'On Hand', 'Shelves', 'Movements', 'Counts', 'Reorder Levels', 'Batches', 'Closing', `Reports: ${REPORTS.stock.join(', ')}`],
      'Master Data': ['Items', 'Item Groups', 'Warehouses', 'HotERP Settings', ...ABOUT],
    },
  },
  {
    who: 'a maintenance manager', positions: ['erp_maintenance_manager'], without: ['Production', 'Quality', 'Money'],
    groups: { Maintenance: ['Overview', 'Maintenance Jobs', 'Plans', 'Equipment', 'Equipment Groups', 'Standstills', `Reports: ${REPORTS.maintenance.join(', ')}`] },
  },
  {
    who: 'an accounts manager', positions: ['erp_accounts_manager'], without: ['Planning', 'Late for Customers'],
    groups: {
      Money: [
        'Overview', 'To Bill', 'Bills to Customers', 'Payments Received', 'Receivables', 'Received, Not Billed', 'Bills from Suppliers', 'Payments Made', 'Payables', 'Goods Without an Order', 'Closings', 'Exports',
        'Ledgers: Receivable Entries, Payable Entries', 'Settings: Payment Terms, Tax Rates, Bill Categories, Money Accounts, Exchange Rates',
      ],
      Production: ['Reports: Work in Progress, Costs of Outside Work, Losses in Production'],
      Costs: [
        'Item Costs', 'Cost Entries', 'Added to Goods That Are Gone', 'Credited Short', 'Margins',
        'Reports: Stock Value on a Day, Received, Not Billed on a Day, Billed, Not Here on a Day, Delivered, Not Billed on a Day, Margins by Customer, Margins by Item, Margins by Month', 'Ledgers: Value Ledger',
      ],
    },
  },
  {
    who: OWNER, positions: [],
    groups: {
      Planning: ['Late for Customers'],
      Money: [
        'Bills to Customers', 'Payments Received', 'Receivables', 'Bills from Suppliers', 'Payments Made', 'Payables', 'Goods Without an Order', 'Closings', 'Exports',
        'Ledgers: Receivable Entries, Payable Entries', 'Settings: Payment Terms, Tax Rates, Bill Categories, Money Accounts, Exchange Rates',
      ],
    },
  },
  // Neither is told a supplier, and who fetches materials no work center: a report by one of these is not offered to them.
  {
    who: 'the shop floor alone', positions: ['erp_shop_floor'],
    groups: {
      Production: ['Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Issues and Returns', 'Production Reports', 'Outside Work', 'Work Centers', 'Reports: Materials Used, Minutes Used'],
      Quality: ['Overview', 'Inspections', 'Held Goods', 'Inspection Plans', 'Reports: Workshop Quality, Reasons'],
    },
  },
  {
    who: 'somebody who fetches materials', positions: ['erp_fetches_materials'],
    groups: {
      Production: ['Overview', 'To Do', 'Work Orders', 'Short Materials', 'Reserved Materials', 'Issues and Returns', 'Outside Work', 'Reports: Materials Used'],
      Quality: ['Overview', 'Inspections', 'Held Goods', 'Reports: Workshop Quality, Reasons'],
    },
  },
  {
    who: 'somebody without a position', positions: [], without: ['Sales', 'Production', 'Money', 'Quality'],
    groups: { Purchasing: ['Purchase Requests'], Stock: ['Overview', 'On Hand', 'Shelves', 'Reorder Levels', 'Batches', 'Reports: Batches Expiring Soon'] },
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
  people[OWNER] = app.owner;
});
test.afterAll(() => app?.stop());

const MODULES = ['Sales', 'Purchasing', 'Stock', 'Production', 'Planning', 'Maintenance', 'Money', 'Costs', 'Quality', 'Master Data'];
const menuOf = (page: Page) => page.getByRole('navigation', { name: 'App navigation' });
const groupsOf = (page: Page, state: { expanded?: boolean }) => menuOf(page).getByRole('button', { name: /^(?!More actions|Recent)/, ...state });
/** The entries of the module that is open, from the top. A group is one of them, with its own after a colon. */
const readMenu = async (page: Page) => {
  await expect(async () => {
    while (await groupsOf(page, { expanded: false }).count()) await groupsOf(page, { expanded: false }).first().click({ timeout: 2000 });
  }).toPass();
  const shown = await menuOf(page).ariaSnapshot();
  const entries: string[] = [];
  let inside = false;
  for (const [, name, state] of shown.matchAll(/^ *- (?:link|button) "((?!More actions|Recent)[^"]+)"(.*)$/gm)) {
    const group = state.includes('[expanded]');
    if (inside && !group) entries.push(`${entries.pop()}|${name}`);
    else entries.push(name);
    inside ||= group;
  }
  return entries.map((entry) => entry.replace('|', ': ').replaceAll('|', ', '));
};
/** The modules that the app menu offers. */
const modulesOf = async (page: Page) => {
  const list = page.getByTestId('sidebar-app-menu');
  await expect(async () => {
    if (!(await list.isVisible())) await page.getByTestId('sidebar-app-menu-trigger').click({ timeout: 2000 });
    await expect(list.getByRole('group', { name: 'Areas of HotERP' })).toBeVisible({ timeout: 2000 });
  }).toPass();
  const names = await list.getByRole('group', { name: 'Areas of HotERP' }).getByRole('menuitem').allInnerTexts();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  return names.map((name) => name.trim());
};

for (const { who, positions, groups, without = [] } of MENUS)
  test(`the menu of ${who}`, async ({ page }) => {
    await openAs(page, app, people[who], positions.length ? 'dashboard/erp_stock_home' : '');
    // For everybody the overview is the first entry of its module.
    await expect(page.getByTestId('sidebar-app-menu-trigger')).toContainText('Stock');
    await expect(menuOf(page).getByRole('link').first()).toHaveAccessibleName('Overview');
    const modules = await modulesOf(page);
    expect(modules).toEqual(MODULES.filter((name) => modules.includes(name)));
    const all: string[] = [...modules];
    for (const module of modules) {
      await openModule(page, module);
      await expect(page.getByTestId('sidebar-app-menu-trigger')).toContainText(module);
      const entries = await readMenu(page);
      if (groups[module]) expect({ [module]: entries }).toEqual({ [module]: groups[module] });
      if (module === 'Master Data') expect(entries.slice(-ABOUT.length)).toEqual(ABOUT);
      all.push(...entries);
    }
    expect(modules).toEqual(expect.arrayContaining(['Stock', 'Master Data', ...Object.keys(groups)]));
    for (const name of without) expect(all).not.toContain(name);
    // One place for each person, wherever two were possible.
    for (const name of ['To Do', 'Inspections', 'Outside Work', 'Late for Customers', 'Goods Without an Order']) expect(all.filter((entry) => entry === name).length).toBeLessThan(2);
  });

test('the source of the running version opens in a tab of its own', async ({ page }) => {
  await openAs(page, app, people['somebody without a position'], 'dashboard/erp_stock_home');
  await openModule(page, 'Master Data');
  const entry = menuOf(page).getByRole('link', { name: 'Source Code' });
  await expect(entry).toHaveAttribute('href', SOURCE_CODE);
  await expect(entry).toHaveAttribute('target', '_blank');
});

test('a page brings its module, and the group in which it stands opens by itself', async ({ page }) => {
  await openAs(page, app, people['a quality manager'], 'erp_hold/view/open');
  await expect(menuOf(page).getByRole('link', { name: 'Held Goods' })).toBeVisible();
  await expect(page.getByTestId('sidebar-app-menu-trigger')).toContainText('Quality');
  await expect(groupsOf(page, { expanded: true })).toHaveCount(0);
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/report/erp_workshop_quality`);
  await expect(menuOf(page).getByRole('link', { name: 'Workshop Quality' })).toBeVisible();
  await expect(groupsOf(page, { expanded: true })).toHaveText([/Reports/]);
  // The entry of the page is marked.
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/erp_inspection/view/to_inspect`);
  await expect(menuOf(page).getByRole('link', { name: 'Inspections' })).toHaveAttribute('data-active', 'true');
});

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
test.describe('on a phone', () => {
  test.use(phone);
  for (const [who, name, view] of [['the shop floor', 'To Do', 'erp_work_order_operation/view/to_do'], ['an inspector', 'Inspections', 'erp_inspection/view/to_inspect']] as const)
    test(`${name} is one tap away for ${who}, the first time too, and another module is remembered`, async ({ page }) => {
      await openAs(page, app, people[who], '');
      const entry = page.getByRole('link', { name, exact: true }).filter({ visible: true });
      await entry.tap();
      await expect(page).toHaveURL(new RegExp(view));
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp`);
      await openModule(page, 'Stock');
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp`);
      await expect(page.getByRole('link', { name: 'On Hand', exact: true }).filter({ visible: true })).toBeVisible();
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
