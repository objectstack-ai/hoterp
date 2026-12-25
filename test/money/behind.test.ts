import { describe, expect, it } from 'vitest';
import { BEHIND, type Behind } from '../../src/money/behind';
import { TO_BILL, type ToBill } from '../../src/money/to-bill';
import { ORDERS } from '../../src/posting/orders';
import { QUANTITIES } from '../../src/posting/quantities';

/** The shared texts by themselves, on a few records in memory. */
type Row = Record<string, any>;
const app = (records: Record<string, Row[]>, meanwhile: (object: string, writes: number) => void = () => {}) => {
  const log: string[] = [];
  let writes = 0;
  const isIn = (row: Row, where: Row) => Object.entries(where).every(([field, value]) => (value?.$in ? value.$in.includes(row[field]) : (row[field] ?? null) === value));
  const object = (name: string) => {
    const rows = () => records[name] ?? [];
    return {
      findOne: async ({ where }: Row) => { const row = rows().find((one) => isIn(one, where)); return row && { ...row }; },
      find: async ({ where }: Row) => rows().filter((one) => isIn(one, where)).map((row) => ({ ...row })),
      update: async (values: Row, options?: { where: Row }) => {
        meanwhile(name, ++writes);
        const { id, ...changes } = values;
        const found = rows().filter((row) => isIn(row, options?.where ?? { id }));
        for (const row of found) {
          log.push(`${name} ${row.id}`);
          Object.assign(row, changes);
        }
        return found.length;
      },
    };
  };
  const byId = `const byId = async (object, ids) => new Map((await ctx.api.object(object).find({ where: { id: { $in: ids } } })).map((row) => [row.id, row]));`;
  const names = 'takeBehind, takeOpenItems, writeOpen, writeBilled';
  const texts = new Function('ctx', `${QUANTITIES}${byId}${ORDERS}${BEHIND}\nreturn { ${names} };`)({ api: { object } }) as Behind;
  return { ...texts, log };
};

describe('What a bill takes before it writes', () => {
  it('is taken in one order, whatever order it was asked for in', async () => {
    const { takeBehind, log } = app({
      erp_purchase_bill: [{ id: 'b2', status: 'posted' }, { id: 'b1', status: 'posted' }],
      erp_purchase_receipt: [{ id: 'r1', status: 'posted' }],
      erp_stock_movement: [{ id: 'm2', status: 'posted' }, { id: 'm1', status: 'posted' }],
      erp_purchase_order: [{ id: 'o2', status: 'confirmed' }, { id: 'o1', status: 'closed' }],
      erp_supplier: [{ id: 's1', code: 'MILL' }],
    });
    const taken = await takeBehind({
      supplier: 's1', orders: [{ object: 'erp_purchase_order', ids: ['o2', 'o1'] }], movements: ['m2', 'm1', 'm2'], receipts: ['r1'], bills: { object: 'erp_purchase_bill', ids: ['b2', 'b1', 'gone'] },
    });
    expect(log).toEqual([
      'erp_purchase_bill b1', 'erp_purchase_bill b2', 'erp_purchase_receipt r1', 'erp_stock_movement m1', 'erp_stock_movement m2', 'erp_purchase_order o1', 'erp_purchase_order o2', 'erp_supplier s1',
    ]);
    expect([...taken.bills.keys()]).toEqual(['b1', 'b2']);
    expect(taken.orders.get('o1')).toMatchObject({ status: 'closed', ready: true });
    expect(taken.supplier).toMatchObject({ code: 'MILL' });
  });

  it('leaves out what is not asked for', async () => {
    const { takeBehind, log } = app({});
    expect(await takeBehind({})).toEqual({ bills: new Map(), receipts: new Map(), movements: new Map(), orders: new Map(), supplier: undefined });
    expect(log).toEqual([]);
  });
});

describe('Open items', () => {
  it('are read again when somebody was faster, and held by id', async () => {
    const items = [{ id: '2', open_amount: 50 }, { id: '1', open_amount: 100 }];
    const { takeOpenItems, writeOpen, log } = app({ erp_receivable: items }, (_, writes) => { if (writes === 1) items[1].open_amount = 40; });
    const taken = await takeOpenItems('erp_receivable', ['2', '1']);
    expect([...taken].map(([id, { open_amount }]) => [id, open_amount])).toEqual([['1', 40], ['2', 50]]);
    expect(log).toEqual(['erp_receivable 1', 'erp_receivable 2']);
    await writeOpen('erp_receivable', taken.get('2')!, 50);
    expect(log).toHaveLength(2);
    await writeOpen('erp_receivable', taken.get('1')!, 0);
    expect(items[1].open_amount).toBe(0);
    expect(taken.get('1')!.open_amount).toBe(0);
  });

  it('that change all the time are refused with their number', async () => {
    const items = [{ id: '1', open_amount: 0, source_document_number: 'SB-000001' }];
    const { takeOpenItems } = app({ erp_payable: items }, () => { items[0].open_amount++; });
    await expect(takeOpenItems('erp_payable', ['1'])).rejects.toEqual({ code: 'MONEY_BUSY', params: { document: 'SB-000001' } });
  });
});

