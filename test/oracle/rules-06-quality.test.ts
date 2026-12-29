/** Points of rules 201 to 220 that no worked example reaches, on the model. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, countOf, deliver, draftOf, line, model, move, moveTo, next, OK, onDay, onHand, receive, refusedBy, reserved, sendBack, sold, T, takeBack } from './bench';
import { bringBack, change, did, issueFor, material, recipe, reopen, step, stock, toMake, undo, without } from './making-bench';
import type { Model } from './model';
import { beginOutside, COAT, coating, FRAME_LINES, FRAME_STEPS, OAK, PACK, pieces, receiveWork, sent, usualOrder, WELD } from './outside-bench';
import { beginPlanning, needs, run, suggested } from './planning-bench';
import { brokenInQuality, qualityBooksOf, type QualityBooks } from './quality-holds';
import {
  ANA, arrives, beginQuality, beginWorkshop, came, CLERK, decide, fill, finish, has, INSPECTOR, left, lookAt, MILL, now, ok, own, paintBill, PANEL_PLAN, pass, person, putAside, QUICK,
  reject, statusOf, THICKNESS, undoMovement, withCaliper,
} from './quality-bench';

beforeEach(beginQuality);

const LOT = (number: string, more = {}) => ok(model.saveBatch({ item: 'GLUE', number, ...more }));

describe('plans, rule 201', () => {
  const save = (more: object) => model.quality.savePlan({ id: 'NEW', responsible: 'Ana', ...more });

  it('the percentage, at least and the pieces have their limits', () => {
    for (const percent of [0, 100, '12.25']) expect(save({ percent })).toEqual(OK);
    for (const percent of [-1, '100.01', '1.125']) expect(save({ percent })).toEqual(refusedBy(201));
    for (const atLeast of [-1, 1.5]) expect(save({ atLeast })).toEqual(refusedBy(201));
    for (const pieces of [0, 21, 1.5]) expect(save({ checks: [{ ...THICKNESS, pieces }] })).toEqual(refusedBy(201));
    expect(save({ checks: [{ ...THICKNESS, lowest: '0.000001' }] })).toEqual(refusedBy(201));
    expect(save({ checks: [{ ...THICKNESS, lowest: '-5', highest: undefined }] })).toEqual(OK);
    expect(save({ checks: [{ ...THICKNESS, lowest: 18, highest: 18 }] })).toEqual(OK);
    expect(save({ responsible: '' })).toEqual(refusedBy(201));
  });

  it('how much to look at', () => {
    ok(save({ percent: 0 }));
    expect(model.quality.toLookAt('NEW', 40)).toBe('0');
    ok(save({ percent: 100 }));
    expect(['0.4', 40].map((quantity) => model.quality.toLookAt('NEW', quantity))).toEqual(['0.4', '40']);
    ok(save({ percent: '12.5' }));
    expect([8, '8.001', '0.5'].map((quantity) => model.quality.toLookAt('NEW', quantity))).toEqual(['1', '2', '0.5']);
  });

  it('a plan that a bill or a work order names stays active, and one that anything names stays', () => {
    ok(save({}));
    const operations = [{ number: 10, plan: 'NEW' }];
    const bill = (id: string) => ok(model.making.saveBill({ id, item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4 }], operations }));
    bill('B1');
    expect(save({ active: false })).toEqual(refusedBy(201));
    ok(model.making.activate('B1'));
    toMake('A', 1);
    ok(model.making.saveBill({ id: 'B2', item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4 }] }));
    ok(model.making.activate('B2'));
    expect(save({ active: false })).toEqual(refusedBy(201));
    reopen('A');
    expect(save({ active: false })).toEqual(refusedBy(201));
    ok(model.making.release('A'));
    ok(model.making.cancel('A'));
    expect(save({ active: false })).toEqual(OK);
    expect(model.quality.deletePlan('NEW')).toEqual(refusedBy(201));
    ok(save({ id: 'OTHER' }));
    expect(model.quality.deletePlan('OTHER')).toEqual(OK);
  });

  it('an operation takes only an active plan, and Activate and Release look again', () => {
    ok(save({}));
    const operations = [{ number: 10, plan: 'NEW' }];
    const lines = [{ item: 'LEG', quantity: 4 }];
    const bill = (id: string, plan?: string) => model.making.saveBill({ id, item: 'DESK', makes: 1, lines, operations: [{ number: 10, plan }] });
    for (const id of ['B1', 'B2']) {
      ok(bill(id, id === 'B1' ? 'NEW' : undefined));
      ok(model.making.activate(id));
    }
    ok(model.making.save({ id: 'A', product: 'DESK', quantity: 1, from: 'MAIN', to: 'MAIN', bill: null, operations }));
    expect(save({ active: false })).toEqual(OK);
    expect(model.making.activate('B1')).toEqual(refusedBy(201));
    expect(bill('B3', 'NEW')).toEqual(refusedBy(201));
    ok(model.making.save({ id: 'A', product: 'DESK', quantity: 2, from: 'MAIN', to: 'MAIN', bill: null, operations: [{ line: 1, ...operations[0] }] }));
    expect(model.making.release('A')).toEqual(refusedBy(201));
    has([['LEG', 1]]);
    expect(lookAt({ item: 'LEG', quantity: 1 }, 'NEW')).toEqual(refusedBy(201));
    ok(save({}));
    ok(model.making.release('A'));
  });

  it('only an active plan is chosen for an inspection, a second one included', () => {
    ok(save({ active: false }));
    const id = arrives('PANEL', 10);
    expect(model.quality.choosePlan(id, 'NEW', 'why')).toEqual(refusedBy(201));
    const hold = reject(id, 4);
    expect(decide(hold, 'Inspect Again', 1, { plan: 'NEW' })).toEqual(refusedBy(201));
    ok(model.quality.setItemPlans('PANEL', {}));
    ok(model.quality.savePlan({ ...PANEL_PLAN, active: false }));
    expect(decide(hold, 'Inspect Again', 1)).toEqual(refusedBy(201));
    expect(decide(hold, 'Inspect Again', 1, { plan: 'LOOK' })).toMatchObject(OK);
  });

  it('a plan that an inspection has used is not deleted', () => {
    arrives('PANEL', 5);
    ok(model.quality.setItemPlans('PANEL', {}));
    expect(model.quality.deletePlan('PANEL')).toEqual(refusedBy(201));
    expect(model.quality.savePlan({ ...PANEL_PLAN, active: false })).toEqual(OK);
  });
});

describe('who may do what', () => {
  it('each action asks for its right', () => {
    beginWorkshop('Assemble');
    LOT('L1');
    has([['LEG', 5]]);
    const scrapped = () => {
      ok(did('A', 10, 10));
      const hold = reject(model.quality.inspections().at(-1)!, 4);
      ok(decide(hold, 'Scrap'));
      return hold;
    };
    toMake('A', 10);
    const hold = scrapped();
    const id = arrives('PANEL', 10);
    ok(model.quality.block('GLUE', 'L1', 'why'));
    const { quality } = model;
    const deeds: [string, 'inspector' | 'quality manager', (by: ReturnType<typeof person>) => object][] = [
      ['savePlan', 'quality manager', (by) => quality.savePlan({ id: 'NEW', responsible: 'Ana' }, by)],
      ['deletePlan', 'quality manager', (by) => quality.deletePlan('NEW', by)],
      ['setItemPlans', 'quality manager', (by) => quality.setItemPlans('LEG', { received: 'LOOK' }, by)],
      ['trust', 'quality manager', (by) => quality.trust('LEG', 'BOARD MILL', true, by)],
      ['choosePlan', 'quality manager', (by) => quality.choosePlan(id, 'LOOK', 'why', by)],
      ['takeBack', 'quality manager', (by) => quality.takeBack(hold, 1, by)],
      ['decide', 'quality manager', (by) => quality.decide(hold, 'Scrap', {}, by)],
      ['unblock', 'quality manager', (by) => quality.unblock('GLUE', 'L1', by)],
      ['block', 'quality manager', (by) => quality.block('GLUE', 'L1', 'why', by)],
      ['split', 'inspector', (by) => quality.split(id, 1, by)],
      ['start', 'inspector', (by) => quality.start(id, by)],
      ['finish', 'inspector', (by) => quality.finish(id, {}, by)],
      ['inspectGoods', 'inspector', (by) => quality.inspectGoods({ item: 'LEG', warehouse: 'MAIN', quantity: 1 }, 'LOOK', by)],
    ];
    for (const [name, least, deed] of deeds) {
      const without = least === 'inspector' ? CLERK : INSPECTOR;
      expect([name, deed(without)]).toEqual([name, refusedBy('role')]);
      expect([name, deed(least === 'inspector' ? INSPECTOR : ANA)]).toMatchObject([name, OK]);
    }
  });
});

describe('what is inspected, rules 202 and 203', () => {
  it('a receipt for an order, but not from a supplier who is trusted with the item', () => {
    for (const [id, partner] of [['P', MILL], ['Q', QUICK]] as const) bought(id, [['PANEL', 5], ['LEG', 5]], partner);
    expect(receive([['P', 1, 5], ['P', 2, 5]], MILL)).toEqual({ ok: true, inspections: ['IN-000001'] });
    expect(receive([['Q', 1, 5], ['Q', 2, 5]], QUICK)).toEqual(OK);
    ok(model.quality.trust('PANEL', 'QUICK BOARDS', false));
    expect(came([['PANEL', 1]], QUICK)).toHaveLength(1);
    expect(model.quality.inspection('IN-000001')).toMatchObject({ kind: 'received', partner: 'BOARD MILL', quantity: '5', source: { line: 1 } });
  });

  it('nothing else is inspected by itself', () => {
    ok(model.quality.setItemPlans('DESK', { received: 'LOOK', returned: 'LOOK', made: 'LOOK' }));
    for (const reason of ['made', 'found', 'opening stock', 'brought back', 'other']) expect(move('receipt', [['DESK', 5]], { reason, note: 'why' })).toEqual(OK);
    expect(move('transfer', [['DESK', 2]], { id: 'M' })).toEqual(OK);
    expect(undoMovement('M')).toEqual(OK);
    // A return to a supplier takes goods out, and its reversal brings them back.
    bought('P', [['DESK', 1]], MILL);
    pass(ok(receive([['P', 1, 1]], { ...MILL, id: 'R' })).inspections![0]);
    expect(sendBack('R', [[1, 1]], { id: 'B' })).toEqual(OK);
    expect(takeBack('B')).toEqual(OK);
    expect(model.quality.inspections()).toHaveLength(1);
    expect(move('receipt', [['DESK', 5]], { reason: 'returned by customer' })).toEqual({ ok: true, inspections: ['IN-000002'] });
  });

  it('in the base unit, line by line, and a service never', () => {
    ok(model.saveUnit('PANEL', 'pack', 25));
    bought('P', [['PANEL', 2, { unit: 'pack' }], ['ASSEMBLY', 1]], MILL);
    ok(receive([['P', 1, 2, { unit: 'pack' }], ['P', 2, 1]], MILL));
    expect(model.quality.inspections().map((id) => model.quality.inspection(id).quantity)).toEqual(['50']);
    expect([line('P').delivered, line('P').open]).toEqual(['50', '0']);
  });

  it('goods that wait are not taken for reservations, neither by the job nor by hand', () => {
    sold('A', [['PANEL', 5]]);
    const id = arrives('PANEL', 8);
    ok(model.shareOut());
    ok(model.reserve('A'));
    expect(reserved('A')).toEqual(['0']);
    reject(id, 4);
    ok(model.shareOut());
    expect(reserved('A')).toEqual(['4']);
  });
});

describe('nobody gets them, rules 204 and 42', () => {
  it('a reversal that takes only goods that wait asks for nobody\'s reservation', () => {
    has([['DESK', 10]]);
    sold('A', [['DESK', 9]]);
    ok(putAside('DESK', 3));
    ok(model.quality.setItemPlans('DESK', { received: 'LOOK' }));
    arrives('DESK', 5, { id: 'R' });
    expect(model.available('DESK', 'MAIN').free).toBe('-2');
    expect(undoMovement('R')).toEqual(OK);
    expect(now('DESK')).toEqual(['10', '0', '3', '7']);
  });

  it('the refusal names what stands in the way in that warehouse and batch', () => {
    LOT('L1');
    LOT('L2');
    const [first] = [arrives('GLUE', 5, {}, 'L1'), arrives('GLUE', 5, {}, 'L2')];
    expect(own([['GLUE', 1, 'L1']])).toMatchObject({ rule: 204, keptBy: [first], ask: ['Ana'] });
    const { hold } = (has([['LEG', 5]]), ok(putAside('LEG', 5)));
    expect(own([['LEG', 1]])).toMatchObject({ rule: 204, keptBy: [hold], ask: [], says: expect.not.stringContaining('null') });
  });

  it('what is there on the day of the posting counts, not what waited on the day of the document', () => {
    has([['PANEL', 5]], { date: T(-5) });
    const id = arrives('PANEL', 10, { date: T(-3) });
    expect(move('issue', [['PANEL', 6]], { date: T(-4) })).toEqual(refusedBy(14));
    expect(move('issue', [['PANEL', 6]], { date: T(-3) })).toEqual(refusedBy(204));
    pass(id);
    expect(move('issue', [['PANEL', 6]], { date: T(-3) })).toEqual(OK);
  });
});

describe('inspecting, rules 205 to 208', () => {
  it('a second Start is told who has it, and only a started inspection has rows to fill in', () => {
    const id = arrives('PANEL', 10);
    expect(model.quality.fillRow(id, 1, { result: 'OK' })).toEqual(refusedBy(205));
    ok(model.quality.start(id, INSPECTOR));
    expect(model.quality.start(id, ANA)).toMatchObject({ rule: 205, says: expect.stringContaining('Ivo') });
    expect(model.quality.inspection(id).inspector).toBe('Ivo');
    pass(id);
    expect(model.quality.fillRow(id, 1, { result: 'OK' })).toEqual(refusedBy(205));
    expect(model.quality.start(id)).toEqual(refusedBy(205));
  });

  it('an item with decimals is measured on as many as the plan says', () => {
    ok(model.quality.setItemPlans('OIL', { received: 'PANEL' }));
    const id = arrives('OIL', 1);
    ok(model.quality.start(id));
    expect(model.quality.inspection(id).rows).toHaveLength(4);
  });

  it('the program says whether a value is OK', () => {
    ok(model.quality.savePlan({ ...PANEL_PLAN, checks: [{ ...THICKNESS, lowest: undefined, highest: 0, pieces: 1 }, { what: 'Smell', kind: 'yes or no' }] }));
    const id = arrives('PANEL', 10);
    ok(model.quality.start(id));
    expect(model.quality.fillRow(id, 1, { result: 'OK' })).toEqual(refusedBy(206));
    expect(model.quality.fillRow(id, 1, { value: '0.000001' })).toEqual(refusedBy(206));
    ok(model.quality.fillRow(id, 1, { value: '0.00001' }));
    expect(model.quality.inspection(id).rows[0].result).toBe('not OK');
    expect(model.quality.fillRow(id, 1, { value: '-273.15' })).toEqual(OK);
    expect(model.quality.fillRow(id, 2, { result: 'does not apply' })).toEqual(OK);
    expect(model.quality.finish(id)).toEqual(OK);
  });

  it('a row can be corrected until Finish, and emptied', () => {
    const id = arrives('PANEL', 10);
    fill(id, false);
    ok(model.quality.fillRow(id, 1, { result: 'OK' }));
    ok(model.quality.fillRow(id, 2, { value: null }));
    expect(model.quality.finish(id)).toEqual(refusedBy(207));
    ok(model.quality.fillRow(id, 2, { value: 18 }));
    expect(model.quality.finish(id)).toEqual(OK);
  });

  it('a calibrated device is active and has an active plan that asks for a certificate', () => {
    const { workshop, measure, yearly } = withCaliper(T());
    expect(measure('CAL-1')).toEqual(OK);
    yearly({ certificate: false });
    expect(measure('CAL-1')).toEqual(refusedBy(206));
    yearly({ active: false });
    expect(measure('CAL-1')).toEqual(refusedBy(206));
    yearly();
    ok(workshop.finishJob('J000001', { certificate: true }));
    expect(measure('CAL-1')).toEqual(OK);
    ok(workshop.saveEquipment({ code: 'CAL-1', responsible: 'Dana', active: false }));
    expect(measure('CAL-1')).toEqual(refusedBy(206));
  });

  it('a device is not used once its run is above *next due at*, or after *next due on*, whichever is first', () => {
    const { workshop, measure, yearly } = withCaliper(T());
    ok(workshop.saveEquipment({ code: 'CAL-1', responsible: 'Dana', meter: 'pieces' }));
    yearly({ run: 100, firstDueAt: 50 });
    expect(measure('CAL-1')).toEqual(OK);
    for (const [value, answer] of [[50, OK], [51, refusedBy(206)]] as const) {
      expect(workshop.enterReading({ equipment: 'CAL-1', value })).toMatchObject(OK);
      expect(measure('CAL-1')).toEqual(answer);
    }
    yearly({ run: 100, firstDueAt: 51 });
    expect(measure('CAL-1')).toEqual(OK);
    yearly({ run: 100, firstDueAt: 51, firstDue: T(-1) });
    expect(measure('CAL-1')).toEqual(refusedBy(206));
    yearly({ run: 100, firstDueAt: 51, every: undefined, unit: undefined, firstDue: undefined });
    expect(measure('CAL-1')).toEqual(OK);
  });

  it('a device is asked for on a row of yes or no too, and looked at when a value or a device is saved, not with a note', () => {
    const { workshop, yearly } = withCaliper(T());
    ok(workshop.quality.savePlan({ id: 'GAUGE', responsible: 'Ana', checks: [{ what: 'Fits the gauge', kind: 'yes or no', device: true }] }));
    ok(workshop.quality.choosePlan('IN-000001', 'GAUGE', 'why'));
    ok(workshop.quality.start('IN-000001'));
    const save = (given: Parameters<Model['quality']['fillRow']>[2]) => workshop.quality.fillRow('IN-000001', 1, given);
    expect(save({ result: 'OK' })).toEqual(refusedBy(206));
    expect(save({ result: 'OK', device: 'CAL-2' })).toEqual(refusedBy(206));
    expect(save({ result: 'OK', device: 'CAL-1' })).toEqual(OK);
    yearly({ active: false });
    expect(save({ note: 'a little tight' })).toEqual(OK);
    expect(save({ result: 'not OK' })).toEqual(refusedBy(206));
    expect(workshop.quality.inspection('IN-000001').rows).toMatchObject([{ result: 'OK', device: 'CAL-1', note: 'a little tight' }]);
  });

  it('a picture is on its row, also without a value, and goes to the hold when the row is not OK', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    const take = (row: number, given: Parameters<Model['quality']['fillRow']>[2]) => ok(model.quality.fillRow(id, row, given));
    take(4, { value: 17, note: 'thin', picture: 'last' });
    take(1, { result: 'not OK', note: 'scratched', picture: 'wrong one' });
    take(1, { picture: 'first' });
    take(2, { value: 18, picture: 'fine' });
    // Without a result, which is no hindrance when everything is rejected.
    take(3, { picture: 'not measured' });
    const hold = ok(model.quality.finish(id, { rejected: 100, reason: 'material', pictures: ['Z', 'Y'] })).hold!;
    expect(model.quality.hold(hold).pictures).toEqual(['first', 'last', 'Z', 'Y']);
    expect(model.quality.inspection(id).rows.map(({ picture }) => picture)).toEqual(['first', 'fine', 'not measured', 'last']);
    expect(model.quality.fillRow(id, 1, { picture: null })).toEqual(refusedBy(205));
    // The next inspection has rows of its own, and its hold only their pictures.
    const [again] = ok(decide(hold, 'Inspect Again', 10)).inspections!;
    ok(model.quality.start(again));
    ok(model.quality.fillRow(again, 1, { result: 'does not apply', picture: 'second' }));
    ok(model.quality.fillRow(again, 1, { picture: null }));
    expect(model.quality.inspection(again).rows[0].picture).toBeNull();
    expect(model.quality.hold(reject(again, 1)).pictures).toEqual([]);
  });

  it('what is wrong is only said where something is rejected', () => {
    const id = arrives('PANEL', 100);
    fill(id);
    for (const how of [{ reason: 'material' }, { what: 'scratched' }, { pictures: ['A'] }]) expect(model.quality.finish(id, how)).toEqual(refusedBy(207));
    expect(statusOf(id)).toBe('in progress');
    expect(model.quality.finish(id, { rejected: 0, what: ' ', pictures: [] })).toEqual(OK);
  });

  it('Finish starts an open inspection, and leaves it open when it is refused', () => {
    const id = arrives('PANEL', 10);
    expect(model.quality.finish(id, {}, INSPECTOR)).toEqual(refusedBy(207));
    expect(model.quality.inspection(id)).toMatchObject({ status: 'open', rows: [], inspector: null });
    ok(model.quality.finish(id, { rejected: 10, reason: 'wrong goods' }, INSPECTOR));
    expect(model.quality.inspection(id)).toMatchObject({ status: 'done', inspector: 'Ivo', accepted: '0', rejected: '10' });
  });

  it('what is rejected fits the quantity and the item', () => {
    const id = arrives('OIL', '2.5' as unknown as number);
    for (const rejected of ['-1', '2.501', '0.0001']) expect(model.quality.finish(id, { rejected, reason: 'material' })).toEqual(refusedBy(207));
    expect(model.quality.finish(id, { rejected: 1, reason: 'bad luck' })).toEqual(refusedBy(207));
    ok(model.quality.finish(id, { rejected: '0.001', reason: 'used up in testing' }));
    expect(now('OIL')).toEqual(['2.5', '0', '0.001', '2.499']);
  });

  it('Finish reserves nothing of a batch that has expired since, nor for an order that is changed', () => {
    LOT('L1', { expires: T() });
    sold('A', [['GLUE', 5]]);
    bought('P', [['GLUE', 5, { for: { order: 'A', line: 1 } }]], MILL);
    const [id] = ok(receive([['P', 1, 2, 'L1']], MILL)).inspections!;
    onDay(1, () => ok(model.quality.finish(id)));
    expect(reserved('A')).toEqual(['0']);
    LOT('L2');
    const [second] = ok(receive([['P', 1, 2, 'L2']], MILL)).inspections!;
    ok(model.quality.block('GLUE', 'L2', 'why'));
    pass(second);
    expect(reserved('A')).toEqual(['0']);
    LOT('L3');
    const [third] = ok(receive([['P', 1, 1, 'L3']], MILL)).inspections!;
    ok(model.reopen('A'));
    pass(third);
    expect(reserved('A')).toEqual(['0']);
  });

  it('it reserves no more than is open, and also for an order that reserves by hand', () => {
    sold('A', [['PANEL', 6]], { reserve: 'by hand' });
    bought('P', [['PANEL', 10, { for: { order: 'A', line: 1 } }]], MILL);
    const { inspections } = ok(receive([['P', 1, 10]], MILL));
    const { inspections: part } = ok(model.quality.split(inspections![0], 4));
    pass(part![0]);
    expect(reserved('A')).toEqual(['4']);
    pass(inspections![0]);
    expect(reserved('A')).toEqual(['6']);
  });

  it('Accept takes a hundred at a press and leaves alone what is started or has checks', () => {
    ok(model.quality.setItemPlans('LEG', { received: 'LOOK' }));
    const ids = Array.from({ length: 102 }, () => arrives('LEG', 1));
    ok(model.quality.start(ids[0]));
    expect(model.quality.accept(ids, INSPECTOR)).toMatchObject({ accepted: { length: 99 }, leftAlone: [{ inspection: ids[0] }], more: 2 });
    expect(now('LEG')).toEqual(['102', '3', '0', '99']);
    expect(model.quality.accept(ids, CLERK)).toEqual(refusedBy('role'));
  });

  it('a split part goes on like the first: its source, its hold and its kind', () => {
    const hold = reject(arrives('PANEL', 100, { id: 'R' }), 20);
    const { inspections: [again] = [] } = ok(decide(hold, 'Inspect Again', 20));
    const { inspections: [part] = [] } = ok(model.quality.split(again, 5));
    expect(model.quality.inspection(part)).toMatchObject({ kind: 'received', hold, source: { document: 'R', line: 1 }, partner: 'BOARD MILL', quantity: '5' });
    pass(part);
    expect(model.quality.bySupplier()).toMatchObject([{ inspected: '100', notOk: '20' }]);
    expect(undoMovement('R')).toEqual(OK);
    expect([again, part, hold].map(statusOf)).toEqual(['cancelled', 'done', 'cancelled']);
  });

  it('a split part keeps the plan that was chosen, and why', () => {
    const id = arrives('PANEL', 10);
    ok(model.quality.choosePlan(id, 'LOOK', 'caliper away'));
    const [part] = ok(model.quality.split(id, 4)).inspections!;
    expect(model.quality.inspection(part)).toMatchObject({ plan: 'LOOK', planNote: 'caliper away', status: 'open', quantity: '4' });
  });

  it('another plan needs a note and an inspection that is not finished', () => {
    const id = arrives('PANEL', 10);
    expect(model.quality.choosePlan(id, 'LOOK')).toEqual(refusedBy(205));
    fill(id);
    ok(model.quality.choosePlan(id, 'LOOK', 'no time'));
    expect(model.quality.inspection(id)).toMatchObject({ status: 'open', toLookAt: null, inspector: null });
    ok(model.quality.finish(id));
    expect(model.quality.choosePlan(id, 'PANEL', 'again')).toEqual(refusedBy(205));
  });
});

describe('holds and decisions, rules 209, 212 and 213', () => {
  it('goods aside need a reason and a quantity of the item', () => {
    has([['LEG', 5]]);
    const hold = (quantity: string | number, reason?: string) => model.quality.holdGoods({ item: 'LEG', warehouse: 'MAIN', quantity }, { reason }, CLERK);
    expect(hold(1)).toEqual(refusedBy(212));
    for (const quantity of [0, -1, '0.5', 6]) expect(hold(quantity, 'other')).toEqual(refusedBy(212));
    expect(hold(5, 'other')).toEqual({ ok: true, hold: 'HG-000001' });
    for (const quantity of [0, '0.5', 1]) expect(lookAt({ item: 'LEG', quantity })).toEqual(refusedBy(209));
  });

  it('goods aside have pictures too', () => {
    has([['PANEL', 5]]);
    const { hold } = ok(model.quality.holdGoods({ item: 'PANEL', warehouse: 'MAIN', quantity: 1 }, { reason: 'other', pictures: ['A', 'B'] }));
    expect(model.quality.hold(hold!).pictures).toEqual(['A', 'B']);
  });

  it('*not OK in the end* is what was held less what was good after all, whatever becomes of the rest', () => {
    const hold = reject(arrives('PANEL', 100, { id: 'R' }), 20);
    const notOk = () => model.quality.hold(hold).notOk;
    expect(notOk()).toBe('20');
    ok(decide(hold, 'Good after All', 5));
    ok(decide(hold, 'Use as Is', 4));
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap', 3));
    ok(decide(reject(ok(decide(hold, 'Inspect Again', 6)).inspections![0], 6), 'Good after All', 6));
    expect(notOk()).toBe('15');
    ok(undoMovement(scrapped));
    expect(notOk()).toBe('15');
    expect(model.quality.inspection('IN-000001').notOk).toBe('15');
    ok(undoMovement('R'));
    expect([statusOf(hold), notOk()]).toEqual(['cancelled', '15']);
  });

  it('a decision is for what is left, above zero, and all of it when nobody says how much', () => {
    const hold = reject(arrives('PANEL', 10), 6);
    for (const quantity of [0, '0.5', 7]) expect(decide(hold, 'Good after All', quantity)).toEqual(refusedBy(213));
    ok(decide(hold, 'Good after All', 2));
    ok(decide(hold, 'Scrap'));
    expect([...now(), statusOf(hold)]).toEqual(['6', '0', '0', '6', 'decided']);
    expect(decide(hold, 'Good after All')).toEqual(refusedBy(213));
  });

  it('a hold made by hand: inspected again with a plan that is chosen, sent back to a supplier who is chosen', () => {
    has([['LEG', 10]]);
    const { hold } = ok(putAside('LEG', 6));
    expect(decide(hold!, 'Inspect Again', 2)).toEqual(refusedBy(213));
    const { inspections } = ok(decide(hold!, 'Inspect Again', 2, { plan: 'LOOK' }));
    expect(model.quality.inspection(inspections![0])).toMatchObject({ kind: 'in stock', source: null, hold });
    expect(decide(hold!, 'Return to Supplier', 1)).toEqual(refusedBy(213));
    const { made } = ok(decide(hold!, 'Return to Supplier', 1, { supplier: 'BOARD MILL' }));
    expect(model.movement(made![0])).toMatchObject({ reason: 'returned to supplier', partner: 'BOARD MILL', from: 'MAIN', date: T() });
    expect(model.quality.bySupplier()).toEqual([]);
  });

  it('what a customer brought back goes back to the customer\'s supplier only when one is chosen', () => {
    const hold = reject(ok(move('receipt', [['DESK', 3]], { reason: 'returned by customer', partner: 'NORTH' })).inspections![0], 1);
    expect(decide(hold, 'Return to Supplier')).toEqual(refusedBy(213));
    expect(decide(hold, 'Return to Supplier', 1, { supplier: 'MILL' })).toMatchObject(OK);
  });

  it('a rework is for a released order', () => {
    has([['LEG', 10]]);
    const { hold } = ok(putAside('LEG', 6));
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 4 }]);
    reopen('A');
    expect(decide(hold!, 'Rework', 1, { order: 'A' })).toMatchObject({ ok: false });
    ok(model.making.release('A'));
    expect(decide(hold!, 'Rework', 1, { order: 'A' })).toMatchObject(OK);
  });

  it('drafts for a hold share what is left, of both kinds', () => {
    has([['LEG', 10]]);
    const { hold } = ok(putAside('LEG', 6));
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 4 }]);
    const { made: [back] = [] } = ok(decide(hold!, 'Return to Supplier', 4, { supplier: 'MILL' }));
    expect(decide(hold!, 'Rework', 3, { order: 'A' })).toEqual(refusedBy(213));
    const { made: [rework] = [] } = ok(decide(hold!, 'Rework', undefined, { order: 'A' }));
    expect(model.making.issue(rework).lines).toMatchObject([{ item: 'LEG', quantity: '2' }]);
    expect(decide(hold!, 'Rework', undefined, { order: 'A' })).toMatchObject({ ok: false, rule: 213, drafts: [back, rework] });
    // The drafts keep nothing from the decisions that make none.
    ok(decide(hold!, 'Good after All', 5));
    expect([model.post(back), model.making.postIssue(rework)]).toEqual([refusedBy(214), refusedBy(214)]);
  });

  it('scrap is posted although a quality manager posts no corrections, and a stock manager reverses it', () => {
    const hold = reject(arrives('PANEL', 10), 6);
    const { made } = ok(decide(hold, 'Scrap', 2, { note: 'broken' }));
    expect(model.movement(made![0])).toMatchObject({ status: 'posted', type: 'issue', reason: 'scrap', note: 'broken', date: T() });
    expect(model.quality.hold(hold).decisions).toMatchObject([{ decision: 'Scrap', quantity: '2', document: made![0], note: 'broken', takenBack: false }]);
    expect(model.reverse(made![0], 'back', { by: ANA.sets })).toEqual(refusedBy('role'));
    expect(model.reverse(made![0], 'back', { by: ['manager'] })).toEqual(OK);
    expect(left(hold)).toBe('6');
  });

  it('scrap of held goods is a correction for a count', () => {
    const hold = reject(arrives('PANEL', 10), 6);
    ok(model.startCount({ id: 'C', warehouse: 'MAIN' }));
    ok(model.enter('C', 'PANEL', null, 10));
    ok(decide(hold, 'Good after All', 1));
    expect(model.workOut('C')).toEqual(OK);
    ok(decide(hold, 'Scrap', 1));
    expect(model.workOut('C')).toMatchObject({ again: [{ item: 'PANEL' }] });
    expect(model.postCount('C')).toEqual(refusedBy(22));
  });

  it('the second inspection goes by the plan of the first, or another', () => {
    const hold = reject(arrives('PANEL', 10), 6);
    const [same] = ok(decide(hold, 'Inspect Again', 2)).inspections!;
    const [other] = ok(decide(hold, 'Inspect Again', 2, { plan: 'LOOK' })).inspections!;
    expect([same, other].map((id) => model.quality.inspection(id).plan)).toEqual(['PANEL', 'LOOK']);
    expect(model.quality.hold(hold).decisions.map(({ document }) => document)).toEqual([same, other]);
  });
});

describe('a line that names a hold, rules 214 and 216', () => {
  /** The draft return of 4 held panels of a purchase order. */
  const draftReturn = () => {
    bought('P', [['PANEL', 10]], MILL);
    const hold = reject(ok(receive([['P', 1, 6], ['P', 1, 4]], { ...MILL, id: 'R' })).inspections![0], 4);
    return { hold, draft: ok(decide(hold, 'Return to Supplier')).made![0] };
  };

  it('a draft return keeps its line, its warehouse and its receipt', () => {
    const { hold, draft } = draftReturn();
    const save = (lines: { line?: number; returns: number; quantity: number }[], rest = {}) => model.saveReturn({ id: draft, of: 'R', lines, ...rest });
    const own1 = { line: 1, returns: 1, quantity: 4 };
    for (const answer of [save([{ ...own1, returns: 2 }]), save([{ ...own1, quantity: 5 }]), save([own1], { warehouse: 'SHOP' })]) expect(answer).toEqual(refusedBy(214));
    ok(save([{ ...own1, quantity: 3 }, { returns: 2, quantity: 3 }]));
    // A line that somebody adds names no line of the receipt, also when it is saved again with its number, or left alone.
    expect(model.postDocument(draft)).toEqual(refusedBy(214));
    ok(save([{ ...own1, quantity: 3 }, { line: 2, returns: 2, quantity: 2 }]));
    expect(model.postDocument(draft)).toEqual(refusedBy(214));
    ok(save([{ ...own1, quantity: 3 }, { ...own1, quantity: 1 }]));
    expect(model.document(draft).lines.map(({ hold: its }) => its)).toEqual([hold, undefined]);
    expect(model.postDocument(draft)).toEqual(refusedBy(214));
    ok(save([{ ...own1, quantity: 3 }]));
    expect(save([own1])).toEqual(refusedBy(214));
    expect(model.postDocument(draft)).toEqual(OK);
    expect([left(hold), ...now()]).toEqual(['1', '7', '4', '1', '2']);
  });

  it('a quantity goes down and not up again, also below what is left, and a line or a draft that goes leaves the goods held', () => {
    const { hold, draft } = draftReturn();
    const save = (quantity?: number) => model.saveReturn({ id: draft, of: 'R', lines: quantity === undefined ? [{ returns: 2, quantity: 1 }] : [{ line: 1, returns: 1, quantity }] });
    ok(decide(hold, 'Scrap', 2));
    ok(save(4));
    ok(save(1));
    expect(save(2)).toEqual(refusedBy(214));
    ok(save());
    expect(model.document(draft).lines[0].hold).toBeUndefined();
    const { made } = ok(decide(hold, 'Return to Supplier'));
    expect(model.document(made![0]).lines[0].quantity).toBe('2');
    ok(model.deleteDocument(made![0]));
    expect([left(hold), now()[2], ok(decide(hold, 'Return to Supplier')).made!.length]).toEqual(['2', '2', 1]);
  });

  it('an issue goes back to another supplier, but not to nobody', () => {
    const hold = reject(arrives('PANEL', 10), 4);
    const { status: _, partner, ...given } = model.movement(ok(decide(hold, 'Return to Supplier')).made![0]);
    expect(partner).toBe('BOARD MILL');
    expect(model.save(given)).toEqual(refusedBy(214));
    expect(model.save({ ...given, ...QUICK, note: 'they made it', date: T() })).toEqual(OK);
    expect(model.post(given.id)).toEqual(OK);
    expect(statusOf(hold)).toBe('decided');
  });

  it('a draft of a rework keeps its order and its item', () => {
    has([['LEG', 10], ['TOP', 10]]);
    const { hold } = ok(putAside('LEG', 6));
    for (const id of ['A', 'B']) without(id, 'DESK', 1, [{ item: 'LEG', quantity: 5, how: 'by hand' }, { item: 'TOP', quantity: 1, how: 'by hand' }]);
    const { made: [draft] = [] } = ok(decide(hold!, 'Rework', 2, { order: 'A' }));
    const save = (more: object, lines: object = {}) => model.making.saveIssue({ id: draft, kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ line: 1, item: 'LEG', quantity: 2, ...lines }], ...more });
    for (const answer of [save({ order: 'B' }), save({ warehouse: 'SHOP' }), save({ kind: 'return' }), save({}, { item: 'TOP' }), save({}, { quantity: 3 })]) expect(answer).toEqual(refusedBy(214));
    ok(save({}, { quantity: 1 }));
    // It takes nothing of what is free, all 4 of it, but is on its way to the material.
    ok(model.making.proposeIssue('A', 'I'));
    expect(model.making.issue('I-1').lines).toMatchObject([{ item: 'LEG', quantity: '4' }, { item: 'TOP', quantity: '1' }]);
    expect(model.making.postIssue(draft)).toEqual(OK);
    expect([left(hold!), ...now('LEG')]).toEqual(['5', '9', '0', '5', '4']);
    expect(undo(draft)).toEqual(OK);
    expect([left(hold!), ...now('LEG')]).toEqual(['6', '10', '0', '6', '4']);
  });

  it('an issue for goods of an expired or a blocked batch follows its reason', () => {
    LOT('L1', { expires: T(1) });
    has([['GLUE', 10, 'L1']]);
    const { hold } = ok(putAside('GLUE', 6, CLERK, 'L1'));
    without('A', 'DESK', 1, [{ item: 'GLUE', quantity: 4 }]);
    const { made: [rework] = [] } = ok(decide(hold!, 'Rework', 2, { order: 'A' }));
    ok(model.quality.block('GLUE', 'L1', 'why'));
    expect(model.making.postIssue(rework)).toEqual(refusedBy(215));
    ok(decide(hold!, 'Scrap', 1));
    ok(model.quality.unblock('GLUE', 'L1'));
    onDay(3, () => {
      const { made: [late] = [] } = ok(decide(hold!, 'Rework', 1, { order: 'A' }));
      expect(model.making.postIssue(late)).toEqual(refusedBy(16));
      const { made: [back] = [] } = ok(decide(hold!, 'Return to Supplier', 1, { supplier: 'MILL' }));
      expect(model.post(back)).toEqual(OK);
    });
  });

  it('Fill in Batches leaves a line of a hold as it is, and gives the others what is not held', () => {
    LOT('L1');
    has([['GLUE', 10, 'L1']]);
    const { hold } = ok(putAside('GLUE', 4, CLERK, 'L1'));
    const { made: [draft] = [] } = ok(decide(hold!, 'Return to Supplier', undefined, { supplier: 'MILL' }));
    const lines = () => model.movement(draft).lines.map(({ batch, quantity, hold: its }) => [batch, quantity, its]);
    ok(model.fillBatches(draft));
    expect(lines()).toEqual([['L1', '4', hold]]);
    const { status: _, ...given } = model.movement(draft);
    ok(model.save({ ...given, lines: [...given.lines, { item: 'GLUE', quantity: 7 }] }));
    ok(model.fillBatches(draft));
    expect(lines()).toEqual([['L1', '4', hold], ['L1', '6', undefined], [undefined, '1', undefined]]);
  });

  it('the reversal of the receipt ends its drafts too, and is refused while goods of a hold are gone', () => {
    const { hold, draft } = draftReturn();
    expect(takeBack('R')).toEqual(OK);
    expect(statusOf(hold)).toBe('cancelled');
    expect(model.postDocument(draft)).toEqual(expect.objectContaining({ ok: false }));
    expect(decide(hold, 'Good after All')).toEqual(refusedBy(213));

    beginQuality();
    const customer = ok(move('receipt', [['DESK', 3]], { id: 'C', reason: 'returned by customer' })).inspections![0];
    const { made: [scrapped] = [] } = ok(decide(reject(customer, 1), 'Scrap'));
    expect(undoMovement('C')).toMatchObject({ rule: 216, tookFromHold: scrapped });
  });

  it('neither a return of held goods nor its reversal changes a reservation, those of usable goods do', () => {
    sold('A', [['PANEL', 10]]);
    bought('P', [['PANEL', 10, { for: { order: 'A', line: 1 } }]], MILL);
    const hold = reject(ok(receive([['P', 1, 10]], { ...MILL, id: 'R' })).inspections![0], 4);
    const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier'));
    ok(model.postDocument(draft));
    expect(reserved('A')).toEqual(['6']);
    expect(sendBack('R', [[1, 3]], { id: 'B' })).toEqual(OK);
    expect(reserved('A')).toEqual(['3']);
    expect(takeBack(draft)).toEqual(OK);
    expect(reserved('A')).toEqual(['3']);
    expect(takeBack('B')).toEqual(OK);
    expect(reserved('A')).toEqual(['6']);
  });
});

