import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { BOX } from '../company-data';
import { csvRows } from '../export-files';
import { FIGURES, MARGIN_OF_APRIL, type Margin } from '../figures';
import { expectExportOf } from '../steps';
import { pieces, type Desk } from './desk';
import type { Office } from './office';
import { billFrom, expectNotOffered, expectStock, expectWorth, type StepsOnScreen } from './steps-in-common';

const MARCH = '2027-03-31';
const closeAccounts = ['erp_accounts_closing', 'erp_close_accounts'] as const;

/** An amount in a table of figures. */
const figure = (amount: number) => amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** *The month in figures, March*, as Accounts opens it from the closing. */
const expectMonthInFigures = async (office: Office) => {
  const accounts = await office.at('accounts', 'computer');
  const [object, action] = ['erp_accounts_closing', 'erp_month_of_closing'];
  await accounts.open('money', 'nav_accounts_closings');
  await accounts.openRow(1);
  await accounts.shows(object, action);
  const text = (key: string) => accounts.words.companyText(object, action, key);
  await expect(accounts.window.getByText(text('from_the_beginning').replace('{{ through }}', MARCH).replace('{{ currency }}', 'USD'), { exact: true })).toBeVisible();
  const rows = async (path: string) => (await accounts.shownRows(object, action, path)).map((row) => Object.values(row));
  // What did not happen has no line.
  const changes = Object.entries({ start: 0, ...FIGURES.changes, end: 80.25 }).filter(([key, amount]) => amount || key === 'start');
  expect(Object.fromEntries(await rows('stock'))).toEqual(Object.fromEntries(changes.map(([key, amount]) => [text(key), figure(amount)])));
  // SO-3 is delivered and not billed. What SO-2 brought back was credited, so nothing that came back is still billed (docs/stages/03/design.md, rule 89).
  expect(await rows('goods')).toEqual([
    [text('received_not_billed'), '24.00'], [text('billed_not_here'), '0.00'],
    [text('delivered_not_billed_at_cost'), '10.74'], [text('came_back_still_billed'), '0.00'], [text('delivered_not_billed_at_price'), '15.00'],
  ]);
  expect(await rows('billed')).toEqual([[text('billed'), '3,977.00', '488.00'], [text('credited'), '304.00', '0.00']]);
  expect(await rows('taxes')).toEqual([['10 percent', '397.70', '48.80']]);
  expect(await rows('money')).toEqual([['Bank', 'USD', '4,371.50', '430.69']]);
  expect(await rows('written_off')).toEqual([[text('early_payment_discount'), 'USD', '', '6.01']]);
  expect(await rows('open')).toEqual([['USD', '3.20', '0.00', '100.10', '0.00']]);
  await accounts.closeWindows();
};

/** The lines of the bills of March with their days, in the order of the figures. */
const linesOfMarch = (office: Office) =>
  (
    [['first bill of SO-1', 1, '19'], ['first bill of SO-1', 2, '19'], ['first bill of SO-1', 3, '19'], ['second bill of SO-1', 1, '22'], ['bill of SO-2', 1, '22'], ['credit of SO-2', 1, '24']] as const
  ).map(([bill, line, day]) => [`2027-03-${day}`, `${office.of(bill)} · ${line}`] as const);
const expectMargin = async (manager: Desk, [margin_date, sales_bill_line]: readonly [string, string], [, amount, cost, margin]: Margin) => {
  const said = { sales_bill_line, amount, cost, margin, cost_missing: margin === null };
  if (!manager.isPhone) return manager.rowReads('erp_sales_margin', sales_bill_line, said);
  await manager.open('costs', 'nav_margins');
  await expect(manager.row(1)).toBeVisible();
  // A card has the day and the amount, and only its record says of which line it is.
  await manager.openCard(margin_date, `${manager.words.field('erp_sales_margin', 'amount')} ${manager.money(amount)}`);
  await manager.isAt('erp_sales_margin');
  await manager.reads('erp_sales_margin', said);
};
/** *What was earned*: each line, and together. */
const expectMarginsOfMarch = async (office: Office) => {
  const manager = await office.at('accountsManager');
  await manager.open('costs', 'nav_margins');
  for (const [i, line] of linesOfMarch(office).entries()) await expectMargin(manager, line, FIGURES.margins[i]);
  await manager.open('costs', 'nav_margins_by_month', 'nav_cost_reports');
  await manager.main.getByLabel(manager.platform('report.dateRange.from'), { exact: true }).fill('2027-03-01');
  await manager.main.getByLabel(manager.platform('report.dateRange.to'), { exact: true }).fill(MARCH);
  const [amount, cost, margin, leftOut] = FIGURES.marginsOfMarch;
  await expect.poll(() => manager.reportRows(), 'the margins of March').toContain(['2027-03', ...[amount, cost, margin].map((one) => manager.money(one)), leftOut].join(' '));
};

