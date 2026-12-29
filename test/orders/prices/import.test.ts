import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';

let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom();
});
afterAll(() => room?.close());

/** Imports the text of a CSV file as the import wizard does. Answers how many rows were saved, and the refused rows with their reasons. */
const load = async (as: 'masterData' | 'purchasing', object: string, csv: string) => {
  const answer = await room.call(as, 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` });
  if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
  const { created, updated, results } = answer.data;
  return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
};
describe('The templates of the manual', () => {
  it('load as they stand', async () => {
    const templateOf = (page: string) => /```csv\n([^`]*)```/.exec(readFileSync(new URL(`../../../src/docs/${page}.md`, import.meta.url), 'utf8'))![1];
    const [prices, offers, addresses] = ['erp_sales_prices', 'erp_purchasing_prices', 'erp_sales_orders'].map(templateOf);
    const screw = await room.create('masterData', 'erp_item', { code: 'SCREW-5X50', name: 'Wood Screw', base_unit: UNITS.piece, decimals: 0 });
    await room.create('masterData', 'erp_item_unit', { item: screw.id, unit: UNITS.box, base_units_per_unit: 200 });
    for (const object of ['erp_customer', 'erp_supplier']) room.know(`P-1 ${object}`, (await room.create('masterData', object, { code: 'P-1', name: 'Willow' })).id);

    expect(await load('masterData', 'erp_sales_price', prices)).toEqual({ created: 2, updated: 0, refused: [] });
    const saved = (await room.rows('erp_sales_price')).sort((a, b) => Number(a.price) - Number(b.price));
    expect(saved).toMatchObject([
      { item: screw.id, item_code: 'SCREW-5X50', unit: UNITS.piece, customer_key: '-', price: 0.05 },
      { item: screw.id, unit: UNITS.box, customer: room.idOf('P-1 erp_customer'), customer_key: room.idOf('P-1 erp_customer'), price: 8.8 },
    ]);
    expect(await load('purchasing', 'erp_supplier_item', offers)).toEqual({ created: 1, updated: 0, refused: [] });
    expect(await room.rows('erp_supplier_item')).toMatchObject([{ item_code: 'SCREW-5X50', supplier_code: 'WS-550', unit: UNITS.box, price: 4.2 }]);
    expect(await load('masterData', 'erp_customer_address', addresses)).toEqual({ created: 1, updated: 0, refused: [] });
    const address = { street: '4 Quarry Road', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' };
    expect(await room.rows('erp_customer_address')).toMatchObject([{ customer: room.idOf('P-1 erp_customer'), name: 'Building Site 4', active: true, address }]);

    // The same files with other prices.
    expect(await load('purchasing', 'erp_supplier_item', offers.replace('4.20', '4.35'))).toEqual({ created: 0, updated: 1, refused: [] });
    expect(await load('masterData', 'erp_sales_price', prices.replace('8.80', '8.90').replace('0.05', '0.06'))).toEqual({ created: 0, updated: 1, refused: [[1, expect.stringMatching(/^A record with the same .* already exists$/)]] });
    expect((await room.rows('erp_sales_price')).map(({ price }) => Number(price)).sort()).toEqual([0.05, 8.9]);
    expect(await room.rows('erp_supplier_item')).toMatchObject([{ price: 4.35 }]);
  });
});

it('a price for a unit that the item does not have is refused, and the reason names the units', async () => {
  const csv = 'Item,Unit,Currency,Customer,Valid From,Price\nDESK,box,USD,,2027-01-01,180\nDESK,piece,USD,,2027-01-01,180\n';
  expect(await load('masterData', 'erp_sales_price', csv)).toEqual({ created: 1, updated: 0, refused: [[1, expect.stringContaining('choose one of these: piece.')]] });
});

it('a unit that the company added itself is written in a file with its name or its code', async () => {
  const csv = 'Item,Unit,Currency,Customer,Valid From,Price\nOIL,Can,USD,,2027-03-01,90\nOIL,CAN_OIL,USD,,2027-03-02,91\n';
  expect(await load('masterData', 'erp_sales_price', csv)).toEqual({ created: 2, updated: 0, refused: [] });
  expect((await room.rows('erp_sales_price', { item: room.idOf('OIL') })).map(({ unit }) => unit)).toEqual([UNITS.can, UNITS.can]);
});

it('items bring their kind, their supplier and how much more may come and go', async () => {
  const csv = 'Code,Name,Base Unit,Decimals,Kind,Preferred Supplier,May Exceed the Order By,May Be Delivered Above the Order By\nWASH,Washing,hour,2,Service,MILL,,\nROPE,Rope,metre,2,,PAINTCO,2.5,1.25\n';
  expect(await load('masterData', 'erp_item', csv)).toEqual({ created: 2, updated: 0, refused: [] });
  expect(await room.rows('erp_item', { code: 'WASH' })).toMatchObject([{ kind: 'service', base_unit: UNITS.hour, preferred_supplier: room.idOf('MILL') }]);
  expect(await room.rows('erp_item', { code: 'ROPE' })).toMatchObject([{ kind: 'stock', preferred_supplier: room.idOf('PAINTCO'), may_exceed_percent: 2.5, may_be_delivered_above_percent: 1.25 }]);
});