describe('what waits or is held goes back only from its hold, rule 213', () => {
  /** A receipt R of 10 panels for a purchase order, beside so many others. Gives its inspection. */
  const beside = (others: number, more = {}) => {
    if (others > 0) has([['PANEL', others]]);
    bought('P', [['PANEL', 10, more]], MILL);
    return ok(receive([['P', 1, 10]], { ...MILL, id: 'R' })).inspections![0];
  };
  const offered = () => {
    const id = `offer ${next()}`;
    const { made } = ok(model.proposeReturn('R', id));
    return made!.length === 0 ? [] : model.document(id).lines.map(({ returns, quantity }) => [returns, quantity]);
  };
  const sendsBack = (hold: string, quantity?: number) => model.document(ok(decide(hold, 'Return to Supplier', quantity)).made![0]).lines[0].quantity;

  it('*Return* offers what is left of each line and neither waits nor is held', () => {
    const inspection = beside(30);
    expect(offered()).toEqual([]);
    const { inspections: [part] = [] } = ok(model.quality.split(inspection, 4));
    pass(inspection);
    expect(offered()).toEqual([[1, '6']]);
    const hold = reject(part, 3);
    expect(offered()).toEqual([[1, '7']]);
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect(offered()).toEqual([[1, '5']]);
    ok(decide(hold, 'Good after All', 1));
    expect(offered()).toEqual([[1, '6']]);
    // What waits again still came with the receipt.
    ok(decide(hold, 'Inspect Again', 2));
    expect(offered()).toEqual([[1, '6']]);
    expect(sendBack('R', [[1, 6]])).toEqual(OK);
    expect(offered()).toEqual([]);
  });

  it('each line of the receipt by itself, of goods and not of services, and all that is left of a delivery', () => {
    has([['PANEL', 30]]);
    bought('P', [['PANEL', 10], ['DESK', 5], ['ASSEMBLY', 1]], MILL);
    const { inspections: [inspection] = [] } = ok(receive([['P', 1, 6], ['P', 1, 4], ['P', 2, 5], ['P', 3, 1]], { ...MILL, id: 'R' }));
    reject(inspection, 2);
    expect(offered()).toEqual([[1, '4'], [3, '5']]);
    sold('A', [['DESK', 3]]);
    expect(deliver([['A', 1, 3]], { id: 'D' })).toEqual(OK);
    expect(model.proposeReturn('D', 'B')).toEqual({ ok: true, made: ['B'] });
    expect(model.document('B')).toMatchObject({ of: 'D', kind: 'return', lines: [{ returns: 1, quantity: '3' }] });
    ok(model.postDocument('B'));
    expect(model.proposeReturn('B', 'C')).toEqual(refusedBy(38));
  });

  it('Post counts the lines of a document together, and names what waits and what is held', () => {
    const inspection = beside(30);
    const { inspections: [part] = [] } = ok(model.quality.split(inspection, 4));
    const hold = reject(inspection, 2);
    expect(sendBack('R', [[1, 3], [1, 2]])).toMatchObject({ rule: 204, keptBy: [part, hold], ask: ['Ana'] });
    expect(sendBack('R', [[1, 11]])).toEqual(refusedBy(38));
    expect(sendBack('R', [[1, 3], [1, 1]])).toEqual(OK);
    expect(now()).toEqual(['36', '4', '2', '30']);
  });

  it('it does not matter from which warehouse the good ones go', () => {
    const hold = reject(beside(0), 4);
    has([['PANEL', 30]], { to: 'SHOP' });
    expect(sendBack('R', [[1, 7]], { warehouse: 'SHOP' })).toMatchObject({ rule: 204, keptBy: [hold] });
    expect(sendBack('R', [[1, 6]], { id: 'B', warehouse: 'SHOP' })).toEqual(OK);
    expect(takeBack('B')).toEqual(OK);
    expect(takeBack('R')).toEqual(OK);
    expect(model.proposeReturn('R', 'C')).toEqual(refusedBy(38));
  });

  it('goods that were put aside by hand came with no receipt, so what is there limits it', () => {
    pass(beside(0));
    const { hold } = ok(putAside('PANEL', 3));
    expect(offered()).toEqual([[1, '10']]);
    expect(sendBack('R', [[1, 8]])).toMatchObject({ rule: 204, keptBy: [hold] });
    expect(sendBack('R', [[1, 7]])).toEqual(OK);
  });

  it('a hold with more left than its receipt line offers what the line has left', () => {
    const hold = reject(beside(30), 8);
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap'));
    // Nothing of it is held now, so others may go in the place of what was scrapped.
    expect(sendBack('R', [[1, 5]], { id: 'B' })).toEqual(OK);
    expect(undoMovement(scrapped)).toEqual(OK);
    expect([left(hold), offered()]).toEqual(['8', []]);
    expect(sendBack('R', [[1, 1]])).toMatchObject({ rule: 204, keptBy: [hold] });
    expect(decide(hold, 'Return to Supplier', 6)).toEqual(refusedBy(213));
    expect(sendsBack(hold)).toBe('5');
    expect(decide(hold, 'Return to Supplier')).toMatchObject({ ok: false, rule: 213, drafts: [`${hold}-2`] });
    expect(model.postDocument(`${hold}-2`)).toEqual(OK);
    expect([left(hold), line('P').returned]).toEqual(['3', '10']);
    expect(decide(hold, 'Return to Supplier')).toMatchObject({ rule: 213, broughtBack: ['B', `${hold}-2`] });
  });

  it('when the line has nothing left it is refused, and so is Post of its draft, and there are three ways on', () => {
    const nothingLeft = () => {
      beginQuality();
      const hold = reject(beside(30), 8);
      const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier'));
      const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap'));
      expect(sendBack('R', [[1, 10]], { id: 'B' })).toEqual(OK);
      expect(undoMovement(scrapped)).toEqual(OK);
      const refused = { ok: false, rule: 213, broughtBack: ['B'], says: expect.stringMatching(/by B\..*reverse the return.*Use as Is.*Scrap/) };
      expect(decide(hold, 'Return to Supplier')).toMatchObject(refused);
      expect(decide(hold, 'Return to Supplier', 1)).toMatchObject(refused);
      expect(model.postDocument(draft)).toMatchObject(refused);
      expect([left(hold), ...now()]).toEqual(['8', '30', '0', '8', '22']);
      return { hold, draft };
    };
    const { draft } = nothingLeft();
    expect(takeBack('B')).toEqual(OK);
    expect(model.postDocument(draft)).toEqual(OK);
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect(now()).toEqual(['30', '0', '0', '30']);
    for (const decision of ['Use as Is', 'Scrap'] as const) {
      const { hold } = nothingLeft();
      ok(decide(hold, decision));
      expect(statusOf(hold)).toBe('decided');
    }
  });

  it('the refusal names the returns of that line only', () => {
    has([['PANEL', 30]]);
    bought('P', [['PANEL', 10]], MILL);
    const { inspections: [first, second] = [] } = ok(receive([['P', 1, 6], ['P', 1, 4]], { ...MILL, id: 'R' }));
    const hold = reject(first, 6);
    pass(second);
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap'));
    expect(sendBack('R', [[2, 1]])).toEqual(OK);
    expect(sendBack('R', [[1, 6]], { id: 'B' })).toEqual(OK);
    expect(undoMovement(scrapped)).toEqual(OK);
    expect(decide(hold, 'Return to Supplier')).toMatchObject({ rule: 213, broughtBack: ['B'] });
  });

  it('a rework takes nothing off the receipt line', () => {
    const hold = reject(beside(30), 8);
    without('A', 'DESK', 1, [{ item: 'PANEL', quantity: 3 }]);
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap'));
    expect(sendBack('R', [[1, 6]])).toEqual(OK);
    expect(undoMovement(scrapped)).toEqual(OK);
    ok(decide(hold, 'Rework', 3, { order: 'A' }));
    expect(sendsBack(hold)).toBe('4');
  });

  it('held and good goods on one issue: only the good ones use up what is reserved, and what is needed no more is cut (rules 124 and 214)', () => {
    model.making.install();
    has([['LEG', 10]]);
    const { hold } = ok(putAside('LEG', 4));
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 6, how: 'by hand' }]);
    const { made: [draft] = [] } = ok(decide(hold!, 'Rework', 2, { order: 'A' }));
    ok(model.making.saveIssue({ id: draft, kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [...model.making.issue(draft).lines, { material: 1, quantity: 1 }] }));
    const wants = () => model.making.order('A').materials.map(({ stillNeeded, reserved: its }) => [stillNeeded, its]);
    expect(wants()).toEqual([['6', '6']]);
    expect(model.making.postIssue(draft)).toEqual(OK);
    // One of the 6 was used, and 3 are still needed, so 2 more are free again.
    expect(wants()).toEqual([['3', '3']]);
  });

  describe('a report takes no more than is usable, also of what its order has reserved (rules 116 and 204)', () => {
    /** 10 DESK for 4 legs each, of which 2 were reported when only 3 legs were there. 6 more came and 5 of them are held. */
    beforeEach(() => {
      model.making.install();
      has([['LEG', 3]]);
      without('A', 'DESK', 10, [{ item: 'LEG', quantity: 4 }]);
      expect(did('A', 10, 2, 0, { anyway: true })).toEqual(OK);
      has([['LEG', 6]]);
      ok(model.making.reserve('A'));
      ok(putAside('LEG', 5));
      expect([material('LEG').taken, material('LEG').reserved, onHand('LEG')]).toEqual(['3', '6', '6']);
    });
    it('without pieces it takes what is usable of what is owed, and is not refused for the rest', () => {
      expect(did('A', 10, 0, 0, { minutes: 5 })).toEqual(OK);
      expect([material('LEG').taken, onHand('LEG')]).toEqual(['4', '5']);
    });
    it('with pieces it is refused for what is missing, and *Report anyway* takes what is usable', () => {
      expect(did('A', 10, 1, 0, { id: 'one' })).toMatchObject({ rule: 116, short: [{ item: 'LEG', asked: '9', onHand: '1' }] });
      expect(did('A', 10, 1, 0, { id: 'one', anyway: true })).toEqual(OK);
      expect([material('LEG').taken, onHand('LEG')]).toEqual(['4', '5']);
    });
  });

  describe('what a report finds usable (rules 116 and 204)', () => {
    beforeEach(() => model.making.install());
    it('is not what waits for its inspection', () => {
      has([['PANEL', 1]]);
      arrives('PANEL', 5);
      without('A', 'DESK', 10, [{ item: 'PANEL', quantity: 4 }]);
      expect(did('A', 10, 1, 0, { anyway: true })).toEqual(OK);
      expect([material('PANEL').taken, onHand('PANEL')]).toEqual(['1', '5']);
    });
    it('is not what waits since it was reserved', () => {
      has([['PANEL', 6]]);
      without('A', 'DESK', 10, [{ item: 'PANEL', quantity: 4 }]);
      expect(material('PANEL').reserved).toBe('6');
      ok(lookAt({ item: 'PANEL', quantity: 5 }));
      expect(did('A', 10, 1, 0, { anyway: true })).toEqual(OK);
      expect([material('PANEL').taken, onHand('PANEL')]).toEqual(['1', '5']);
    });
    it('is counted in the warehouse of the line, whatever is held elsewhere', () => {
      has([['LEG', 6]]);
      has([['LEG', 6]], { to: 'SHOP' });
      ok(putAside('LEG', 5));
      without('A', 'DESK', 10, [{ item: 'LEG', quantity: 4, warehouse: 'SHOP' }]);
      expect(did('A', 10, 1)).toEqual(OK);
      expect([material('LEG').taken, model.onHand('LEG', 'SHOP'), onHand('LEG')]).toEqual(['4', '2', '6']);
    });
  });

  it('a replacement is only asked for where an order can give it', () => {
    const hold = reject(arrives('PANEL', 10), 4);
    expect(decide(hold, 'Return to Supplier', 1, { replacement: true })).toEqual(refusedBy(213));
    expect(decide(hold, 'Return to Supplier', 1)).toMatchObject(OK);
    const { hold: byHand } = (has([['LEG', 5]]), ok(putAside('LEG', 2)));
    expect(decide(byHand!, 'Return to Supplier', 1, { replacement: true, supplier: 'MILL' })).toEqual(refusedBy(213));
  });

  it('held and good goods that go back: only the good ones release what is reserved, and its reversal reserves only those (rules 40, 42 and 214)', () => {
    sold('A', [['PANEL', 10]]);
    const hold = reject(beside(0, { for: { order: 'A', line: 1 } }), 4);
    expect(reserved('A')).toEqual(['6']);
    const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier', undefined, { replacement: true }));
    expect(model.postDocument(draft)).toEqual(OK);
    expect(reserved('A')).toEqual(['6']);
    expect(sendBack('R', [[1, 5]], { id: 'B' })).toEqual(OK);
    expect([reserved('A'), line('P').returned, line('P').open]).toEqual([['1'], '9', '4']);
    expect(takeBack(draft)).toEqual(OK);
    expect(reserved('A')).toEqual(['1']);
    expect(takeBack('B')).toEqual(OK);
    expect([reserved('A'), left(hold), line('P').open, ...now()]).toEqual([['6'], '4', '0', '10', '0', '4', '6']);
  });

  it('goods that wait because somebody wanted a look are not of a receipt line either (rule 209)', () => {
    pass(beside(0));
    const { inspections: [again] = [] } = ok(lookAt({ item: 'PANEL', quantity: 4 }));
    expect(sendBack('R', [[1, 7]])).toMatchObject({ rule: 204, keptBy: [again] });
    has([['PANEL', 4]]);
    expect(sendBack('R', [[1, 10]])).toEqual(OK);
    expect(now()).toEqual(['4', '4', '0', '0']);
  });
});