describe('Billed', () => {
  const line = (id: string, delivered_quantity: number, more: Row = {}): Row => ({
    id, sales_order: 'o1', ordered_quantity: 10, delivered_quantity, returned_quantity: 0, to_replace_quantity: 0, open_quantity: 10 - delivered_quantity, billed_quantity: 0, ...more,
  });

  it('goes to the line, with what is left to bill, and to its order', async () => {
    const lines = [line('2', 10), line('1', 4)];
    const orders: Row[] = [{ id: 'o1', billed: 'nothing' }];
    const { writeBilled } = app({ erp_sales_order_line: lines, erp_sales_order: orders });
    await writeBilled('erp_sales_order_line', new Map([['2', 10], ['1', 3]]));
    expect(lines).toMatchObject([{ billed_quantity: 10, to_bill_quantity: 0 }, { billed_quantity: 3, to_bill_quantity: 1 }]);
    expect(orders[0].billed).toBe('partly');
    await writeBilled('erp_sales_order_line', new Map([['1', 7]]));
    expect(orders[0].billed).toBe('all');
    await writeBilled('erp_sales_order_line', new Map([['1', -10], ['2', -10]]));
    expect(orders[0].billed).toBe('nothing');
  });

  it('goes to a line without an order while its movement counts', async () => {
    const lines = [{ id: '1', stock_movement: 'm1', base_quantity: 0.3, billed_quantity: 0.1 }];
    const { writeBilled } = app({ erp_stock_movement_line: lines, erp_stock_movement: [{ id: 'm1', status: 'posted', reason: 'sale', customer: 'c1' }] });
    await writeBilled('erp_stock_movement_line', new Map([['1', 0.1]]));
    expect(lines[0]).toMatchObject({ billed_quantity: 0.2, to_bill_quantity: 0.1 });
  });
});

describe('To bill and to credit', () => {
  const { toBillOn, plainToBill } = new Function(`${QUANTITIES}${TO_BILL}\nreturn { toBillOn, plainToBill };`)() as ToBill;
  const of = (delivered_quantity: number, returned_quantity: number, to_replace_quantity: number, open_quantity: number, billed_quantity: number) =>
    ({ delivered_quantity, returned_quantity, to_replace_quantity, open_quantity, billed_quantity });

  it.each([
    ['nothing has moved', of(0, 0, 0, 10, 0), 0, 0, 0, 0],
    ['four are delivered', of(4, 0, 0, 6, 0), 4, 0, 0, 0],
    ['two of ten billed came back for good', of(10, 2, 0, 0, 10), 0, 2, 2, 2],
    ['two came back and are to be replaced', of(10, 2, 2, 2, 10), 0, 0, 0, 2],
    ['they are to be replaced, and the order is closed', of(10, 2, 2, 0, 10), 0, 2, 2, 2],
    ['the supplier billed all before the last three came', of(7, 0, 0, 3, 10), 0, 3, 0, 3],
  ])('when %s', (_, line, to_bill_quantity, soldCredit, boughtCredit, not_here_quantity) => {
    expect(toBillOn({ sales_order: 'o', ...line })).toEqual({ to_bill_quantity, to_credit_quantity: soldCredit });
    expect(toBillOn({ purchase_order: 'o', ...line })).toEqual({ to_bill_quantity, to_credit_quantity: boughtCredit, not_here_quantity });
  });

  it('counts goods without an order only when they are posted, traded, and somebody\'s', () => {
    const line = { base_quantity: 5, billed_quantity: 2 };
    const to = (movement: Row) => plainToBill(line, movement).to_bill_quantity;
    expect(to({ status: 'posted', reason: 'sale', customer: 'c' })).toBe(3);
    expect(to({ status: 'posted', reason: 'purchase', supplier: 's' })).toBe(3);
    expect(to({ status: 'posted', reason: 'sale', customer: null })).toBe(0);
    expect(to({ status: 'reversed', reason: 'sale', customer: 'c' })).toBe(0);
    expect(to({ status: 'posted', reason: 'sample', customer: 'c' })).toBe(0);
  });

  it('counts what a supplier billed of a movement that was reversed since as not here', () => {
    const notHere = (movement: Row) => plainToBill({ base_quantity: 5, billed_quantity: 2 }, movement).not_here_quantity;
    expect(notHere({ status: 'posted', reason: 'purchase', supplier: 's' })).toBe(0);
    expect(notHere({ status: 'reversed', reason: 'purchase', supplier: 's' })).toBe(2);
    expect(notHere({ status: 'reversed', reason: 'sale', customer: 'c' })).toBe(0);
  });
});
