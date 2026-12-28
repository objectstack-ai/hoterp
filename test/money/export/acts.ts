import assert from 'node:assert/strict';
import { day, type Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { billingFromSuppliers } from '../bills/supplier-acts';
import { well, type Rows } from '../bills/acts';
import { openCrediting, type CreditOffice } from '../credits/acts';
import { creditingFromSuppliers } from '../credits/supplier-acts';
import { till } from '../till';

const DOCUMENTS = ['erp_sales_bill', 'erp_customer_payment', 'erp_purchase_bill', 'erp_supplier_payment'];
/** What the objects of an export hold besides what a spreadsheet says. */
const HIDDEN = ['id', 'export_file', 'accounting_export', 'file_number', 'row_number', 'organization_id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'owner_id'];

/** What the tests of exports say on top of the office. */
export const exporting = (office: Pick<CreditOffice, 'call' | 'press' | 'rows'>) => {
  const acts = {
    make: (through = day(0), by: Role | User = 'accounts'): Promise<Answer> => office.call(by, 'POST', '/actions/erp_accounting_export/erp_make_accounting_export', { params: { through } }),
    takeBack: (id: string, by: Role | User = 'accountsManager') => office.press('erp_accounting_export', 'erp_take_export_back', id, by),
    /** An export that is made at once. Answers its id. */
    async exported(through?: string): Promise<string> {
      const { data } = well(await acts.make(through), 'export');
      assert.equal(data.status, 'made');
      return data.id;
    },
    async takenBack(id: string) {
      assert.equal(well(await acts.takeBack(id), 'take back').data.status, 'taken_back');
    },
    /** The ids of the documents in an export. */
    async documentsIn(id: string): Promise<string[]> {
      const found: string[] = [];
      for (const object of DOCUMENTS) found.push(...(await office.rows(object, { accounting_export: id })).map((row) => row.id as string));
      return found.sort();
    },
    /** How many matches and write-offs are in it. A match has two entries. */
    matchesIn: async (id: string) => (await acts.sheet(id, 'matches')).length,
    /** The files in the order of the list: name, part and rows. */
    filesOf: async (id: string): Promise<Rows> => (await office.rows('erp_export_file', { accounting_export: id })).sort((a, b) => a.position - b.position),
    /** The rows of one spreadsheet, without what is empty. */
    async sheet(id: string, sheet: string): Promise<Rows> {
      const found: Rows = [];
      for (const file of (await acts.filesOf(id)).filter((one) => one.sheet === sheet)) {
        const rows = (await office.rows(sheet === 'quickbooks_invoices' ? 'erp_export_invoice_row' : 'erp_export_row', { export_file: file.id })).sort((a, b) => a.row_number - b.row_number);
        assert.deepEqual(rows.map((row) => Number(row.row_number)), rows.map((_, i) => i + 1));
        assert.equal(Number(file.rows), rows.length);
        found.push(...rows.map((row) => Object.fromEntries(Object.entries(row).filter(([field, value]) => value != null && value !== '' && !HIDDEN.includes(field)))));
      }
      return found;
    },
    /** One column, or several, of a spreadsheet. */
    async column(id: string, sheet: string, ...fields: string[]): Promise<unknown[]> {
      const value = (row: Rows[number], field: string) => (typeof row[field] === 'string' && row[field] !== '' && !Number.isNaN(Number(row[field])) ? Number(row[field]) : (row[field] ?? null));
      return (await acts.sheet(id, sheet)).map((row) => (fields.length === 1 ? value(row, fields[0]) : fields.map((field) => value(row, field))));
    },
  };
  return acts;
};

const forTheRest = <Office extends CreditOffice>(office: Office) => {
  const suppliers = billingFromSuppliers(office);
  return {
    /** Bills, credits and goods of customers. */
    ...office, ...exporting(office),
    /** The same of suppliers. */
    from: { ...suppliers, ...creditingFromSuppliers({ ...office, ...suppliers }) },
    received: till(office, 'sales'),
    paid: till(office, 'purchase'),
  };
};

/** In this process, on an empty database. */
export const openExporting = async () => {
  const office = forTheRest(await openCrediting());
  const engine = office.stack.kernel.getService<any>('objectql');
  return {
    ...office,
    /** So many bills of so many lines, as Post leaves them behind: one is posted, and the others are copies of it. */
    async manyBills(count: number, lines: number) {
      const first = await office.posted(await office.draftSalesBill({ lines: Array.from({ length: lines }, () => ({ price: 10 })) }));
      const system = { context: { isSystem: true } };
      const copyOf = ({ id: _, ...row }: Record<string, any>) => row;
      const { bill_number: _, ...bill } = copyOf(await office.head(first));
      const own = (await office.billLines(first)).map(copyOf);
      for (let i = 1; i < count; i++) {
        const { id } = await engine.insert('erp_sales_bill', bill, system);
        await engine.insert('erp_sales_bill_line', own.map((line) => ({ ...line, sales_bill: id })), system);
      }
    },
    async empty() {
      for (const object of ['erp_export_row', 'erp_export_invoice_row', 'erp_export_file', 'erp_export_match']) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
      await office.empty();
      await engine.delete('erp_accounting_export', { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
    },
  };
};
export type ExportOffice = Awaited<ReturnType<typeof openExporting>>;