describe('blocked batches, rule 215', () => {
  it('is not blocked twice, nor unblocked when it is not blocked', () => {
    LOT('L1');
    expect(model.quality.unblock('GLUE', 'L1')).toEqual(refusedBy(215));
    ok(model.quality.block('GLUE', 'L1', 'first'));
    expect(model.quality.block('GLUE', 'L1', 'second')).toEqual(refusedBy(215));
    expect(model.quality.blocked()).toMatchObject([{ reason: 'first' }]);
  });

  it('Deliver and Issue take what the other batches have, and name the blocked one', () => {
    for (const number of ['L1', 'L2', 'L3']) LOT(number);
    has([['GLUE', 5, 'L1'], ['GLUE', 3, 'L2'], ['GLUE', 2, 'L3']]);
    ok(own([['GLUE', 2, 'L3']]));
    sold('A', [['GLUE', 8]]);
    // Of L3 nothing is there any more.
    for (const number of ['L1', 'L3']) ok(model.quality.block('GLUE', number, 'why'));
    const blocked = [{ item: 'GLUE', batch: 'L1' }];
    expect(model.deliver('A', 'D')).toEqual({ ok: true, made: ['D-1'], blocked });
    expect(draftOf('D-1').lines).toEqual([['A', 1, '3', 'kilogram']]);
    ok(model.deleteDocument('D-1'));
    ok(model.release('A'));
    without('W', 'DESK', 1, [{ item: 'GLUE', quantity: 4, how: 'by hand' }]);
    expect(model.making.proposeIssue('W', 'I')).toMatchObject({ made: ['I-1'], missing: [{ quantity: '1' }], blocked });
  });

  it('a blocked batch of which nothing is left keeps nothing back', () => {
    for (const number of ['L1', 'L2']) LOT(number);
    has([['GLUE', 5, 'L1'], ['GLUE', 5, 'L2']]);
    ok(own([['GLUE', 5, 'L1']]));
    sold('A', [['GLUE', 5]]);
    ok(model.startCount({ id: 'C', warehouse: 'MAIN' }));
    ok(model.enter('C', 'GLUE', 'L2', 3));
    ok(model.postCount('C'));
    ok(model.quality.block('GLUE', 'L1', 'why'));
    ok(model.deliver('A', 'D'));
    expect(draftOf('D-1').lines).toEqual([['A', 1, '5', 'kilogram']]);
  });

  it('needs a reason and the right, and an issue of it is refused to a manager too', () => {
    LOT('L1');
    has([['GLUE', 5, 'L1']]);
    expect(model.quality.block('GLUE', 'L1', ' ')).toEqual(refusedBy(215));
    expect(model.quality.block('GLUE', 'L1', 'why', INSPECTOR)).toEqual(refusedBy('role'));
    ok(model.quality.block('GLUE', 'L1', 'why', ANA));
    expect(model.quality.blocked()).toMatchObject([{ item: 'GLUE', batch: 'L1', reason: 'why', by: 'Ana' }]);
    sold('A', [['GLUE', 1]]);
    expect(reserved('A')).toEqual(['0']);
    expect(deliver([['A', 1, 1, 'L1']], { by: ['manager'] })).toEqual(refusedBy(215));
    for (const reason of ['sale', 'own use', 'sample', 'other']) expect(move('issue', [['GLUE', 1, 'L1']], { reason, note: 'why' })).toEqual(refusedBy(215));
    expect(move('issue', [['GLUE', 1, 'L1']], { reason: 'returned to supplier' })).toEqual(OK);
    expect(countOf('LEG', 0)).toEqual(OK);
  });

  it('receiving, counting and reversing it go on, and what is reserved is not cut', () => {
    LOT('L1');
    has([['GLUE', 5, 'L1']], { id: 'R' });
    sold('A', [['GLUE', 4]]);
    ok(model.quality.block('GLUE', 'L1', 'why'));
    expect([reserved('A'), model.available('GLUE', 'MAIN').free, model.reservedBeyond().length]).toEqual([['4'], '-4', 1]);
    ok(model.startCount({ id: 'C', warehouse: 'MAIN' }));
    ok(model.enter('C', 'GLUE', 'L1', 3));
    expect(model.postCount('C')).toEqual(OK);
    has([['GLUE', 2, 'L1']]);
    expect(undoMovement('R')).toMatchObject(OK);
    expect(onHand('GLUE')).toBe('0');
  });

  it('an issue for a work order is refused, and Issue offers nothing of it', () => {
    LOT('L1');
    has([['GLUE', 5, 'L1']]);
    without('A', 'DESK', 1, [{ item: 'GLUE', quantity: 4 }]);
    ok(model.quality.block('GLUE', 'L1', 'why'));
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ ok: true, made: [], missing: [{ item: 'GLUE', quantity: '4' }], blocked: [{ item: 'GLUE', batch: 'L1' }] });
    expect(issueFor('A', [['GLUE', 1, 'L1']])).toEqual(refusedBy(215));
  });
});

