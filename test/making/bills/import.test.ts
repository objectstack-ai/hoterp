import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS, type Role } from '../../fixtures/stock-company';
import { BILL, LINE, OPERATION, openBench } from './bench';

const CENTER = 'erp_work_center';

/** The three files of bills of materials, and work centers, as src/docs/erp_making_bills.md has them. */
describe('Importing bills of materials', () => {
  let bench: Awaited<ReturnType<typeof openBench>>;
  beforeAll(async () => {
    bench = await openBench();
    for (const code of ['TABLE', 'TRAY']) bench.know(code, (await bench.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
  });
  afterAll(() => bench?.close());

  /** Imports a file as the import wizard does. Answers how many rows were saved, and the refused rows with their reasons. */
  const load = async (object: string, csv: string, as: Role = 'production') => {
    const answer = await bench.call(as, 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` });
    if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
    const { created, updated, results } = answer.data;
    return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
  };
  const saved = (created: number, updated = 0) => ({ created, updated, refused: [] });
  const page = readFileSync(new URL('../../../src/docs/erp_making_bills.md', import.meta.url), 'utf8');
  const [centers, bills, operations, lines] = [...page.matchAll(/```csv\n([^`]*)```/g)].map(([, csv]) => csv);

  it('the templates of the manual load as they stand, in the order of the page, and Activate takes them', async () => {
    // Somebody who sees costs keeps the rate. Production leaves the column out.
    expect((await load(CENTER, centers)).refused).toHaveLength(2);
    const withoutRate = centers.split('\n').map((row) => row.split(',').filter((_, i) => i !== 2).join(',')).join('\n');
    expect(await load(CENTER, withoutRate)).toEqual(saved(2));
    expect(await load(CENTER, withoutRate.replace('Panel Saw', 'Big Saw'))).toEqual(saved(0, 2));
    const [saw] = await bench.rows(CENTER, { code: 'SAW' });
    expect(saw).toMatchObject({ name: 'Big Saw', active: true });

    expect(await load(BILL, bills)).toEqual(saved(2));
    const [table] = await bench.rows(BILL, { item: bench.idOf('TABLE') });
    const [tray] = await bench.rows(BILL, { item: bench.idOf('TRAY') });
    expect(table).toMatchObject({ name: 'TABLE · 1', version: 1, status: 'draft', makes: 2, may_exceed_percent: 5, note: 'Two tables from one board', base_unit: UNITS.piece });

    expect(await load(OPERATION, operations)).toEqual(saved(3));
    // A number that is there is changed, on its own bill of materials only.
    expect(await load(OPERATION, 'Bill of Materials,Number,Minutes\nTABLE · 1,10,25\n')).toEqual(saved(0, 1));
    const steps = await bench.operationsOf(table.id);
    expect(steps.map(({ operation_number, name, minutes, reported, instructions }) => [operation_number, name, minutes, Boolean(reported), instructions ?? null])).toEqual([
      [10, 'Saw', 25, false, 'Grain along the length'], [20, 'Assemble', 30, true, null],
    ]);
    expect(steps[0].work_center).toBe(saw.id);
    expect((await bench.operationsOf(tray.id)).map(({ minutes }) => minutes)).toEqual([40]);

    expect(await load(LINE, lines)).toEqual(saved(3));
    expect((await bench.linesOf(table.id)).map((line) => [line.line_number, bench.codeOf(line.item), line.quantity, line.unit, Number(line.waste_percent), line.how_taken, line.operation ?? null])).toEqual([
      [1, 'BOARD', 1, UNITS.piece, 0, 'when_reported', null], [2, 'SCREW', 0.16, UNITS.box, 5, 'when_reported', steps[1].id],
    ]);
    expect((await bench.linesOf(tray.id))[0]).toMatchObject({ how_taken: 'by_hand', line_number: 1 });

    expect(await bench.pressTicked(BILL, 'erp_activate_bill', [tray.id, table.id], 'production')).toMatchObject({ ok: true, data: { bills: 'TABLE · 1, TRAY · 1' } });
    expect((await bench.linesOf(table.id)).map(({ base_quantity }) => base_quantity)).toEqual([1, 32]);
  });

  it('an operation is found on the bill of materials of its row, though another one has the same name', async () => {
    expect(await load(BILL, 'Product,Makes\nTABLE,1\nTRAY,1\n')).toEqual(saved(2));
    expect(await load(OPERATION, 'Bill of Materials,Number,Name\nTABLE · 2,10,Glue\nTRAY · 2,10,Glue\n')).toEqual(saved(2));
    expect(await load(LINE, 'Bill of Materials,Item,Quantity,Operation\nTABLE · 2,BOARD,1,Glue\nTRAY · 2,BOARD,1,Glue\n')).toEqual(saved(2));
    for (const code of ['TABLE', 'TRAY']) {
      const [{ id }] = await bench.rows(BILL, { item: bench.idOf(code), version: 2 });
      expect((await bench.linesOf(id)).map(({ operation }) => operation)).toEqual([(await bench.operationsOf(id))[0].id]);
    }
  });

  it('a row that breaks a rule is refused with its reason, and the others are saved', async () => {
    const { created, refused } = await load(LINE, 'Bill of Materials,Item,Quantity,Unit\nTABLE · 2,LEG,0.5,\nTABLE · 2,TABLE,1,\nTABLE · 2,LEG,4,\nTABLE · 1,LEG,4,\nTABLE · 9,LEG,4,\n');
    expect(created).toBe(1);
    expect(refused).toEqual([
      [1, expect.stringContaining('LEG is kept in whole numbers, so 0.5 is not possible')],
      [2, expect.stringContaining('TABLE is what this bill of materials makes')],
      [4, expect.any(String)],
      [5, expect.stringContaining('TABLE · 9')],
    ]);
    expect(await load(BILL, 'Product,Makes\nTABLE,0.5\nASSEMBLY,1\n')).toMatchObject({ created: 0, refused: [[1, expect.stringContaining('whole numbers')], [2, expect.stringContaining('service')]] });
  });
});
