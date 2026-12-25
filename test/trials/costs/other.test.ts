import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { runCosts } from '../../costs/costs-office';
import type { Answer } from '../../kit/app';

const LINES = 500;
// What the skeleton of costs, closing and export asked the platform. The answers are in docs/stages/03/trials.md.
describe('costs and exports on the platform', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  beforeAll(async () => { room = await runCosts(undefined, null); }, 300_000);
  afterAll(() => room?.close());

  const many = async (by: 'masterData' | 'clerk' | 'purchasing' | 'manager', object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await room.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer, answer.message).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  const timed = async (press: () => Promise<Answer>) => {
    const start = performance.now();
    const answer = await press();
    expect(answer, `${answer.code} ${answer.message}`).toMatchObject({ ok: true });
    return Math.round(performance.now() - start);
  };

  it('a receipt of 500 lines with its value rows, and Confirm of its order', async () => {
    const items = await many('masterData', 'erp_item', Array.from({ length: LINES }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: [] });
    const lines = await many('purchasing', 'erp_purchase_order_line', items.map((item) => ({ purchase_order: order.id, item, warehouse: room.idOf('MAIN'), quantity: 100, price: 3 })));
    const receipt = async () => {
      const saved = await room.draftGoods('purchase', { with: 'MILL', lines: [] });
      await many('clerk', 'erp_purchase_receipt_line', lines.map((order_line) => ({ purchase_receipt: saved.id, order_line, quantity: 5 })));
      return saved;
    };
    const plain = async () => {
      const saved = await room.draft({ type: 'receipt', reason: 'purchase', to: 'MAIN', supplier: room.idOf('MILL'), lines: [] });
      await many('manager', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: saved.id, item, quantity: 5, unit_cost: 2 })));
      return saved.id;
    };
    const took: Record<string, number[]> = {};
    const measure = async (what: string, press: () => Promise<Answer>) => (took[what] ??= []).push(await timed(press));
    const [confirm, reopen] = [() => room.confirmOrder(order), () => room.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')];
    await measure('Confirm, no currency chosen: no costs', confirm);
    for (let i = 0; i < 2; i++) {
      const [goods, movement] = [await receipt(), await plain()];
      await measure('receipt for an order, without costs', () => room.postGoods('purchase', goods));
      await measure('receipt without an order, without costs', () => room.post(movement));
    }
    expect(await room.rows('erp_value_ledger')).toEqual([]);
    await room.companyCurrency('USD');
    await reopen();
    await measure('Confirm, which keeps the costs of 500 lines and values two receipts', confirm);
    expect(await room.rows('erp_value_ledger')).toHaveLength(2 * LINES);
    for (let i = 0; i < 2; i++) {
      const [goods, movement] = [await receipt(), await plain()];
      await measure('receipt for an order, with 500 value rows', () => room.postGoods('purchase', goods));
      await measure('receipt without an order, with 500 value rows', () => room.post(movement));
    }
    expect(await room.rows('erp_value_ledger')).toHaveLength(6 * LINES);
    for (const [what, times] of Object.entries(took)) console.log(`${what}: ${times.join(', ')} ms`);
    for (const [what, times] of Object.entries(took)) expect(Math.max(...times), what).toBeLessThan(15_000);
  }, 400_000);

  it('the fields of an export, their order and their headings, in one request', async () => {
    const [{ id: organization }] = await room.app.database.query<{ id: string }>('select id from sys_organization limit 1');
    await room.app.database.query(`
      insert into erp_accounting_export (id, organization_id, export_number, through, status) values ('x1', '${organization}', 'AE-X', '${day()}', 'made');
      insert into erp_export_invoice_row (id, organization_id, accounting_export, file_number, row_number, invoice_no, customer, invoice_date, due_date, item, item_description, item_quantity, item_rate, item_amount, currency)
        select 'r' || n, '${organization}', 'x1', 1 + n / 1000, n, 'SB-' || n, 'North, "Ltd"', '${day()}', '${day()}', 'DESK', 'A desk', 2, 1.5, 3, 'USD' from generate_series(1, 2500) n`);
    const get = async (query: string, by: 'accounts' | 'clerk' = 'accounts') => {
      const { status, data } = await room.call(by, 'GET', `/data/erp_export_invoice_row/export?${query}`);
      return { status, rows: String(data?.error.message).replace(/^\uFEFF/, '').trim().split('\r\n') };
    };
    const FIELDS = 'invoice_no,customer,invoice_date,due_date,terms,memo,item,item_description,item_quantity,item_rate,item_amount,item_tax_code,currency';
    const filter = encodeURIComponent(JSON.stringify({ accounting_export: 'x1', file_number: 2 }));
    const file = await get(`format=csv&fields=${FIELDS}&filter=${filter}&orderby=row_number:desc&limit=1000`);
    console.log(file.status, file.rows.length, file.rows.slice(0, 3));
    expect(file.rows[0]).toBe('*InvoiceNo,*Customer,*InvoiceDate,*DueDate,Terms,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,*ItemAmount,ItemTaxCode,Currency');
    expect(file.rows).toHaveLength(1001);
    expect(file.rows[1]).toMatch(/^SB-1999,/);
    const turned = await get('format=csv&fields=currency,invoice_no&limit=1');
    console.log('another order:', turned.rows);
    expect(turned.rows[0]).toBe('Currency,*InvoiceNo');
    console.log('a clerk:', (await get('format=csv', 'clerk')).status);
    const all = await get('format=csv&fields=invoice_no');
    console.log('without a limit:', all.rows.length - 1, 'rows');
  });
});