describe('what follows from it, rules 217 to 220', () => {
  it('a count may take all that is usable and no more', () => {
    reject(arrives('PANEL', 100), 20);
    expect(countOf('PANEL', 19)).toEqual(refusedBy(217));
    expect(countOf('PANEL', 20)).toEqual(OK);
    expect(now()).toEqual(['20', '0', '20', '0']);
  });

  it('what waits of a batch that has expired or is blocked is not expected', () => {
    LOT('L1', { expires: T(1) });
    arrives('GLUE', 5, {}, 'L1');
    const projected = () => model.available('GLUE', 'MAIN').projected;
    expect(projected()).toBe('5');
    ok(model.quality.block('GLUE', 'L1', 'why'));
    expect(projected()).toBe('0');
    ok(model.quality.unblock('GLUE', 'L1'));
    expect(onDay(2, projected)).toBe('0');
  });

  it('what waits of such a batch is missing for an order all the same, and what is held as well', () => {
    LOT('L1', { expires: T(1) });
    LOT('L2');
    sold('A', [['GLUE', 10]]);
    bought('P', [['GLUE', 10, { for: { order: 'A', line: 1 } }]], MILL);
    ok(receive([['P', 1, 4, { batch: 'L1' }], ['P', 1, 6, { batch: 'L2' }]], MILL));
    /** What the button asks for. Its draft goes again. */
    const missing = () => {
      const { made } = ok(model.requestMissing('A', `request ${next()}`));
      const asked = made!.flatMap((id) => model.request(id).lines.map(({ quantity }) => quantity));
      for (const id of made!) ok(model.deleteRequest(id));
      return asked;
    };
    expect(missing()).toEqual([]);
    ok(model.quality.block('GLUE', 'L2', 'why'));
    expect(missing()).toEqual(['6']);
    expect(onDay(2, missing)).toEqual(['10']);
    ok(model.quality.unblock('GLUE', 'L2'));
    expect(onDay(2, missing)).toEqual(['4']);
    reject('IN-000002', 5);
    expect([missing(), onDay(2, missing)]).toEqual([['5'], ['9']]);
  });

  it('Deliver shares out what is usable in the order of the orders, and names what is in the way', () => {
    has([['DESK', 10]]);
    sold('A', [['DESK', 5]]);
    sold('B', [['DESK', 5]]);
    const { hold } = ok(putAside('DESK', 3));
    expect(model.deliver([{ order: 'B', line: 1 }, { order: 'A', line: 1 }], 'D')).toEqual({ ok: true, made: ['D-1'], keptBy: [hold] });
    expect(draftOf('D-1').lines).toEqual([['A', 1, '5', 'piece'], ['B', 1, '2', 'piece']]);
  });

  it('Deliver takes off what the line has on drafts already', () => {
    has([['DESK', 10]]);
    sold('A', [['DESK', 9]]);
    ok(model.deliver('A', 'D'));
    ok(model.saveDocument({ id: 'D-1', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [{ line: 1, order: 'A', orderLine: 1, quantity: 5 }] }));
    ok(putAside('DESK', 3));
    ok(model.deliver('A', 'E'));
    expect(draftOf('E-1').lines).toEqual([['A', 1, '2', 'piece']]);
  });

  it('Bill names the lines of which something waits or is held', () => {
    model.money.install();
    ok(model.money.saveTaxRate({ code: 'NONE', percent: 0 }));
    bought('P', [['PANEL', 10, { taxRate: 'NONE' }], ['LEG', 5, { taxRate: 'NONE' }]], MILL);
    const [id] = ok(receive([['P', 1, 10], ['P', 2, 5]], MILL)).inspections!;
    expect(model.money.bill('purchase', ['P'], 'W')).toMatchObject({ ok: true, made: ['W-1'], notSettled: [{ order: 'P', line: 1 }] });
    ok(model.money.deleteBill('W-1'));
    const hold = reject(id, 1);
    expect(model.money.bill('purchase', ['P'], 'H')).toMatchObject({ made: ['H-1'], notSettled: [{ order: 'P', line: 1 }] });
    ok(model.money.deleteBill('H-1'));
    ok(decide(hold, 'Good after All'));
    expect(model.money.bill('purchase', ['P'], 'B')).toEqual({ ok: true, made: ['B-1'] });
  });

  it('how good a supplier is: by month of Finish and in the time zone, and what is held by reason', () => {
    moveTo('2026-12-31');
    const [a, b, c] = [arrives('PANEL', 40), arrives('PANEL', 3), arrives('OIL', '1.5' as unknown as number)];
    reject(a, 1);
    moveTo('2027-01-01');
    reject(b, 2);
    reject(c, '0.5');
    expect(model.quality.bySupplier().map(({ item, month, percent }) => [item, month, percent])).toEqual([
      ['OIL', '2027-01', '33.3'], ['PANEL', '2026-12', '2.5'], ['PANEL', '2027-01', '66.7'],
    ]);
    expect(model.quality.reasons()).toEqual([
      { kind: 'goods', reason: 'material', month: '2026-12', unit: 'piece', quantity: '1' }, { kind: 'goods', reason: 'material', month: '2027-01', unit: 'litre', quantity: '0.5' },
      { kind: 'goods', reason: 'material', month: '2027-01', unit: 'piece', quantity: '2' },
    ]);
  });

  it('goods that were sent back count against the supplier, and a hold of a receipt that was reversed against nobody', () => {
    const hold = reject(arrives('PANEL', 10, { id: 'R' }), 4);
    ok(model.post(ok(decide(hold, 'Return to Supplier')).made![0]));
    expect(model.quality.bySupplier()).toMatchObject([{ inspected: '10', notOk: '4', percent: '40' }]);
    reject(arrives('PANEL', 10, { id: 'S' }), 4);
    ok(undoMovement('S'));
    expect(model.quality.bySupplier()).toMatchObject([{ inspected: '10', notOk: '4' }]);
    expect(model.quality.reasons()).toMatchObject([{ quantity: '4' }]);
  });

  it('goods of which some are held a second time are counted once among the reasons', () => {
    const hold = reject(arrives('PANEL', 100), 20);
    const second = reject(ok(decide(hold, 'Inspect Again', 6)).inspections![0], 2);
    expect(left(second)).toBe('2');
    expect(model.quality.reasons()).toMatchObject([{ quantity: '20' }]);
  });

  it('who hears of goods put aside: the plan for what is received goes before that for what is made', () => {
    ok(model.quality.savePlan({ id: 'PAINTED', responsible: 'Pia' }));
    ok(model.quality.setItemPlans('LEG', { received: 'LOOK', made: 'PAINTED' }));
    has([['LEG', 9]]);
    ok(putAside('LEG', 1));
    expect(model.quality.notices()).toMatchObject([{ to: 'Ana' }]);
  });

  it('who hears of goods put aside: whom the plan names, else the keeper, and nobody of what they did themselves', () => {
    ok(model.quality.savePlan({ id: 'PAINTED', responsible: 'Pia' }));
    ok(model.quality.setItemPlans('LEG', { made: 'PAINTED' }));
    model.quality.saveKeeper('MAIN', 'Ben');
    has([['LEG', 9], ['TOP', 9], ['PANEL', 9]]);
    for (const [item, by] of [['LEG', CLERK], ['TOP', CLERK], ['PANEL', CLERK], ['TOP', person('Ben', 'clerk')], ['PANEL', ANA]] as const) ok(putAside(item, 1, by));
    expect(model.quality.notices().map(({ to }) => to)).toEqual(['Pia', 'Ben', 'Ana']);
  });
});

