import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS, type Role } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';

let room: Awaited<ReturnType<typeof openStockroom>>;
beforeAll(async () => {
  room = await openStockroom();
});
afterAll(() => room?.close());

/** Imports the text of a CSV file as the import wizard does. Answers how many rows were saved, and the refused rows with their reasons. */
const load = async (as: Role, object: string, csv: string, how: Record<string, unknown> = { mappingName: `${object}_spreadsheet` }) => {
  const answer = await room.call(as, 'POST', `/data/${object}/import`, { format: 'csv', csv, ...how });
  if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
  const { created, updated, results } = answer.data;
  return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
};
const only = async (object: string, where: Record<string, unknown>) => {
  const found = await room.rows(object, where);
  expect(found).toHaveLength(1);
  return found[0];
};

describe('The templates of the manual page', () => {
  const page = readFileSync(new URL('../../src/docs/erp_setup_import.md', import.meta.url), 'utf8');
  const templates = [...page.matchAll(/```csv\n([^`]*)```/g)].map(([, csv]) => csv);
  const saved = (created: number) => ({ created, updated: 0, refused: [] });

  it('load as they stand, in the order of the page', async () => {
    const [groups, items, units, warehouses, shelves, partners, batches, lines] = templates;
    expect(await load('masterData', 'erp_item_group', groups, { mapping: { Name: 'name', 'Belongs To': 'parent_group' } })).toEqual(saved(2));
    const hardware = await only('erp_item_group', { name: 'Hardware' });
    expect(await only('erp_item_group', { name: 'Screws' })).toMatchObject({ parent_group: hardware.id });

    expect(await load('masterData', 'erp_item', items)).toEqual(saved(2));
    expect(await only('erp_item', { code: 'SCREW-5X50' })).toMatchObject({ base_unit: UNITS.piece, decimals: 0, batch_tracked: false, active: true });
    const glue = await only('erp_item', { code: 'GLUE-PVA' });
    expect(glue).toMatchObject({ base_unit: UNITS.kilogram, decimals: 3, batch_tracked: true });

    expect(await load('masterData', 'erp_item_unit', units)).toEqual(saved(2));
    expect(await only('erp_item_unit', { item: glue.id })).toMatchObject({ unit: 'XBO', base_units_per_unit: 0.75 });

    // The company of the tests has a MAIN and another keeper.
    expect(await load('masterData', 'erp_warehouse', warehouses.replace('MAIN', 'STORE').replace('keeper@', 'manager@'))).toEqual(saved(1));
    const [manager] = await room.rows('sys_user', { email: 'manager@example.com' });
    const address = { street: '1 Mill Road', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' };
    const store = await only('erp_warehouse', { code: 'STORE' });
    expect(store).toMatchObject({ keeper: manager.id, address });

    // Rule 381 of docs/stages/07/design.md: a shelf is named by its warehouse and its code.
    expect(await load('masterData', 'erp_shelf', shelves!.replaceAll('MAIN', 'STORE'))).toEqual(saved(3));
    expect((await room.rows('erp_shelf', { warehouse: store.id })).map(({ path }) => path).sort()).toEqual(['A', 'A / A-01', 'A / A-02']);
    expect(await load('masterData', 'erp_shelf', 'Warehouse,Code,Walk Number\nSTORE,A-01,7\n')).toEqual({ created: 0, updated: 1, refused: [] });

    for (const object of ['erp_customer', 'erp_supplier']) {
      expect(await load('masterData', object, partners)).toEqual(saved(1));
      const billing_address = { ...address, street: '5 Hill Street' };
      expect(await only(object, { code: 'P-1' })).toMatchObject({ name: 'Willow Office Supplies', currency: 'USD', billing_address, delivery_address: null });
    }

    // The wizard finds these columns by the names of the fields.
    const mapping = { Item: 'item', 'Batch Number': 'batch_number', 'Expires On': 'expires_on', 'Made On': 'made_on', "Supplier's Batch Number": 'supplier_batch_number' };
    expect(await load('masterData', 'erp_batch', batches, { mapping })).toEqual(saved(1));
    expect(String((await only('erp_batch', { batch_number: 'L-2041' })).expires_on)).toMatch(/^2027-03-31/);

    const receipt = await room.create('manager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: store.id });
    expect(await load('manager', 'erp_stock_movement_line', lines.replaceAll('SM-000001', receipt.movement_number))).toEqual(saved(2));
    expect((await room.post(receipt.id, 'manager')).ok).toBe(true);
    const onHand = await room.rows('erp_stock_balance', { warehouse: store.id });
    // 12.5 kg, and 30 boxes of 200. The glue has its lock row besides, at zero and without a batch.
    expect(onHand.filter(({ item, batch }) => batch || item !== glue.id).map(({ on_hand }) => Number(on_hand)).sort((a, b) => a - b)).toEqual([12.5, 6000]);
  });
});

describe('A unit cost that a clerk may not enter', () => {
  it.each([
    ['en', 'You do not have permission to edit one or more of the fields you changed'],
    ['zh-CN', '您无权编辑所修改的部分字段'],
  ])('is refused in the words that the manual quotes, in %s, and the rows without one are saved', async (language, words) => {
    const manual = `../../src/docs/erp_setup_import${language === 'en' ? '' : '.zh-Hans'}.md`;
    expect(readFileSync(new URL(manual, import.meta.url), 'utf8')).toContain(words);
    const { id, number } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    const response = await room.stack.raw('/api/v1/data/erp_stock_movement_line/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${room.tokens.clerk}`, 'accept-language': language },
      body: JSON.stringify({ format: 'csv', csv: `Movement,Item,Quantity,Unit Cost\n${number},DESK,1,2.5\n${number},DESK,3,\n`, mappingName: 'erp_stock_movement_line_spreadsheet' }),
    });
    const { results } = ((json) => json.data ?? json)(await response.json());
    expect(results.map((row: any) => row.ok)).toEqual([false, true]);
    expect(results[0].error).toContain(words);
    expect(results[0].error).not.toMatch(/unit_cost|erp_|Security/);
    expect((await room.rows('erp_stock_movement_line', { stock_movement: id })).map(({ quantity }) => Number(quantity))).toEqual([3]);
  });
});

