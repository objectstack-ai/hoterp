import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { withoutShelves } from '../../../src/data/shelves/shelves';
import { day } from '../../fixtures/stock-company';
import { confirming } from '../confirming/acts';
import { goods } from '../goods/acts';
import { openOrderroom } from '../orderroom';
import { returning } from './acts';

/** The order of the demo company whose goods came back in part is data. Here it is seen that it is what the buttons write, and that they can go on with it. */
describe('The return of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  const open = async () => {
    // It was before the shelves, so the handles did not lie on one yet.
    const room = await openOrderroom({ ...config, data: [staff, ...withoutShelves(config.data!)] } as typeof config);
    const { moved, ...acts } = goods(room);
    for (const [object, code] of [['erp_item', 'code'], ['erp_warehouse', 'code'], ['erp_customer', 'code'], ['erp_supplier', 'code'], ['erp_batch', 'batch_number']])
      for (const row of await room.rows(object)) room.know(row[code], row.id);
    return { ...room, ...confirming(room), ...acts, ...returning({ ...room, ...acts }) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  const [SALES, PURCHASE, RECEIPT, DELIVERY, RETURN] = ['so', 'po', 'pr', 'dl', 'rt'].map((kind) => ({ id: `maple_lane_${kind}_handles` }));

  /** What is stored of one such story, without what differs between two of them: ids, numbers, and who did it when. */
  const stored = async (documents: { id: string }[]) => {
    const objects = ['erp_sales_order', 'erp_purchase_order', 'erp_purchase_receipt', 'erp_delivery', 'erp_delivery'];
    const mine = new Map<string, string>();
    const rows: Record<string, any>[] = [];
    for (const [i, { id }] of documents.entries()) {
      mine.set(id, `document ${i}`);
      const lines = await room.rows(`${objects[i]}_line`, { [objects[i].slice(4)]: id });
      for (const line of lines) mine.set(line.id, `line of ${i}`);
      rows.push((await room.rows(objects[i], { id }))[0], ...lines, ...(await room.rows('erp_stock_ledger', { source_record: id })));
    }
    const differs = /^(id|name|.*_number|(created|updated|posted|first_confirmed)_(at|by)|posted_by|owner_id|note|went_on_version|.*search.*|__.*)$/;
    return rows.map((row) => Object.fromEntries(Object.entries(row)
      .filter(([field, value]) => value != null && (field === 'line_number' || field === 'source_line_number' || !differs.test(field)))
      .map(([field, value]) => [field, mine.get(value) ?? (/_(date|on)$/.test(field) ? String(value).slice(0, 10) : value)])));
  };

  it('adds up, with its stock in the warehouse Returns', async () => {
    await room.ordersAddUp();
    await room.addsUp();
    expect((await room.onHand())['HDL-128 RETURNS']).toBe(4);
    for (const { source_record, source_object, source_document_number } of (await room.ledger()).filter(({ source_record }) => /_handles$/.test(source_record))) {
      const [document] = await room.rows(source_object, { id: source_record });
      expect(document.delivery_number ?? document.receipt_number).toBe(source_document_number);
    }
  });

  it('is what the buttons write', async () => {
    const line = { item: 'HDL-128', warehouse: 'WORKSHOP' };
    const [customer, supplier] = [room.idOf('C-2001'), room.idOf('S-1004')];
    const order = { order_date: day(-14), warehouse: room.idOf('WORKSHOP') };
    const sales = await room.confirmed('sales', { ...order, customer, with: 'C-2001', lines: [{ ...line, quantity: 50, price: 8.9, promised_on: day(-7) } as any] });
    const purchase = await room.confirmed('purchase', {
      ...order, supplier, with: 'S-1004', lines: [{ ...line, quantity: 2, unit: 'XBX', price: 98.75, expected_on: day(-10), sales_order_line: sales.lines[0] } as any],
    });
    const receipt = await room.received({ with: 'S-1004', warehouse: 'WORKSHOP', date: day(-10), lines: [{ for: purchase.lines[0], quantity: 2, unit: 'XBX' }] });
    const delivery = await room.delivered({ with: 'C-2001', warehouse: 'WORKSHOP', date: day(-9), lines: [{ for: sales.lines[0], quantity: 50 }] });
    const back = await room.cameBack('sales', delivery, { ...room.some(delivery, 4, true), warehouse: 'RETURNS', date: day(-4) });
    // The job of rule 43 has given the replacement what was free since. Here the button does it.
    await room.did('sales', 'reserve', sales);
    expect(await stored([SALES, PURCHASE, RECEIPT, DELIVERY, RETURN])).toEqual(await stored([sales, purchase, receipt, delivery, back]));
    for (const [side, document] of [['sales', back], ['sales', delivery], ['purchase', receipt]] as const) await room.reversed(side, document);
  });

  it('can be reversed from its end, and then the stock is as if it had not been', async () => {
    const workshop = (await room.onHand())['HDL-128 WORKSHOP'];
    expect(await room.reverseGoods('sales', DELIVERY)).toMatchObject({ ok: false, code: 'HAS_RETURN' });
    for (const [side, document] of [['sales', RETURN], ['sales', DELIVERY], ['purchase', RECEIPT]] as const) await room.reversed(side, document);
    const onHand = await room.onHand();
    expect(onHand['HDL-128 RETURNS']).toBeUndefined();
    expect(onHand['HDL-128 WORKSHOP']).toBe(workshop);
    await room.ordersAddUp();
    await room.addsUp();
  });
});
