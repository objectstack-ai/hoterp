import { expect } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { openClosing, type Closingroom } from '../../costs/closing-room';
import { costsOffice } from '../../costs/costs-office';
import { exporting } from './acts';

/** The accounts of the examples, by the fields of Settings and the names that the examples use. */
export const ACCOUNTS = {
  stock: 'stock', received_not_billed: 'received, not billed', billed_not_here: 'billed, not here', delivered_not_billed: 'delivered, not billed', cost_of_goods: 'cost of goods', own_use: 'own use', samples: 'samples', scrap: 'scrap',
  count_differences: 'count differences', opening_stock: 'opening stock', production: 'production',
};

/** Empties the exports and the cost entries, and in between what they name. */
export const exportsGone = async ({ stack, rows }: Pick<Closingroom, 'stack' | 'rows'>, empty: () => Promise<unknown>) => {
  const engine = stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  for (const object of ['erp_export_row', 'erp_export_invoice_row', 'erp_export_file', 'erp_export_match', 'erp_cost_entry_line', 'erp_cost_entry']) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, ...system });
  for (const { id } of await rows('erp_accounting_export')) await engine.update('erp_accounting_export', { id, closings: null }, system);
  await empty();
  await engine.delete('erp_accounting_export', { where: { id: { $ne: '' } }, multi: true, ...system });
};
/** The journals of an export: by the day that was closed what is debited above zero, and what is credited below. What has no account goes by what it is for. */
export const journalsIn = (rows: Record<string, any>[]) => {
  const days: { day: string; lines: Record<string, number> }[] = [];
  for (const { line_number, date, account, booked_for, debit = 0, credit = 0 } of rows) {
    if (Number(line_number) === 1) days.push({ day: String(date).slice(0, 10), lines: {} });
    const { lines } = days.at(-1)!;
    const name = account ?? booked_for;
    lines[name] = Math.round(((lines[name] ?? 0) + Number(debit) - Number(credit)) * 100) / 100;
  }
  return days;
};

/** The room of closings, where exports are made too. */
export const openJournals = async () => {
  const room = await openClosing();
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const press = (object: string, action: string, id: string, by: Role | User, params: object = {}) => room.call(by, 'POST', `/actions/${object}/${action}/${id}`, { params });
  const exports = exporting({ call: room.call, rows: room.rows, press });
  const settings = async (values: Record<string, unknown>) => {
    const [row] = await room.rows('erp_settings');
    if (row) await engine.update('erp_settings', { id: row.id, ...values }, system);
    else await room.stack.seed('erp_settings', [{ key: 'settings', ...values }]);
  };
  return {
    ...room, ...exports, settings,
    /** Enters a cost entry and posts it. */
    async costEntry(...entry: Parameters<ReturnType<typeof costsOffice>['entered']>) {
      const { id } = await costsOffice(room).entered(...entry);
      expect(await room.postEntry({ id }, entry[0].kind === 'set_cost' ? 'manager' : 'accounts')).toMatchObject({ ok: true });
      return id;
    },
    async start() {
      await exportsGone(room, () => room.start());
      await settings({ ...Object.fromEntries(Object.entries(ACCOUNTS).map(([field, name]) => [`${field}_account`, name])), brought_back_account: null });
      await engine.update('erp_bill_category', { id: room.idOf('Freight'), account: 'freight' }, system);
    },
    journals: async (id: string) => journalsIn(await exports.sheet(id, 'cost_journal')),
    /** What the lines of all bills of suppliers and all journals of these exports come to, by account. */
    async booked(...ids: string[]) {
      const sums: Record<string, number> = {};
      const add = (account: string, amount: number) => {
        sums[account] = Math.round(((sums[account] ?? 0) + amount) * 100) / 100 || 0;
      };
      for (const id of ids) {
        for (const { lines } of journalsIn(await exports.sheet(id, 'cost_journal'))) {
          expect(Math.round(Object.values(lines).reduce((sum, amount) => sum + amount * 100, 0)) + 0).toBe(0);
          for (const [account, amount] of Object.entries(lines)) add(account, amount);
        }
        for (const { kind, account, amount } of await exports.sheet(id, 'purchase_bill_lines')) add(account, kind === 'credit' ? -Number(amount) : Number(amount));
      }
      return sums;
    },
  };
};
export type JournalOffice = Awaited<ReturnType<typeof openJournals>>;