/** *Received, Not Billed on a Day*, which the menu asks for. */
const expectNotBilled = async (office: Office, day: string, total: string) => {
  const accounts = await office.at('accounts');
  const [object, action] = ['erp_value_ledger', 'erp_received_not_billed_on'];
  await accounts.shows(object, action, { day }, () => accounts.open('costs', 'nav_received_not_billed_on', 'nav_cost_reports'));
  await expect(accounts.window.getByText(total, { exact: true })).toBeVisible();
  await accounts.closeWindows();
};

/** What is open on a day by how long it is overdue then. Nobody else owes anything. */
const expectAgeing = async (office: Office, side: 'receivable' | 'payable', day: string, party: string, amounts: Record<string, string>) => {
  const accounts = await office.at('accounts');
  const [object, action] = [`erp_${side}`, `erp_ageing_of_${side}s`];
  await accounts.open('money', `nav_${side}s`);
  await accounts.shows(object, action, { day }, () => accounts.pressInList(object, action));
  const row = { party, currency: 'USD', total: '0.00', not_due: '0.00', to_30: '0.00', to_60: '0.00', to_90: '0.00', more: '0.00', not_used: '0.00', ...amounts };
  expect(await accounts.shownRows(object, action, 'rows'), `${side}s on ${day}`).toEqual([row, { ...row, party: accounts.words.companyText(object, action, 'total') }]);
  await accounts.closeWindows();
};

