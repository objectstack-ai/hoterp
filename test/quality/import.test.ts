import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { UNITS, type Role } from '../fixtures/stock-company';
import { openInspectionRoom } from './inspection-room';

let room: Awaited<ReturnType<typeof openInspectionRoom>>;
beforeAll(async () => {
  room = await openInspectionRoom();
});
afterAll(() => room?.close());

/** Imports the text of a CSV file as the import wizard does. */
const load = async (object: string, mappingName: string, csv: string, by: Role = 'qualityManager') => {
  const answer = await room.call(by, 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName });
  if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
  const { created, updated, results } = answer.data;
  return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
};

it('the templates of the manual page load as they stand, for a quality manager', async () => {
  const page = readFileSync(new URL('../../src/docs/erp_quality_plans.md', import.meta.url), 'utf8');
  const [plans, checks, items] = [...page.matchAll(/```csv\n([^`]*)```/g)].map(([, csv]) => csv);
  const [{ id: responsible, name }] = await room.rows('sys_user', { id: room.people.Ana });
  const { id: screw } = await room.create('masterData', 'erp_item', { code: 'SCREW-5X50', name: 'Wood Screw', base_unit: UNITS.piece, decimals: 0 });

  const named = plans.replace('Ada Brook', name);
  expect(await load('erp_inspection_plan', 'erp_inspection_plan_spreadsheet', named)).toEqual({ created: 1, updated: 0, refused: [] });
  const saved = { name: 'Panels, Surface and Thickness' };
  const [plan] = await room.rows('erp_inspection_plan', saved);
  expect(plan).toMatchObject({ responsible, look_at_percent: 10, look_at_least: 5, instructions: 'Take them from different places in the stack.', active: true });

  expect(await load('erp_inspection_plan_check', 'erp_inspection_plan_check_spreadsheet', checks)).toEqual({ created: 2, updated: 0, refused: [] });
  expect(await room.checksOf('erp_inspection_plan', plan.id)).toMatchObject([
    { what: 'Surface', kind: 'yes_or_no', device_needed: false, how_to: 'Hold the panel against the light.' },
    { what: 'Thickness', kind: 'measured', unit: 'mm', lowest: 17.8, highest: 18.2, pieces: 3, device_needed: true },
  ]);

  // A quality manager may fill in the plans of an item and nothing else of it, and that is enough for this file. The Console shows Import on the list of items only to whoever may add
  // items, which is why the manual page asks for a Master Data Keeper as well.
  expect(await load('erp_item', 'erp_item_inspection_spreadsheet', items)).toEqual({ created: 0, updated: 1, refused: [] });
  expect(await room.rows('erp_item', { id: screw })).toMatchObject([{ name: 'Wood Screw', inspect_when_received: plan.id, inspect_when_returned: null }]);

  // Again: the plan is changed and not doubled, and an item that is not there is refused.
  expect(await load('erp_inspection_plan', 'erp_inspection_plan_spreadsheet', named.replace(',10,', ',20,'))).toEqual({ created: 0, updated: 1, refused: [] });
  expect(await room.rows('erp_inspection_plan', saved)).toMatchObject([{ id: plan.id, look_at_percent: 20 }]);
  expect(await load('erp_item', 'erp_item_inspection_spreadsheet', items.replace(/,\n$/, ',"Panels, Surface and Thickness"\n'))).toEqual({ created: 0, updated: 1, refused: [] });
  expect(await room.rows('erp_item', { id: screw })).toMatchObject([{ inspect_when_received: plan.id, inspect_when_made: plan.id }]);
  expect(await load('erp_item', 'erp_item_inspection_spreadsheet', items.replace('SCREW-5X50', 'NO-SUCH'))).toMatchObject({ created: 0, updated: 0 });
  expect(await room.rows('erp_item', { code: 'NO-SUCH' })).toEqual([]);
});

// The template of src/docs/erp_making_bills.md, with a plan in its column (test/making/bills/import.test.ts loads it as it stands).
it('the operations of a bill are imported with the names of their plans, and one with an inactive plan is refused', async () => {
  const { id: bill, name } = await room.create('production', 'erp_bill_of_materials', { item: room.idOf('DESK'), makes: 1 });
  await room.plan({ name: 'Look, Twice', checks: [] });
  await room.plan({ name: 'Once', checks: [], active: false });
  const csv = `Bill of Materials,Number,Name,Work Center,Setup Minutes,Minutes,Reported,Inspection Plan,Instructions\n${name},10,Saw,,,,no,"Look, Twice",\n${name},20,Pack,,,,yes,Once,\n`;
  expect(await load('erp_bill_of_materials_operation', 'erp_bill_of_materials_operation_spreadsheet', csv, 'production')).toEqual({
    created: 1, updated: 0, refused: [[2, expect.stringContaining('The inspection plan Once is inactive.')]],
  });
  const [{ id: plan }] = await room.rows('erp_inspection_plan', { name: 'Look, Twice' });
  expect(await room.rows('erp_bill_of_materials_operation', { bill })).toMatchObject([{ name: 'Saw', plan, reported: false }]);
});
