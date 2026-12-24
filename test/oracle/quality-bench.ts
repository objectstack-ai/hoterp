/** Short ways to inspect, hold and decide, for the tests of the model. Items, plans and suppliers are those of docs/stages/06-quality/examples.md. */
import { expect } from 'vitest';
import { begin, holds, issue, model, move, next, OK, T } from './bench';
import { createWorkshop, type Plan } from './maintenance';
import type { Answer, Deciding, Decision, GoodsHere, InspectionPlan, Model, Movement, QualityPerson } from './model';
import { recipe, toMake, without } from './making-bench';
import type { PermissionSet } from './roles';

export const person = (user: string, ...sets: PermissionSet[]): QualityPerson => ({ user, sets });
export const INSPECTOR = person('Ivo', 'inspector');
export const ANA = person('Ana', 'quality manager');
export const CLERK = person('Marcus', 'clerk');
export const MILL = { partner: 'BOARD MILL' };
export const QUICK = { partner: 'QUICK BOARDS' };

export const THICKNESS = { what: 'Thickness', kind: 'measured', unit: 'millimetre', lowest: '17.8', highest: '18.2', pieces: 3 } as const;
export const PANEL_PLAN: InspectionPlan = { id: 'PANEL', percent: 10, atLeast: 5, responsible: 'Ana', checks: [{ what: 'Surface', kind: 'yes or no' }, THICKNESS] };
export const ok = (answer: Answer) => {
  expect(answer).toMatchObject(OK);
  return answer as Extract<Answer, { ok: true }>;
};