describe('in the workshop, rules 210 and 211', () => {
  const assemble = (good: number, scrapped = 0) => did('A', 10, good, scrapped);
  const pack = (good: number, scrapped = 0, rest = {}) => did('A', 20, good, scrapped, rest);
  const waits = (number: number) => {
    const { toInspect, held } = step(number);
    return [toInspect, held];
  };

  it('scrapped pieces are not inspected, and the plan of the operation goes before that of the item', () => {
    beginWorkshop('DESK');
    ok(model.quality.savePlan({ id: 'PACKED', responsible: 'Pia' }));
    toMake('A', 10);
    reopen('A');
    ok(change('A', ({ operations }) => ({ operations: operations.map((one) => (one.number === 20 ? { ...one, plan: 'PACKED' } : one)) })));
    ok(model.making.release('A'));
    expect(assemble(9, 1)).toEqual(OK);
    expect(pack(0, 1)).toEqual(OK);
    expect(pack(6, 2)).toEqual({ ok: true, inspections: ['IN-000001'] });
    expect(model.quality.inspection('IN-000001')).toMatchObject({ kind: 'made', plan: 'PACKED', quantity: '6', operation: 20, order: 'A', warehouse: null });
    expect(pack(0, 0, { minutes: 5 })).toEqual(OK);
  });

  it('a copied bill, a new version and a copied order keep the plan, and Release marks the operation', () => {
    beginQuality();
    const bill = { id: 'B', item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 1, operation: 10 }], operations: [{ number: 10, plan: 'LOOK' }, { number: 20 }] };
    ok(model.making.saveBill(bill));
    ok(model.making.activate('B'));
    ok(model.making.newVersion('B', 'C'));
    expect([model.making.bill('B').operations[0], model.making.bill('C').operations[0]]).toMatchObject([{ plan: 'LOOK', reported: true }, { plan: 'LOOK', reported: true }]);
    toMake('A', 3);
    ok(model.making.copy('A', 'A2'));
    expect([step(10), step(10, 'A2')]).toMatchObject([{ plan: 'LOOK', reported: true }, { plan: 'LOOK', reported: true }]);
    without('W', 'DESK', 3, [], { operations: [{ number: 10, plan: 'LOOK' }, { number: 20 }] });
    expect(step(10, 'W')).toMatchObject({ reported: true, ready: '3' });
    expect(did('W', 20, 1)).toEqual(refusedBy(115));
  });

  it('another plan on a reopened order is no change of the operation, and counts from then on', () => {
    beginWorkshop(null);
    toMake('A', 10);
    ok(assemble(6));
    reopen('A');
    ok(change('A', ({ operations }) => ({ operations: operations.map((one) => (one.number === 10 ? { ...one, plan: 'LOOK' } : one)) })));
    ok(model.making.release('A'));
    expect([step(20).ready, ...waits(10)]).toEqual(['6', '0', '0']);
    ok(assemble(4));
    expect([step(20).ready, ...waits(10)]).toEqual(['6', '4', '0']);
  });

  it('Start, rows and Split go on while the order is changed, Finish and the decisions do not', () => {
    beginWorkshop('Assemble');
    toMake('A', 10);
    ok(assemble(10));
    const { inspections: [part] = [] } = ok(model.quality.split('IN-000001', 4));
    const hold = reject(part, 2);
    reopen('A');
    ok(model.quality.split('IN-000001', 1));
    ok(model.quality.start('IN-000001'));
    for (const decision of ['Good after All', 'Use as Is', 'Scrap', 'Inspect Again'] as const) expect(decide(hold, decision)).toEqual(refusedBy(211));
    expect(model.quality.accept(['IN-000003'])).toMatchObject({ accepted: [], leftAlone: [{ inspection: 'IN-000003' }] });
    ok(model.making.release('A'));
    ok(decide(hold, 'Scrap'));
    reopen('A');
    expect(model.quality.takeBack(hold, 1)).toEqual(refusedBy(211));
  });

  it('pieces are neither sent back nor reworked as goods, and only their scrap is taken back', () => {
    beginWorkshop('Assemble');
    toMake('A', 10);
    ok(assemble(10));
    const hold = reject('IN-000001', 4);
    expect(decide(hold, 'Return to Supplier')).toEqual(refusedBy(213));
    expect(decide(hold, 'Rework', undefined, { order: 'A' })).toEqual(refusedBy(213));
    ok(decide(hold, 'Good after All', 1));
    ok(decide(hold, 'Scrap', 1));
    expect(model.quality.takeBack(hold, 1)).toEqual(refusedBy(213));
    ok(model.quality.takeBack(hold, 2));
    expect(model.quality.takeBack(hold, 2)).toEqual(refusedBy(213));
    expect([left(hold), step(10).good, step(20).ready]).toEqual(['3', '10', '7']);
    expect(model.movements().some((id) => model.movement(id).reason === 'scrap')).toBe(false);
  });

  it('every way out of an inspection of the last operation brings the pieces in, dated that day', () => {
    beginWorkshop('DESK');
    toMake('A', 10, 'DESK', { to: 'SHOP' });
    ok(assemble(10));
    ok(pack(10, 0, { id: 'pack' }));
    const hold = reject('IN-000001', 6);
    onDay(1, () => ok(decide(hold, 'Good after All', 2)));
    onDay(2, () => {
      const { inspections } = ok(decide(hold, 'Inspect Again', 2));
      expect(model.quality.finish(inspections![0])).toEqual(OK);
    });
    expect(model.ledger().filter(({ item }) => item === 'DESK').map(({ date, warehouse, quantity, document, line: number }) => [date, warehouse, quantity, document, number])).toEqual([
      [T(), 'SHOP', '4', 'pack', 0], [T(1), 'SHOP', '2', 'pack', 0], [T(2), 'SHOP', '2', 'pack', 0],
    ]);
    onDay(3, () => {
      expect(model.making.reverse('pack', 'early', { date: T(1) })).toEqual(refusedBy(18));
      expect(model.making.reverse('pack', 'back', { date: T(2) })).toMatchObject(OK);
    });
    expect([onHand('DESK', 'SHOP'), step(20).good, statusOf(hold)]).toEqual(['0', '0', 'cancelled']);
  });

  it('a report is not reversed when its pieces were put aside or wait again', () => {
    beginWorkshop('DESK');
    toMake('A', 10);
    ok(assemble(10));
    ok(pack(10, 0, { id: 'pack' }));
    pass('IN-000001');
    const { hold } = ok(putAside('DESK', 1));
    expect(undo('pack')).toEqual(refusedBy(204));
    ok(decide(hold!, 'Good after All'));
    ok(lookAt({ item: 'DESK', quantity: 1 }));
    expect(undo('pack')).toEqual(refusedBy(204));
    pass('IN-000002');
    expect(undo('pack')).toEqual(OK);
  });

  it('a batch that a report in force names is dated, one of a report that was taken back is not', () => {
    paintBill();
    has([['OIL', 500]], { date: T(-20) });
    toMake('A', 200, 'PAINT');
    ok(did('A', 10, 50, 0, { date: T(-10), id: 'first' }));
    ok(undo('first'));
    ok(did('A', 10, 50, 0, { date: T(-5), id: 'second' }));
    expect(model.making.batch('PAINT', '000001').made).toBe(T(-5));
    ok(did('A', 10, 50, 0, { date: T(-3), id: 'third' }));
    ok(undo('second'));
    expect(model.making.batch('PAINT', '000001').made).toBe(T(-5));
  });

  it('what an order has made is what came into stock', () => {
    paintBill();
    has([['OIL', 500]]);
    toMake('A', 100, 'PAINT');
    ok(did('A', 10, 100));
    const hold = reject('IN-000001', 30);
    ok(decide(hold, 'Scrap', 10));
    expect(model.making.whatIsInIt('PAINT', '000001').orders).toMatchObject([{ order: 'A', made: [{ quantity: '70' }] }]);
    expect([step(10).good, step(10).scrapped, step(10).leftToDo]).toEqual(['90', '10', '10']);
  });

  it('a counting that saw pieces come in is to be looked at again when their report is taken back', () => {
    beginWorkshop('DESK');
    toMake('A', 10);
    ok(assemble(10));
    ok(pack(10, 0, { id: 'pack' }));
    const hold = reject('IN-000001', 4);
    expect(countOf('DESK', 6)).toEqual(OK);
    ok(decide(hold, 'Good after All'));
    expect(undo('pack')).toMatchObject({ ok: true, again: [{ item: 'DESK' }] });
    expect(stock('DESK')).toEqual(['0']);
  });

  it('how good an operation is', () => {
    beginWorkshop('Assemble');
    toMake('A', 10);
    ok(assemble(8));
    const hold = reject('IN-000001', 3);
    ok(decide(hold, 'Good after All', 1));
    ok(decide(hold, 'Scrap', 1));
    expect(model.quality.byOperation()).toEqual([{ item: 'DESK', operation: 10, month: '2026-12', inspected: '8', notOk: '2', percent: '25' }]);
    expect(model.quality.reasons()).toMatchObject([{ kind: 'pieces', quantity: '2' }]);
    expect(finish('IN-000001')).toEqual(refusedBy(207));
  });
});