/** Thursday 1 April. */
export const CLOSING_DAYS: StepsOnScreen = {
  'CT-49': {
    atTheComputer: true,
    async does(office) {
      const manager = await office.at('accountsManager', 'computer');
      await manager.open('money', 'nav_accounts_closings');
      await manager.refused(...closeAccounts, 'ACCOUNTS_NOT_CLOSED', { reasons: ['stock_open'], isReasonAlone: true, places: { closed_through: MARCH }, asked: { closed_through: MARCH } }, () => manager.pressInList(...closeAccounts));
      await manager.open('money', 'nav_accounts_closings');
      await manager.counts('erp_accounts_closing', 'default', 0);
    },
  },
  'CT-50': {
    atTheComputer: true,
    async does(office) {
      const stock = await office.at('stockManager', 'computer');
      await stock.open('stock', 'nav_closing');
      // The page says which check begins, by its number.
      await office.month.nothingDiffers(async () => (await stock.act('erp_stock_closing', 'erp_check_before_closing', {}, () => stock.pressInList('erp_stock_closing', 'erp_check_before_closing'))).match(/\S*\d{4,}/)![0]);
      await stock.create('erp_stock_closing', { closed_through: MARCH });
      // The closing waits for the costs (rule 88), which it would not say if nobody asked too early.
      await office.month.costsAreWorkedOut();
      const accounts = await office.at('accounts', 'computer');
      await accounts.open('money', 'nav_accounts_closings');
      await expect(accounts.button(accounts.words.action('erp_accounts_closing', 'erp_running_month'), accounts.main)).toBeVisible();
      await expect(accounts.button(accounts.words.action(...closeAccounts), accounts.main)).toHaveCount(0);
      const manager = await office.at('accountsManager', 'computer');
      await manager.open('money', 'nav_accounts_closings');
      await manager.shows(...closeAccounts, { closed_through: MARCH }, () => manager.pressInList(...closeAccounts));
      await expect(manager.window.getByText(MARCH, { exact: true })).toBeVisible();
      await manager.closeWindows();
      await expectMonthInFigures(office);
    },
  },
  'CT-51': {
    async does(office) {
      const manager = await office.at('stockManager');
      await manager.open('stock', 'nav_movements');
      await manager.create('erp_stock_movement', { movement_type: 'receipt', reason: 'found', movement_date: '2027-03-30', to_warehouse: 'Main Warehouse' }, 'erp_stock_movement_line', [{ item: 'SCREW', quantity: 10 }]);
      await manager.refused('erp_stock_movement', 'erp_post_movement', 'PERIOD_CLOSED', { places: { closed_through: MARCH, date: '2027-03-30' } });
      await manager.reads('erp_stock_movement', { status: 'draft' });
      await expectStock(office, 'SCREW', pieces(880));
    },
  },
  'CT-52': {
    atTheComputer: true,
    async does(office) {
      const accounts = await office.at('accounts', 'computer');
      const [object, action] = ['erp_accounting_export', 'erp_make_accounting_export'];
      await accounts.open('money', 'nav_accounting_exports');
      await accounts.pressInList(object, action);
      await accounts.answer(object, action, { through: MARCH });
      await accounts.isAt(object);
      await accounts.reads(object, { through: MARCH, status: 'made' });
      const file = (sheet: string) => accounts.row(accounts.words.option('erp_export_file', 'sheet', sheet));
      await expect(file('cost_journal')).toBeVisible();
      const sheets: Record<string, Record<string, string>[]> = {};
      for (const sheet of accounts.words.optionsOf('erp_export_file', 'sheet')) {
        const name = accounts.words.option('erp_export_file', 'sheet', sheet);
        // There is none for what did not happen.
        if (!(await file(sheet).count())) continue;
        const waiting = accounts.page.waitForEvent('download');
        const isForQuickBooks = sheet === 'quickbooks_invoices';
        await accounts.pressInRow('erp_export_file', isForQuickBooks ? 'erp_download_invoices' : 'erp_download_csv', name);
        const [headings, ...rows] = csvRows(await readFile(await (await waiting).path(), 'utf8'));
        await accounts.rowReads('erp_export_file', name, { part: 1, rows: rows.length });
        sheets[sheet] = rows.map((row) => accounts.words.inEnglish(isForQuickBooks ? 'erp_export_invoice_row' : 'erp_export_row', headings, row));
      }
      await expectExportOf(sheets, (_object, name) => office.of(name));
    },
  },
  'What was earned': {
    async does(office) {
      const shopFloor = { to: 'shopFloor', own: ['production', 'nav_to_do'], right: 'accountsManager' } as const;
      await expectNotOffered(office, shopFloor, 'costs', 'nav_margins');
      await expectNotOffered(office, shopFloor, 'costs', 'nav_margins_by_month', 'nav_cost_reports');
      await expectMarginsOfMarch(office);
    },
  },
  Ageing: {
    async does(office) {
      for (const [side, party, total] of [['receivable', 'South', '3.20'], ['payable', 'Coatco', '100.10']] as const) {
        await expectAgeing(office, side, MARCH, party, { total, not_due: total });
        // Due on 21 April, so nine days overdue.
        await expectAgeing(office, side, '2027-04-30', party, { total, to_30: total });
      }
    },
  },
  'CT-53': {
    atTheComputer: 'the month in figures',
    async does(office) {
      await expectNotBilled(office, '2027-04-01', '24.00 USD');
      const lists = [['nav_sales_to_bill', 'erp_sales_order_line'], ['nav_purchases_to_bill', 'erp_purchase_order_line']] as const;
      // One line of each is still to bill: a list that shows nothing at all does not pass for one that has become empty.
      const toBill = async (count: number) => {
        const desk = await office.at('accounts');
        for (const [entry, object] of lists) {
          await desk.open('money', entry);
          await desk.counts(object, 'to_bill', count);
        }
      };
      await toBill(1);
      const accounts = await billFrom(office, 'order of SCREW', 'bill of METALCO for SCREW', { supplier_bill_number: 'M-1055', total_on_paper: 26.4 }, { item: 'Screw', quantity: 2, unit: BOX, price: 12 });
      await accounts.act('erp_purchase_bill', 'erp_post_purchase_bill');
      await accounts.reads('erp_purchase_bill', { status: 'posted', bill_date: '2027-04-01', net: 24, tax: 2.4, total: 26.4 });

      await accounts.find('sales', 'nav_sales_orders', office.of('SO-3'));
      office.know('bill of SO-3', await accounts.drafts('erp_sales_bill', 'erp_sales_order', 'erp_bill_sales_orders'));
      await accounts.act('erp_sales_bill', 'erp_post_sales_bill');
      await accounts.reads('erp_sales_bill', { status: 'posted', bill_date: '2027-04-01', net: 15, tax: 1.5, total: 16.5 });

      await toBill(0);
      await expectNotBilled(office, '2027-04-01', '0.00 USD');
      // No number of March changes.
      await office.month.costsAreWorkedOut();
      await expectNotBilled(office, MARCH, '24.00 USD');
      await expectWorth(office, ...Object.keys(FIGURES.worth));
      await expectMonthInFigures(office);
      await expectMarginsOfMarch(office);
      const manager = await office.at('accountsManager');
      await manager.open('costs', 'nav_margins');
      await expectMargin(manager, ['2027-04-01', `${office.of('bill of SO-3')} · 1`], MARGIN_OF_APRIL);
    },
  },
};