describe('Importing master data', () => {
  it('changes a record whose code is there, and leaves alone what an empty cell or a missing column says nothing about', async () => {
    await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals,Barcode,Active\nHOOK,Coat Hook,piece,0,777,yes\n');
    expect(await load('masterData', 'erp_item', 'Code,Name,Barcode\nHOOK,Brass Coat Hook,\n')).toEqual({ created: 0, updated: 1, refused: [] });
    expect(await only('erp_item', { code: 'HOOK' })).toMatchObject({ name: 'Brass Coat Hook', barcode: '777', active: true, base_unit: UNITS.piece });

    await load('masterData', 'erp_item_unit', 'Item,Unit,Holds (Base Units)\nHOOK,Box,20\n');
    expect(await load('masterData', 'erp_item_unit', 'Item,Unit,Holds (Base Units)\nHOOK,box,25\n')).toEqual({ created: 0, updated: 1, refused: [] });
    // Another unit of the same item is a record of its own.
    expect(await load('masterData', 'erp_item_unit', 'Item,Unit,Holds (Base Units)\nHOOK,case,100\nHOOK,box,30\n')).toEqual({ created: 1, updated: 1, refused: [] });
    const units = await room.rows('erp_item_unit', { item: (await only('erp_item', { code: 'HOOK' })).id });
    expect(units.map(({ base_units_per_unit }) => Number(base_units_per_unit)).sort((a, b) => a - b)).toEqual([30, 100]);
  });

  // Rule 53 of docs/stages/03/design.md: so a new percentage is given to all of them at once, before the old rate is made inactive.
  it('gives items, customers and suppliers a tax rate by its name, and the partners payment terms', async () => {
    const [oldRate, newRate] = await Promise.all([['Standard 19 %', 19], ['Standard 20 %', 20]].map(async ([name, percentage]) => (await room.create('accountsManager', 'erp_tax_rate', { name, percentage })).id));
    for (const object of ['erp_item', 'erp_customer', 'erp_supplier']) {
      const more = object === 'erp_item' ? [',Base Unit,Decimals', ',piece,0'] : ['', ''];
      expect(await load('masterData', object, `Code,Name,Tax Rate${more[0]}\nTAXED,Taxed,Standard 19 %${more[1]}\n`), object).toEqual({ created: 1, updated: 0, refused: [] });
      expect((await only(object, { code: 'TAXED' })).tax_rate).toBe(oldRate);
      expect(await load('masterData', object, 'Code,Tax Rate\nTAXED,Standard 20 %\n'), object).toEqual({ created: 0, updated: 1, refused: [] });
      expect((await only(object, { code: 'TAXED' })).tax_rate).toBe(newRate);
    }
    const { id: terms } = await room.create('accountsManager', 'erp_payment_terms', { name: '30 days', days: 30 });
    for (const object of ['erp_customer', 'erp_supplier']) {
      expect(await load('masterData', object, 'Code,Payment Terms\nTAXED,30 days\n'), object).toEqual({ created: 0, updated: 1, refused: [] });
      expect((await only(object, { code: 'TAXED' })).payment_terms).toBe(terms);
    }
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${oldRate}`, { active: false })).toMatchObject({ ok: true });
    expect((await load('masterData', 'erp_item', 'Code,Tax Rate\nTAXED,Standard 19 %\n')).refused).toEqual([[1, 'Standard 19 % is inactive. Choose another tax rate.']]);
  });

  it('saves codes in capitals, and finds a record only by the code as it is saved', async () => {
    expect(await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals\n lamp ,Lamp,piece,0\n')).toEqual({ created: 1, updated: 0, refused: [] });
    await only('erp_item', { code: 'LAMP' });
    expect(await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals\nlamp,Desk Lamp,piece,0\n')).toEqual({ created: 0, updated: 0, refused: [[1, 'A record with this Code already exists']] });
    expect(await load('masterData', 'erp_item_unit', 'Item,Unit,Holds (Base Units)\nlamp,box,4\n')).toEqual({ created: 0, updated: 0, refused: [[1, expect.stringContaining('lamp')]] });
    expect((await only('erp_item', { code: 'LAMP' })).name).toBe('Lamp');
  });

  it('makes a new item of a row with another code, and leaves the first as it is', async () => {
    await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals\nSTOOL,Stool,piece,0\n');
    expect(await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals\nSTOOL-2,Stool,piece,0\n')).toEqual({ created: 1, updated: 0, refused: [] });
    expect((await room.rows('erp_item', { name: 'Stool' })).map(({ code }) => code).sort()).toEqual(['STOOL', 'STOOL-2']);
  });

  it('takes the workbook that Download template gives, whose required columns have a star', async () => {
    expect(await load('masterData', 'erp_item', 'Code *,Name *,Group,Base Unit *,Decimals *\nVASE,Vase,,piece,0\n')).toEqual({ created: 1, updated: 0, refused: [] });
    expect(await only('erp_item', { code: 'VASE' })).toMatchObject({ name: 'Vase', base_unit: UNITS.piece, decimals: 0 });
  });

  it('refuses a unit it does not know, and names the word', async () => {
    const { created, refused } = await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals\nCART,Cart,wagon,0\n');
    expect([created, refused]).toEqual([0, [[1, expect.stringContaining("'wagon'")]]]);
  });

  it('refuses a batch and an item group that are there already', async () => {
    const batches = [`Item,Batch Number,Expires On\nGLUE,TWICE,2027-03-31\n`, { mapping: { Item: 'item', 'Batch Number': 'batch_number', 'Expires On': 'expires_on' } }] as const;
    const groups = ['Name\nTwice\n', { mapping: { Name: 'name' } }] as const;
    for (const [object, [csv, how]] of [['erp_batch', batches], ['erp_item_group', groups]] as const) {
      expect(await load('masterData', object, csv, how)).toEqual({ created: 1, updated: 0, refused: [] });
      expect(await load('masterData', object, csv, how)).toEqual({ created: 0, updated: 0, refused: [[1, expect.stringContaining('already exists')]] });
    }
  });

  it('refuses a batch of an item that is not kept in batches, and takes the other rows', async () => {
    const mapping = { Item: 'item', 'Batch Number': 'batch_number' };
    expect(await load('masterData', 'erp_batch', 'Item,Batch Number\nDESK,ROWS-1\nGLUE,ROWS-2\n,ROWS-3\n', { mapping })).toEqual({
      created: 1,
      updated: 0,
      refused: [[1, 'DESK is not kept in batches, so it cannot have a batch. Leave the batch out, or correct the item.'], [3, 'Item is required']],
    });
    expect(await room.rows('erp_batch', { batch_number: 'ROWS-1' })).toEqual([]);
    await only('erp_batch', { batch_number: 'ROWS-2' });
  });

  it('takes a unit by its names in capital or small letters, and by its code', async () => {
    const units = { piece: 'H87', Pieces: 'H87', KG: 'KGM', litre: 'LTR', Liters: 'LTR', 'Square Metre': 'MTK', m: 'MTR', 'US gallon': 'GLL', H87: 'H87', h87: 'H87', [UNITS.pail]: UNITS.pail };
    const rows = Object.keys(units).map((unit, i) => `U${i},Unit ${i},${unit},0`);
    expect(await load('masterData', 'erp_item', ['Code,Name,Base Unit,Decimals', ...rows].join('\n'))).toEqual({ created: rows.length, updated: 0, refused: [] });
    for (const [i, code] of Object.values(units).entries()) expect((await only('erp_item', { code: `U${i}` })).base_unit, rows[i]).toBe(code);
  });

  it('holds to the rules of the app, row by row', async () => {
    await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals,Barcode\nTRAY,Tray,piece,0,888\n');
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }]);
    const items = await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals,Barcode\nLID,Lid,piece,0,888\nDESK,Desk,kg,0,\nCUP,Cup,piece,0,889\n');
    expect(items).toMatchObject({ created: 1, updated: 0 });
    expect(items.refused).toEqual([
      [1, 'The barcode 888 already belongs to TRAY.'],
      [2, expect.stringMatching(/^DESK has already moved in stock/)],
    ]);
    expect((await load('masterData', 'erp_item_unit', 'Item,Unit,Holds (Base Units)\nTRAY,piece,1\n')).refused).toEqual([
      [1, 'This is already the base unit of TRAY. Add only the other units it is handled in.'],
    ]);
    expect((await load('clerk', 'erp_item', 'Code,Name,Base Unit,Decimals\nBOWL,Bowl,piece,0\n')).created).toBe(0);
  });
});

describe('Opening stock', () => {
  it('a row whose barcode belongs to another item or unit than it names is refused, and the reason names both', async () => {
    await load('masterData', 'erp_item', 'Code,Name,Base Unit,Decimals,Barcode\nSCR-4X30,Screw,piece,0,4012345000030\nHNG-60,Hinge,piece,0,\nSTL-BAR,Bar Stool,piece,0,\n');
    await load('masterData', 'erp_item_unit', 'Item,Unit,Holds (Base Units),Barcode\nSCR-4X30,box,250,4012345000900\nHNG-60,box,20,4012345000917\n');
    for (const code of ['SCR-4X30', 'HNG-60', 'STL-BAR']) room.know(code, (await only('erp_item', { code })).id);
    const { id, movement_number } = await room.create('manager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: room.idOf('MAIN') });
    const rows = [
      'SCR-4X30,,3,box',
      ',4012345000900,4,',
      'SCR-4X30,4012345000900,8,box',
      ',4012345000030,7,box',
      'SCR-4X30,4012345000030,10,box',
      'STL-BAR,4012345000917,11,box',
      'STL-BAR,4012345000030,12,',
    ].map((row) => `${movement_number},${row}`);
    const both = 'Enter the item and the unit, or only the barcode.';
    expect(await load('manager', 'erp_stock_movement_line', ['Movement,Item,Barcode,Quantity,Unit', ...rows].join('\n'))).toEqual({
      created: 3,
      updated: 0,
      refused: [
        [4, `Line 4: 4012345000030 is SCR-4X30 in piece, but the line says box. ${both}`],
        [5, `Line 4: 4012345000030 is SCR-4X30 in piece, but the line says SCR-4X30 in box. ${both}`],
        [6, `Line 4: 4012345000917 is HNG-60 in box, but the line says STL-BAR in box. ${both}`],
        [7, 'Line 4: 4012345000030 is SCR-4X30, but the line says STL-BAR. Enter the item, or only the barcode.'],
      ],
    });
    const lines = await room.rows('erp_stock_movement_line', { stock_movement: id });
    const saved = lines.sort((a, b) => a.line_number - b.line_number).map((line) => [room.codeOf(line.item), Number(line.quantity), line.unit, Number(line.base_quantity)]);
    expect(saved).toEqual([['SCR-4X30', 3, UNITS.box, 750], ['SCR-4X30', 4, UNITS.box, 1000], ['SCR-4X30', 8, UNITS.box, 2000]]);
  });

  it('a file whose columns are not matched is refused row by row, and the reason says so', async () => {
    const refused = (what: string) =>
      [1, 2].map((row) => [row, `This line has no ${what.toLowerCase()}. If you import a file, its column ${what} is empty in this row, or the columns were not matched: assign them before you start the import.`]);
    const file = 'Document,Product,Code,Lot,Pieces,Per\nSM-1,DESK,,,3,box\nSM-1,DESK,,,4,box\n';
    expect(await load('manager', 'erp_stock_movement_line', file)).toEqual({ created: 0, updated: 0, refused: refused('Movement') });
    // An import of a count has no mapping of its own: the wizard sends the columns that somebody assigned.
    expect(await load('manager', 'erp_stock_count_line', 'Pieces\n3\n4\n', { mapping: { Pieces: 'counted_quantity' } })).toEqual({ created: 0, updated: 0, refused: refused('Count') });
  });

  it('1,200 lines are imported once and posted as three receipts', { timeout: 300_000 }, async () => {
    await room.empty();
    // Every line has a quantity of its own. 100 items take turns, so that the test does not create 1,200 of them.
    const items = Array.from({ length: 100 }, (_, i) => `STOCK-${i}`);
    expect(await load('masterData', 'erp_item', ['Code,Name,Base Unit,Decimals', ...items.map((code) => `${code},${code},piece,0`)].join('\n'))).toMatchObject({ created: 100 });
    for (const code of items) room.know(code, (await only('erp_item', { code })).id);
    const receipts: Record<string, any>[] = [];
    for (let i = 0; i < 3; i++)
      receipts.push(await room.create('manager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: room.idOf('SHOP'), movement_date: day(-1) }));

    const lines = Array.from({ length: 1200 }, (_, i) => `${receipts[Math.floor(i / 500)].movement_number},${items[i % 100]},${i + 1},2.5`);
    expect(await load('manager', 'erp_stock_movement_line', ['Movement,Item,Quantity,Unit Cost', ...lines].join('\n'))).toEqual({ created: 1200, updated: 0, refused: [] });
    for (const { id } of receipts) expect(await room.post(id, 'manager')).toMatchObject({ ok: true });

    const counts: number[] = [];
    for (const { id } of receipts) counts.push((await room.rows('erp_stock_ledger', { source_record: id })).length);
    expect(counts).toEqual([500, 500, 200]);
    // STOCK-0 is on lines 1, 101, … 1101: twelve lines, 12 × 1 + 100 × (0 + 1 + … + 11) = 6,612. Every next item has 12 more.
    const onHand = await room.onHand();
    expect(items.map((code) => onHand[`${code} SHOP`])).toEqual(items.map((_, i) => 6612 + 12 * i));
    await room.addsUp();
  });
});