describe('with stage 5: work done outside, and the plan', () => {
  const beginWith = (inspected: number) => {
    beginOutside(beginQuality);
    recipe('FRAME 2', 'FRAME', FRAME_LINES, { operations: FRAME_STEPS.map((one) => (one.number === inspected ? { ...one, plan: 'LOOK' } : one)) });
    usualOrder(0);
    ok(did('W', WELD, 12));
  };

  it('what comes back from a supplier waits, and the next operation gets what passed', () => {
    beginWith(COAT);
    coating('P', 20);
    sent(12);
    expect(receiveWork('P', 10, 1, { id: 'R' })).toEqual({ ok: true, inspections: ['IN-000001'] });
    expect(model.quality.inspection('IN-000001')).toMatchObject({ kind: 'made', quantity: '10', order: 'W', operation: COAT });
    expect([step(COAT, 'W').toInspect, step(PACK, 'W').ready, line('P').delivered]).toEqual(['10', '0', '10']);
    const hold = reject('IN-000001', 4);
    expect([step(COAT, 'W').held, step(PACK, 'W').ready]).toEqual(['4', '6']);
    ok(did('W', PACK, 6, 0, { id: 'packed' }));
    expect(takeBack('R')).toEqual(refusedBy(115));
    ok(undo('packed'));
    expect(takeBack('R')).toEqual(OK);
    expect([statusOf(hold), line('P').delivered, step(PACK, 'W').ready]).toEqual(['cancelled', '0', '0']);
  });

  it('no more is sent than was passed on', () => {
    beginWith(WELD);
    expect(pieces('issue', 1)).toEqual(refusedBy(274));
    reject('IN-000001', 4);
    expect(pieces('issue', 9)).toEqual(refusedBy(274));
    expect(pieces('issue', 8)).toEqual(OK);
  });

  it('what a supplier made comes into the warehouse of its receipt when it passes', () => {
    beginOutside(beginQuality);
    ok(model.quality.setItemPlans('DRAWER', { made: 'LOOK' }));
    has([['BOARD', 5]]);
    toMake('W', 5, 'DRAWER');
    ok(issueFor('W', [['BOARD', 5]]));
    bought('P', [['DRAWER WORK', 5, { warehouse: undefined, price: undefined, operation: { order: 'W', number: 10 } }]], { partner: OAK });
    ok(receiveWork('P', 5, 0, { warehouse: 'SHOP' }));
    const drawers = () => model.balances().filter(({ item }) => item === 'DRAWER');
    expect(drawers()).toEqual([]);
    // Nothing is in it yet, so it can be made inactive while they wait.
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    expect(finish('IN-000001')).toEqual(refusedBy(11));
    expect(model.saveWarehouse('SHOP')).toEqual(OK);
    const hold = reject('IN-000001', 2);
    ok(decide(hold, 'Good after All', 1));
    expect(drawers()).toMatchObject([{ warehouse: 'SHOP', onHand: '4' }]);
  });

  it('a material that names no operation goes with the first reported one, and one with a plan is reported', () => {
    beginOutside(beginQuality);
    const howOf = (more: object) => {
      const id = `bill ${next()}`;
      ok(model.making.saveBill({ id, item: 'FRAME', makes: 1, lines: [{ item: 'TUBE', quantity: 1 }], operations: [{ number: WELD, ...more }, { number: COAT, service: 'COATING', workCenter: 'COATER' }] }));
      return model.making.bill(id).lines[0].how;
    };
    // The supplier of the coating would get it by hand.
    expect([howOf({}), howOf({ plan: 'LOOK' })]).toEqual(['by hand', 'when reported']);
  });

  it('Bill names a line for work done outside of which something waits', () => {
    beginWith(COAT);
    model.money.install();
    ok(model.money.saveTaxRate({ code: 'NONE', percent: 0 }));
    coating('P', 20, { taxRate: 'NONE' });
    sent(12);
    ok(receiveWork('P', 10));
    expect(model.money.bill('purchase', ['P'], 'W')).toMatchObject({ made: ['W-1'], notSettled: [{ order: 'P', line: 1 }] });
    ok(model.money.deleteBill('W-1'));
    pass('IN-000001');
    expect(model.money.bill('purchase', ['P'], 'B')).toEqual({ ok: true, made: ['B-1'] });
  });

  it('the plan counts what waits, and leaves out what is held', () => {
    beginPlanning();
    ok(model.quality.savePlan({ id: 'LOOK', responsible: 'Ana' }));
    ok(model.quality.setItemPlans('PIN', { received: 'LOOK' }));
    needs([10, 10]);
    const id = arrives('PIN', 10, { partner: 'MILL' });
    run();
    expect(suggested('PIN')).toEqual([]);
    reject(id, 4);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 4, 10, 5]]);
  });
});