/** The items, plans and suppliers of the examples, on a model that has the usual warehouses. */
export const furnishQuality = (on: Pick<Model, 'saveItem' | 'saveSupplier' | 'quality'>) => {
  for (const code of ['PANEL', 'LEG', 'TOP']) expect(on.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
  expect(on.saveItem({ code: 'PAINT', unit: 'litre', decimals: 3, batches: true, shelfLife: 90 })).toEqual(OK);
  for (const code of ['BOARD MILL', 'QUICK BOARDS']) expect(on.saveSupplier({ code })).toEqual(OK);
  expect(on.quality.savePlan(PANEL_PLAN)).toEqual(OK);
  expect(on.quality.savePlan({ id: 'LOOK', responsible: 'Ana' })).toEqual(OK);
  for (const [item, plans] of [
    ['PANEL', { received: 'PANEL' }], ['OIL', { received: 'LOOK' }], ['GLUE', { received: 'LOOK' }], ['DESK', { returned: 'LOOK' }], ['PAINT', { made: 'LOOK' }],
  ] as const) expect(on.quality.setItemPlans(item, plans)).toEqual(OK);
  expect(on.quality.trust('PANEL', 'QUICK BOARDS')).toEqual(OK);
};
export const beginQuality = () => {
  begin();
  furnishQuality(model);
};

type Stocked = [item: string, quantity: number, batch?: string];
/** "MAIN holds": usable stock. */
export const has = (lines: Stocked[], rest: Partial<Movement> = {}) => holds(lines, { reason: 'opening stock', ...rest });
/** "A receipt of": from Board Mill, without an order. Gives the inspections that it made. */
export const came = (lines: Stocked[], rest: Partial<Movement> = {}) => ok(move('receipt', lines, { reason: 'purchase', ...MILL, ...rest })).inspections ?? [];
/** One receipt line that is inspected. Gives its inspection. */
export const arrives = (item: string, quantity: number, rest: Partial<Movement> = {}, batch?: string) => {
  const made = came([[item, quantity, batch]], rest);
  expect(made).toHaveLength(1);
  return made[0];
};
export const own = (lines: Stocked[]) => issue(lines, 'own use');

/** Starts an inspection and fills in its rows: everything is OK, or the first row is not. */
export const fill = (id: string, isOk = true, by = INSPECTOR) => {
  if (model.quality.inspection(id).status === 'open') ok(model.quality.start(id, by));
  for (const { row, kind, result } of model.quality.inspection(id).rows) {
    if (result !== null) continue;
    const isBad = row === 1 && !isOk;
    const given = kind === 'measured' ? { value: isBad ? 0 : 18 } : { result: isBad ? 'not OK' as const : 'OK' as const };
    expect(model.quality.fillRow(id, row, { ...given, ...(isBad ? { note: 'not as it should be' } : {}) }, by)).toEqual(OK);
  }
};
/** "Finish with n rejected", for the reason *material*. Gives the answer. */
export const finish = (id: string, rejected: number | string = 0, by = INSPECTOR) => {
  fill(id, Number(rejected) === 0, by);
  return model.quality.finish(id, Number(rejected) === 0 ? {} : { rejected, reason: 'material', what: 'scratched' }, by);
};
/** Finishes with something rejected, and gives the hold. */
export const reject = (id: string, rejected: number | string, by = INSPECTOR) => ok(finish(id, rejected, by)).hold!;
export const pass = (id: string) => expect(finish(id)).toEqual(OK);

export const decide = (hold: string, decision: Decision, quantity?: Deciding['quantity'], rest: Deciding = {}, by = ANA) =>
  model.quality.decide(hold, decision, { quantity, ...(decision === 'Use as Is' ? { note: 'good enough' } : {}), ...rest }, by);
export const putAside = (item: string, quantity: number, by = CLERK, batch?: string) =>
  model.quality.holdGoods({ item, warehouse: 'MAIN', batch, quantity }, { reason: 'other', what: 'broken' }, by);
export const lookAt = (goods: Omit<GoodsHere, 'warehouse'>, plan = 'LOOK', by = INSPECTOR) => model.quality.inspectGoods({ warehouse: 'MAIN', ...goods }, plan, by);
export const undoMovement = (id: string) => model.reverse(id, `${id} reversed ${next()}`);

/** A workshop with two machines of which only CAL-1 has a plan, next due on that day, and an inspection of 100 PANEL that asks for a device. */
export const withCaliper = (due: string) => {
  let clock = Date.parse(`${T()}T12:00:00Z`);
  const workshop = createWorkshop({ now: () => (clock += 1000) });
  for (const code of ['CAL-1', 'CAL-2']) expect(workshop.saveEquipment({ code, responsible: 'Dana' })).toEqual(OK);
  const yearly = (more: Partial<Plan> = {}) => expect(workshop.savePlan({
    id: 'yearly', equipment: 'CAL-1', name: 'Calibrate', every: 1, unit: 'years', countedFrom: 'when it was done', firstDue: due, certificate: true, ...more,
  })).toEqual(OK);
  yearly();
  expect(workshop.checkMaintenance()).toMatchObject({ made: ['J000001'] });
  for (const code of ['DESK', 'OIL', 'GLUE']) expect(workshop.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
  expect(workshop.saveWarehouse('MAIN')).toEqual(OK);
  furnishQuality(workshop);
  ok(workshop.quality.savePlan({ ...PANEL_PLAN, checks: [{ ...THICKNESS, device: true }] }));
  expect(workshop.save({ id: 'R', type: 'receipt', reason: 'purchase', ...MILL, to: 'MAIN', lines: [{ item: 'PANEL', quantity: 100 }] })).toEqual(OK);
  expect(workshop.post('R')).toEqual({ ok: true, inspections: ['IN-000001'] });
  ok(workshop.quality.start('IN-000001', INSPECTOR));
  const measure = (device?: string) => workshop.quality.fillRow('IN-000001', 1, { value: 18, device }, INSPECTOR);
  return { workshop, measure, yearly };
};

/** On hand, waiting, held and usable here of one batch in a warehouse. */
export const now = (item = 'PANEL', warehouse = 'MAIN', batch: string | null = null) => {
  const row = model.inStock().find((one) => one.item === item && one.warehouse === warehouse && one.batch === batch);
  return row ? [row.onHand, row.waiting, row.held, row.usable] : ['0', '0', '0', '0'];
};
export const left = (hold: string) => model.quality.hold(hold).left;
export const statusOf = (id: string) => (id.startsWith('IN') ? model.quality.inspection(id) : model.quality.hold(id)).status;
export const lastDocument = () => model.movements().at(-1)!;

// ---- The workshop ----

/** The bill of DESK, and a full warehouse. */
export const beginWorkshop = (inspected: 'Assemble' | 'DESK' | null) => {
  beginQuality();
  recipe('DESK 1', 'DESK', [{ item: 'TOP', quantity: 1 }, { item: 'LEG', quantity: 4 }], {
    operations: [{ number: 10, name: 'Assemble', reported: true, ...(inspected === 'Assemble' ? { plan: 'LOOK' } : {}) }, { number: 20, name: 'Pack', reported: true }],
  });
  if (inspected === 'DESK') ok(model.quality.setItemPlans('DESK', { made: 'LOOK', returned: 'LOOK' }));
  has([['TOP', 1000], ['LEG', 1000]]);
};
export const paintBill = () => recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: 60 }], { makes: 100 });
export { T, toMake, without };
