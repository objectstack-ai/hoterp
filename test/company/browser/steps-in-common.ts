import { expect } from '@playwright/test';
import type { Person } from '../company-data';
import { FIGURES } from '../figures';
import { pieces, type Desk, type Entered, type Quantity, type Said } from './desk';
import type { Office } from './office';

/** How a step of the story is done on the screens. What nobody does on a phone, as planning, closing a month and taking its files to the bookkeeping, is done `atTheComputer` in the run on the phone too, and the name of the test says so: `true` for the whole step, or what of it. */
interface StepOnScreen {
  atTheComputer?: true | string;
  does(office: Office): Promise<void>;
}
export type StepsOnScreen = Record<string, StepOnScreen>;

/** What the clerk sees of an item under *On Hand*. */
export const expectStock = async (office: Office, item: string, on_hand: Quantity, { waiting, held, usable }: { waiting?: Quantity; held?: Quantity; usable?: Quantity } = {}) => {
  const clerk = await office.at('stockClerk');
  await clerk.open('stock', 'nav_on_hand');
  await clerk.rowReads('erp_stock_balance', item, { on_hand, usable_here: usable ?? on_hand, ...(waiting && { waiting }), ...(held && { held }) });
};

/** There is none of an item, whether *On Hand* leaves it out or has it with nothing. */
export const expectNone = async (office: Office, item: string) => {
  const clerk = await office.at('stockClerk');
  await clerk.open('stock', 'nav_on_hand');
  await expect(clerk.row('SCREW')).toBeVisible(); // the list is there
  await expect(clerk.row(item)).toHaveCount(0);
};
/** A job reserves goods for the order lines that wait for them. Whoever looks before it has run looks again. */
export const expectReserved = async (office: Office, order: string, quantity: number) => {
  const sales = await office.at('sales');
  await expect(async () => {
    await sales.find('sales', 'nav_sales_orders', office.of(order));
    await sales.rowReads('erp_sales_order_line', 1, { reserved_quantity: pieces(quantity) }, { timeout: 5_000 });
  }).toPass({ timeout: 120_000 });
};

/** The codes of the items that are worth something on some day. */
const CODES = new Set(Object.values(FIGURES.worth).flatMap((worth) => Object.keys(worth)));
/** *What the goods are worth* at the end of a day or of several, as Accounts reads it from *Stock Value on a Day*. */
export const expectWorth = async (office: Office, ...days: string[]) => {
  const accounts = await office.at('accounts');
  await accounts.open('costs', 'nav_stock_value_on_a_day', 'nav_cost_reports');
  for (const day of days) {
    await accounts.main.getByLabel(accounts.platform('report.dateRange.to'), { exact: true }).fill(day);
    // Each item has a row with its name, its code and its value, which on a phone has the name of its column before it. What is no longer there has no value, whether it is left out or stands there at zero.
    const named = (row: string[]) => row.find((word) => CODES.has(word)) ?? row[0];
    const read = async () => (await accounts.reportTexts()).filter((row) => /\d$/.test(row)).map((row) => row.split(' ')).map((row) => `${named(row)} ${row.at(-1)}`).filter((row) => !row.endsWith(` ${accounts.money(0)}`));
    const { All: all, ...items } = FIGURES.worth[day];
    const wanted = [...Object.entries(items).filter(([, amount]) => amount).map(([code, amount]) => `${code} ${accounts.money(amount)}`).sort(), `${accounts.platform('report.total')} ${accounts.money(all!)}`];
    await expect.poll(read, `what the goods are worth on ${day}`).toEqual(wanted);
  }
};

/**
 * Somebody looks for what is not theirs, and the menu does not offer it. An entry that was renamed or moved would not be found either: so whoever has the right opens it before, by the same names. And whoever has not opens
 * something of their own before, so that it is known that their menu has come.
 */
export const expectNotOffered = async (office: Office, { to, own, right }: { to: Person; own: readonly [module: string, entry: string]; right: Person }, module: string, entry: string, group?: string) => {
  await (await office.at(right)).open(module, entry, group);
  const desk = await office.at(to);
  await desk.open(...own);
  await desk.hasNoEntry(module, entry, group);
};

/** The clerk presses *Receive* on an order: a draft of what is open, with this line. */
export const receive = async (office: Office, order: string, name: string, line: Said) => {
  const clerk = await office.at('stockClerk');
  await clerk.find('purchasing', 'nav_purchase_orders', office.of(order));
  office.know(name, await clerk.makes('erp_purchase_receipt', 'erp_purchase_order', 'erp_receive'));
  await clerk.reads('erp_purchase_receipt', { status: 'draft' });
  await clerk.rowReads('erp_purchase_receipt_line', 1, line);
  return clerk;
};

/** *Bill* on an order of a supplier: a draft of what came with this one line, which is changed, with more lines, to what stands on the paper. */
export const billFrom = async (office: Office, order: string, name: string, paper: Entered, draft: Said, lines: Record<number, Entered> = {}) => {
  const accounts = await office.at('accounts');
  await accounts.find('purchasing', 'nav_purchase_orders', office.of(order));
  office.know(name, await accounts.drafts('erp_purchase_bill', 'erp_purchase_order', 'erp_bill_purchase_orders'));
  await accounts.rowReads('erp_purchase_bill_line', 1, draft);
  await accounts.edit('erp_purchase_bill', paper, 'erp_purchase_bill_line', lines);
  return accounts;
};
/** Accounts cannot post a bill that is dearer than its order until Purchasing has accepted that. */
export const acceptDifference = async (office: Office, bill: string, why: { reasons: string[]; places: Record<string, string> }) => {
  const accounts = await office.at('accounts');
  await accounts.refused('erp_purchase_bill', 'erp_post_purchase_bill', 'DIFFERENCE_NOT_ACCEPTED', why);
  await accounts.reads('erp_purchase_bill', { status: 'draft' });
  const buyer = await office.at('purchasing');
  await buyer.find('money', 'nav_purchase_bills', office.of(bill));
  await buyer.act('erp_purchase_bill', 'erp_accept_difference');
  await accounts.act('erp_purchase_bill', 'erp_post_purchase_bill');
};

/** The inspector opens what waits for an inspection, and starts. */
export const startInspection = async (office: Office, item: string, name: string, quantity: Quantity) => {
  const inspector = await office.at('inspector');
  await inspector.open('quality', 'nav_to_inspect');
  await inspector.rowReads('erp_inspection', item, { item, quantity });
  await inspector.openRow(item);
  office.know(name, await inspector.itsNumber());
  await inspector.act('erp_inspection', 'erp_start_inspection');
  return inspector;
};
/** *Finish*, and how much was accepted and rejected. */
export const finishInspection = async (inspector: Desk, accepted_quantity: Quantity, rejected_quantity: Quantity, asked?: Entered) => {
  await inspector.act('erp_inspection', 'erp_finish_inspection', asked && { asked, says: ['outcomeMessages', 'held'] });
  await inspector.reads('erp_inspection', { status: 'done', accepted_quantity, rejected_quantity });
};