describe('back from the workshop, rule 214', () => {
  const LEGS = (quantity: number, more: object = {}) => ({ item: 'LEG', quantity, how: 'by hand' as const, ...more });
  const aside = (quantity: number, item = 'LEG', warehouse = 'MAIN', batch?: string) =>
    ok(model.quality.holdGoods({ item, warehouse, batch, quantity }, { reason: 'other', what: 'broken' }, CLERK)).hold!;
  /** Gives the posted issue. */
  const rework = (hold: string, quantity: number, order = 'A') => {
    const { made: [draft] = [] } = ok(decide(hold, 'Rework', quantity, { order }));
    expect(model.making.postIssue(draft)).toEqual(OK);
    return draft;
  };
  const offers = (as: string, order = 'A') => (ok(model.making.proposeReturn(order, as)).made ?? []).map((id) => {
    const { warehouse, lines } = model.making.issue(id);
    return [id, warehouse, lines.map(({ material: on, quantity, batch, hold }) => [on, quantity, batch, hold])];
  });
  /** Lowers the lines of a draft return in their order; 0 deletes one. */
  const lower = (id: string, ...quantities: number[]) => {
    const { kind, order, warehouse, lines } = model.making.issue(id);
    return model.making.saveIssue({ id, kind, order, warehouse, lines: lines.map((one, index) => ({ ...one, quantity: quantities[index] })).filter(({ quantity }) => quantity > 0) });
  };
  const decisions = (hold: string) => model.quality.hold(hold).decisions.map(({ quantity, takenBack }) => [quantity, takenBack]);

  it('each hold has a line of its own, on a draft for its warehouse', () => {
    has([['LEG', 10]]);
    has([['LEG', 5]], { to: 'SHOP' });
    const [one, two, three] = [aside(2), aside(3), aside(4, 'LEG', 'SHOP')];
    without('A', 'DESK', 1, [LEGS(12)]);
    for (const [hold, quantity] of [[one, 2], [two, 3], [three, 4]] as const) rework(hold, quantity);
    ok(issueFor('A', [['LEG', 1]]));
    expect(offers('B')).toEqual([
      ['B-1', 'MAIN', [[1, '2', undefined, one], [1, '3', undefined, two], [1, '1', undefined, undefined]]],
      ['B-2', 'SHOP', [[1, '4', undefined, three]]],
    ]);
    for (const id of ['B-1', 'B-2']) expect(model.making.postIssue(id)).toEqual(OK);
    expect([left(one), left(two), left(three), ...now('LEG'), ...now('LEG', 'SHOP')]).toEqual(['2', '3', '4', '10', '0', '5', '5', '5', '0', '4', '1']);
    expect(ok(model.making.proposeReturn('A', 'C')).made).toEqual([]);
  });

  it('the same item on two lines of materials: what is out is counted for each', () => {
    has([['LEG', 4]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(2), LEGS(2)]);
    const [first, second] = [rework(hold, 2), rework(hold, 2)];
    expect(offers('B')).toEqual([['B', 'MAIN', [[1, '2', undefined, hold], [2, '2', undefined, hold]]]]);
    // What the first line was given comes back, and the decision whose issue stands on it goes down, not the newest one.
    ok(lower('B', 2, 0));
    expect(model.making.postIssue('B')).toEqual(OK);
    expect(decisions(hold)).toEqual([['0', true], ['2', false]]);
    expect(undo(first)).toMatchObject({ rule: 214, returnedBy: ['B'] });
    expect(undo(second)).toEqual(OK);
  });

  it('of several decisions on one material the one whose issue was posted last goes down first', () => {
    has([['LEG', 6]]);
    const hold = aside(6);
    without('A', 'DESK', 1, [LEGS(4), LEGS(2)]);
    // On the first material twice, then on the second.
    for (const quantity of [2, 2, 2]) rework(hold, quantity);
    offers('B');
    ok(lower('B', 3, 0));
    expect(model.making.postIssue('B')).toEqual(OK);
    expect(decisions(hold)).toEqual([['1', false], ['0', true], ['2', false]]);
  });

  it('a line that names an item only and finds no line with so much beside the holds is refused, and they are named', () => {
    has([['LEG', 6]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(4), LEGS(2)]);
    rework(hold, 4);
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity: 2 }] }));
    ok(model.making.postIssue('I'));
    const back = (id: string, quantity: number) => {
      ok(model.making.saveIssue({ id, kind: 'return', order: 'A', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity }] }));
      return model.making.postIssue(id);
    };
    expect(back('B', 3)).toMatchObject({ rule: 214, outFrom: [hold] });
    expect(back('C', 2)).toEqual(OK);
    expect(model.making.issue('C').lines).toMatchObject([{ material: 2 }]);
  });

  it('a draft return holds what is on it, of its hold or of the others', () => {
    has([['LEG', 10]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(6)]);
    rework(hold, 4);
    ok(issueFor('A', [['LEG', 2]]));
    offers('B');
    ok(lower('B', 1, 2));
    expect(offers('C')).toEqual([['C', 'MAIN', [[1, '3', undefined, hold]]]]);
    expect(model.making.proposeReturn('A', 'D')).toEqual({ ok: true, made: [], drafts: ['B', 'C'] });
    // A line that asks for more, or for goods of another item, is not saved, and nobody names a hold by hand.
    expect(lower('C', 4)).toEqual(refusedBy(214));
    ok(model.making.saveIssue({ id: 'E', kind: 'return', order: 'A', warehouse: 'MAIN', lines: [{ material: 1, quantity: 1, hold } as object as { quantity: number }] }));
    expect(model.making.issue('E').lines[0]).not.toHaveProperty('hold');
    for (const id of ['B', 'C']) expect(model.making.postIssue(id)).toEqual(OK);
    expect(model.making.postIssue('E')).toEqual(refusedBy(113));
  });

  it('a draft return takes nothing of what the hold has left, so the drafts that take goods share all of it (rule 213)', () => {
    has([['LEG', 6]]);
    const hold = aside(6);
    without('A', 'DESK', 1, [LEGS(6)]);
    rework(hold, 4);
    offers('B');
    const { made: [back] = [] } = ok(decide(hold, 'Return to Supplier', 1, { supplier: 'MILL' }));
    expect(model.movement(back).lines).toMatchObject([{ quantity: '1' }]);
    const { made: [again] = [] } = ok(decide(hold, 'Rework', undefined, { order: 'A' }));
    expect(model.making.issue(again).lines).toMatchObject([{ quantity: '1' }]);
  });

  it('two drafts for the same goods: the second is refused', () => {
    has([['LEG', 4]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(4)]);
    const issued = rework(hold, 4);
    offers('B');
    expect(undo(issued)).toEqual(OK);
    expect(model.making.postIssue('B')).toMatchObject({ ok: false });
    expect([left(hold), ...now('LEG')]).toEqual(['4', '4', '0', '4', '0']);
  });

  it('what comes back is still needed, and reserves nothing', () => {
    model.making.install();
    has([['LEG', 4]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(4)]);
    rework(hold, 4);
    offers('B');
    expect(model.making.postIssue('B')).toEqual(OK);
    expect([material('LEG').stillNeeded, material('LEG').reserved, model.available('LEG', 'MAIN').free]).toEqual(['4', '0', '0']);
  });

  it('what a report has taken counts as used, and only what is used beyond the holds comes back without one', () => {
    has([['LEG', 10], ['TOP', 10]]);
    const hold = aside(2);
    without('A', 'DESK', 2, [{ item: 'LEG', quantity: 1, how: 'when reported' }]);
    rework(hold, 2);
    ok(did('A', 10, 2));
    expect(material('LEG').used).toBe('4');
    expect(bringBack('A', [['LEG', 3]])).toMatchObject({ rule: 214, outFrom: [hold] });
    expect(bringBack('A', [['LEG', 2]])).toEqual(OK);
    expect(offers('B')).toEqual([['B', 'MAIN', [[1, '2', undefined, hold]]]]);
    // Without the report less would be used than is out.
    expect(undo(model.making.reports()[0])).toMatchObject({ rule: 214, outFrom: [hold] });
  });

  it('by batch', () => {
    for (const number of ['L1', 'L2']) LOT(number);
    has([['GLUE', 5, 'L1'], ['GLUE', 5, 'L2']]);
    const hold = aside(3, 'GLUE', 'MAIN', 'L1');
    without('A', 'DESK', 1, [{ item: 'GLUE', quantity: 8, how: 'by hand' }]);
    rework(hold, 3);
    ok(issueFor('A', [['GLUE', 1, 'L1'], ['GLUE', 4, 'L2']]));
    expect(offers('B')).toEqual([['B', 'MAIN', [[1, '3', 'L1', hold], [1, '1', 'L1', undefined], [1, '4', 'L2', undefined]]]]);
    expect(bringBack('A', [['GLUE', 2, 'L1']])).toMatchObject({ rule: 214, outFrom: [hold] });
    expect(bringBack('A', [['GLUE', 4, 'L2']])).toEqual(OK);
  });

  it('two orders of one hold: each has its own decisions', () => {
    has([['LEG', 6]]);
    const hold = aside(6);
    for (const id of ['A', 'B']) without(id, 'DESK', 1, [LEGS(3)]);
    rework(hold, 3, 'A');
    rework(hold, 3, 'B');
    offers('R');
    ok(lower('R', 1));
    expect(model.making.postIssue('R')).toEqual(OK);
    expect(decisions(hold)).toEqual([['2', false], ['3', false]]);
    expect(offers('S', 'B')).toEqual([['S', 'MAIN', [[1, '3', undefined, hold]]]]);
  });

  it('a return over two decisions goes up again by what it took off each', () => {
    has([['LEG', 6]]);
    const hold = aside(6);
    without('A', 'DESK', 1, [LEGS(6)]);
    const [first, second] = [rework(hold, 3), rework(hold, 3)];
    offers('B');
    ok(lower('B', 1));
    ok(model.making.postIssue('B'));
    offers('C');
    ok(lower('C', 4));
    ok(model.making.postIssue('C'));
    expect(decisions(hold)).toEqual([['1', false], ['0', true]]);
    expect(undo(first)).toMatchObject({ rule: 214, returnedBy: ['C'] });
    expect(undo(second)).toMatchObject({ rule: 214, returnedBy: ['B', 'C'] });
    expect(undo('B')).toEqual(OK);
    expect(decisions(hold)).toEqual([['1', false], ['1', false]]);
    expect(undo('C')).toEqual(OK);
    expect([decisions(hold), left(hold), statusOf(hold)]).toEqual([[['3', false], ['3', false]], '0', 'decided']);
    expect(undo(second)).toEqual(OK);
  });

  it('a draft for more than the hold still has out is refused, though the order has used as much', () => {
    has([['LEG', 10]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(7)]);
    const second = [rework(hold, 2), rework(hold, 2)][1];
    ok(issueFor('A', [['LEG', 3]]));
    expect(offers('B')).toEqual([['B', 'MAIN', [[1, '4', undefined, hold], [1, '3', undefined, undefined]]]]);
    expect(undo(second)).toEqual(OK);
    ok(lower('B', 4, 0));
    expect(model.making.postIssue('B')).toEqual(refusedBy(214));
    ok(lower('B', 2));
    expect(model.making.postIssue('B')).toEqual(OK);
    expect(left(hold)).toBe('4');
  });

  it('a line of a hold without a material goes on the one that has so much of it out', () => {
    has([['LEG', 10]]);
    const hold = aside(3);
    without('A', 'DESK', 1, [LEGS(3), LEGS(3)]);
    // The first material has used as much, but free legs.
    ok(issueFor('A', [['LEG', 3]]));
    rework(hold, 3);
    offers('B');
    const { material: _, ...line } = model.making.issue('B').lines.find((one) => one.hold === hold)!;
    ok(model.making.saveIssue({ id: 'B', kind: 'return', order: 'A', warehouse: 'MAIN', lines: [line] }));
    expect(model.making.postIssue('B')).toEqual(OK);
    expect(left(hold)).toBe('3');
    expect(offers('C')).toEqual([['C', 'MAIN', [[1, '3', undefined, undefined]]]]);
  });

  it('a return is reversed as long as so much is left on the hold', () => {
    has([['LEG', 4]]);
    const hold = aside(4);
    without('A', 'DESK', 1, [LEGS(4)]);
    rework(hold, 3);
    offers('B');
    ok(model.making.postIssue('B'));
    ok(decide(hold, 'Use as Is', 1));
    expect(undo('B')).toEqual(OK);
    expect([left(hold), ...now('LEG')]).toEqual(['0', '1', '0', '0', '1']);
  });

  it('a receipt is not reversed while its goods went to the workshop, also when they are back (rule 216)', () => {
    const hold = reject(arrives('PANEL', 10, { id: 'R' }), 4);
    without('A', 'DESK', 1, [{ item: 'PANEL', quantity: 4, how: 'by hand' }]);
    const issued = rework(hold, 4);
    offers('B');
    expect(model.making.postIssue('B')).toEqual(OK);
    expect(undoMovement('R')).toMatchObject({ ok: false, rule: 216, tookFromHold: issued });
    expect(undo('B')).toEqual(OK);
    expect(undo(issued)).toEqual(OK);
    expect(undoMovement('R')).toEqual(OK);
    expect(statusOf(hold)).toBe('cancelled');
  });
});

describe('the checks of quality-holds.ts', () => {
  const said = (spoil: (books: QualityBooks) => void = () => undefined) => {
    const books = structuredClone(qualityBooksOf(model));
    spoil(books);
    return brokenInQuality(books);
  };

  it('say what is wrong, and nothing while all is well', () => {
    const hold = reject(arrives('PANEL', 100, { id: 'R' }), 20);
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap', 3));
    ok(undoMovement(scrapped));
    const { made: [gone] = [] } = ok(decide(hold, 'Scrap', 2));
    ok(decide(hold, 'Inspect Again', 6));
    arrives('PANEL', 10);
    expect(said()).toEqual([]);
    // Without what they spoil, each says one thing.
    expect(said(({ stock: [one] }) => void (one.waiting = '6'))).toContain('waiting of PANEL  in MAIN is 6, and should be 16');
    expect(said(({ stock: [one] }) => void (one.held = '20'))).toContain('held of PANEL  in MAIN is 20, and should be 12');
    expect(said(({ stock: [one] }) => void Object.assign(one, { onHand: '27', usable: '-1' }))).toContain('PANEL  in MAIN: 27 are on hand, less than wait and are held');
    expect(said((books) => void (books.stock = []))).toContain(`${hold} keeps goods that are not there`);
    expect(said(({ inspections: [first] }) => void (first.accepted = '81'))).toContain('accepted and rejected of IN-000001 is 100, and should be 101');
    expect(said(({ inspections: [first] }) => void (first.rows[1].result = null))).toContain('IN-000001 is done and has empty rows');
    expect(said(({ inspections: [first] }) => void (first.rows[0].note = null))).toContain('IN-000001 has a row that is not OK and does not say why');
    expect(said(({ inspections: [, second] }) => void (second.quantity = '5'))).toContain(`what goes back to be inspected from ${hold} is 5, and should be 6`);
    expect(said(({ inspections }) => void (inspections[2].quantity = '9'))).toContain(`inspected of ${model.movements().at(-1)} line 1 is 9, and should be 10`);
    expect(said(({ holds: [one] }) => void (one.decisions[0].takenBack = false))).toContain(`Scrap of ${hold} is in force, and ${scrapped} is reversed`);
    expect(said(({ holds: [one] }) => void one.decisions.splice(1, 1))).toContain(`${gone} took 2 of ${hold}, which has no such decision`);
    expect(said(({ holds: [one] }) => void (one.status = 'decided'))).toContain(`${hold} is decided with 12 left`);
    expect(said(({ documents }) => void (documents.find(({ id }) => id === 'R')!.status = 'reversed'))).toEqual(expect.arrayContaining([
      'IN-000002 waits and R is not in force', `${hold} is open, and R is not in force`,
    ]));
  });

  it('say when a return and the decisions that it took something off do not fit', () => {
    has([['LEG', 4]]);
    const hold = ok(putAside('LEG', 4)).hold!;
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 4, how: 'by hand' }]);
    const { made: [issued] = [] } = ok(decide(hold, 'Rework', 4, { order: 'A' }));
    ok(model.making.postIssue(issued));
    ok(model.making.proposeReturn('A', 'B'));
    ok(model.making.postIssue('B'));
    expect(said()).toEqual([]);
    expect(said(({ holds: [one] }) => void (one.decisions[0].takenBack = false))).toContain(`Rework of ${hold} has 0 left and is not taken back`);
    expect(said(({ holds: [one] }) => void (one.decisions[0].broughtBack![0].quantity = '3'))).toEqual([`${issued} did not take 3 of ${hold}`, `what B brought back to ${hold} is 4, and should be 3`]);
    expect(said(({ holds: [one] }) => void delete one.decisions[0].broughtBack)).toContain(`B took 4 of ${hold}, which has no such decision`);
    expect(said(({ documents }) => void (documents.find(({ id }) => id === 'B')!.status = 'reversed'))).toContain(`B brought back 4 of ${hold} and is not in force`);
  });

  it('say when the supplier, *not OK in the end* or a picture is wrong', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    ok(model.quality.fillRow(id, 1, { result: 'not OK', note: 'scratched', picture: 'A' }));
    const hold = ok(model.quality.finish(id, { rejected: 100, reason: 'material', pictures: ['B'] })).hold!;
    ok(decide(hold, 'Good after All', 40));
    expect(said()).toEqual([]);
    expect(said(({ holds: [one] }) => void (one.notOk = '100'))).toEqual([`not OK in the end of ${hold} is 100, and should be 60`]);
    expect(said(({ holds: [one] }) => void (one.partner = null))).toEqual([`${hold} names null, and ${id} names BOARD MILL`]);
    expect(said(({ holds: [one] }) => void (one.pictures = ['B', 'A']))).toEqual([`${hold} has the pictures B, A, and its rows A`]);
    expect(said((books) => void (books.suppliers![0].notOk = '100'))).toEqual(['not OK in the end of ["BOARD MILL","PANEL"] is 100, and should be 60']);
    expect(said((books) => void (books.suppliers = []))).toEqual(['inspected of ["BOARD MILL","PANEL"] is 0, and should be 100', 'not OK in the end of ["BOARD MILL","PANEL"] is 0, and should be 60']);
  });

  it('say when good goods went in the place of what waits or is held', () => {
    has([['PANEL', 30]]);
    bought('P', [['PANEL', 10]], MILL);
    const hold = reject(ok(receive([['P', 1, 10]], { ...MILL, id: 'R' })).inspections![0], 4);
    expect(sendBack('R', [[1, 6]], { id: 'B' })).toEqual(OK);
    const more = ({ documents }: QualityBooks) => void (documents.find(({ id }) => id === 'B')!.lines[0].baseQuantity = '7');
    const wrong = '4 of R line 1 wait or are held, and 3 are left of it';
    expect([said(), said(more)]).toEqual([[], [wrong]]);
    // A scrap that is taken back may leave more on the hold than on the line.
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap', 1));
    ok(undoMovement(scrapped));
    expect(said(more)).toEqual([]);
  });
});
