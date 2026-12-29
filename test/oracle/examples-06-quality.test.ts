/** The worked examples of docs/stages/06-quality/examples.md, on the model. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  bought, countOf, deliver, draftOf, free, issue, line, model, move, OK, onDay, onHand, receive, refusedBy, reopen as reopenSales, reserved, rows, sell, sendBack, setLine, sold, T, takeBack, using,
} from './bench';
import { begin as beginWithCosts } from './cost-bench';
import { bringBack, change, did, issueFor, material, recipe, reopen, step, stock, toMake, undo, without } from './making-bench';
import type { Workshop } from './maintenance';
import type { Model } from './model';
import { beginMoney, billed } from './money-bench';
import { allowedOutcomes, type Deed } from './orders';
import { beginOutside, BRIGHT, coating, receiveWork } from './outside-bench';
import { ANA, arrives, beginQuality, beginWorkshop, came, CLERK, decide, fill, finish, furnishQuality, has, INSPECTOR, lastDocument, left, lookAt, MILL, now, ok, own, paintBill, PANEL_PLAN, pass, person, putAside, QUICK, reject, statusOf, THICKNESS, undoMovement, withCaliper } from './quality-bench';

beforeEach(beginQuality);

/** What may come out when these deeds are done at once. The same function several times is one kind of deed. */
const race = <R>(prepare: () => void, deeds: ((person: number) => void)[], read: () => R) => {
  const kinds = new Map(deeds.map((deed) => [deed, ((on, someone) => using(on, () => deed(someone))) satisfies Deed]));
  const start = () => {
    beginQuality();
    prepare();
    return model;
  };
  return allowedOutcomes(start, deeds.map((deed) => kinds.get(deed)!), (on) => using(on, read));
};
const many = <F>(count: number, deed: F): F[] => Array<F>(count).fill(deed);
const newCount = (item: string, quantity: number) => {
  const id = `count of ${quantity}`;
  ok(model.startCount({ id, warehouse: 'MAIN' }));
  ok(model.enter(id, item, null, quantity));
  return id;
};
const again = (count: string, item: string, quantity: number) => {
  ok(model.enter(count, item, null, null));
  ok(model.enter(count, item, null, quantity));
};
const supplierReport = () => model.quality.bySupplier().map(({ supplier, item, inspected, notOk, percent }) => [supplier, item, inspected, notOk, percent]);

describe('receiving', () => {
  it('EX-06-101 the whole way', () => {
    const inspection = arrives('PANEL', 100);
    expect(now()).toEqual(['100', '100', '0', '0']);
    reject(inspection, 8);
    expect(model.quality.inspection(inspection)).toMatchObject({ toLookAt: '10', rows: { length: 4 }, accepted: '92', rejected: '8' });
    expect(now()).toEqual(['100', '0', '8', '92']);
    expect(own([['PANEL', 93]])).toMatchObject({ rule: 204, keptBy: ['HG-000001'], ask: ['Ana'] });
    expect(own([['PANEL', 92]])).toEqual(OK);
    expect(now()).toEqual(['8', '0', '8', '0']);
    expect(rows()).toEqual(['100', '-92']);
  });

  it('EX-06-102 what is inspected', () => {
    expect(came([['LEG', 5]])).toEqual([]);
    expect(came([['PANEL', 5]])).toHaveLength(1);
    expect(came([['PANEL', 5]], QUICK)).toEqual([]);
    expect(came([['PANEL', 5]], { partner: undefined })).toHaveLength(1);
    for (const reason of ['opening stock', 'brought back']) expect(came([['PANEL', 5]], { reason, partner: undefined })).toEqual([]);
    expect(now()).toEqual(['25', '10', '0', '15']);
    expect(now('LEG')).toEqual(['5', '0', '0', '5']);
  });

  it('EX-06-103 a receipt with three lines', () => {
    const made = came([['PANEL', 40], ['LEG', 60], ['PANEL', 10]]);
    expect(made.map((id) => model.quality.inspection(id).quantity)).toEqual(['40', '10']);
    expect(now()).toEqual(['50', '50', '0', '0']);
    expect(now('LEG')).toEqual(['60', '0', '0', '60']);
  });

  it('EX-06-104 a plan given later', () => {
    has([['LEG', 30]]);
    ok(model.quality.setItemPlans('LEG', { received: 'LOOK' }));
    arrives('LEG', 20);
    expect(now('LEG')).toEqual(['50', '20', '0', '30']);
  });

  it('EX-06-105 nobody gets what waits', () => {
    sold('A', [['PANEL', 1]]);
    const waits = expect.objectContaining({ ok: false, rule: 204, keptBy: [arrives('PANEL', 100)] });
    expect(own([['PANEL', 1]])).toEqual(waits);
    expect(issue([['PANEL', 1]], 'scrap')).toEqual(waits);
    expect(move('transfer', [['PANEL', 1]])).toEqual(waits);
    expect(deliver([['A', 1, 1]])).toEqual(waits);
  });

  it('EX-06-106 old stock beside new', () => {
    has([['PANEL', 30]]);
    arrives('PANEL', 100);
    expect(own([['PANEL', 31]])).toEqual(refusedBy(204));
    expect(own([['PANEL', 30]])).toEqual(OK);
    expect(now()).toEqual(['100', '100', '0', '0']);
  });

  it('EX-06-107 filling in batches', () => {
    for (const [number, expires] of [['L1', T(30)], ['L2', T(10)]] as const) ok(model.saveBatch({ item: 'GLUE', number, expires }));
    has([['GLUE', 10, 'L1']]);
    arrives('GLUE', 8, {}, 'L2');
    ok(model.save({ id: 'I', type: 'issue', reason: 'own use', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 12 }] }));
    ok(model.fillBatches('I'));
    expect(model.movement('I').lines.map(({ batch, quantity }) => [batch, quantity])).toEqual([['L1', '10'], [undefined, '2']]);
  });

  it('EX-06-108 forty people', () => {
    const outcomes = race(() => void reject(arrives('PANEL', 50), 20), many(40, () => void own([['PANEL', 3]])), () => [now().join(' '), rows().length - 1]);
    expect(outcomes).toEqual([['20 0 20 0', 10]]);
  });

  it('EX-06-109 finish while others wait for the goods', () => {
    const outcomes = race(() => fill(arrives('PANEL', 50), false), [
      () => void ok(model.quality.finish('IN-000001', { rejected: 15, reason: 'material' }, INSPECTOR)), ...many(40, () => void own([['PANEL', 3]])),
    ], () => ({ issued: rows().length - 1, stock: now() }));
    expect(outcomes.map(({ issued }) => issued).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const { issued, stock: [there, waiting, held] } of outcomes) expect([there, waiting, held]).toEqual([String(50 - 3 * issued), '0', '15']);
  });
});

describe('inspecting', () => {
  it('EX-06-110 how much to look at', () => {
    expect([100, 61, 30, 3, '12.345'].map((quantity) => model.quality.toLookAt('PANEL', quantity))).toEqual(['10', '7', '5', '3', '5']);
  });

  it('EX-06-111 on the limit', () => {
    ok(model.quality.savePlan({ ...PANEL_PLAN, checks: [{ ...THICKNESS, pieces: 4 }] }));
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    ['17.8', '18.2', '18.201', '17.79'].forEach((value, index) => ok(model.quality.fillRow(id, index + 1, { value, note: 'measured twice' })));
    expect(model.quality.inspection(id).rows.map(({ result }) => result)).toEqual(['OK', 'OK', 'not OK', 'not OK']);
  });

  it('EX-06-112 two panels', () => {
    const id = arrives('PANEL', 2);
    ok(model.quality.start(id));
    const { rows: its, toLookAt } = model.quality.inspection(id);
    expect(its.map(({ what, piece }) => [what, piece])).toEqual([['Surface', null], ['Thickness', 1], ['Thickness', 2]]);
    expect(toLookAt).toBe('2');
  });

  it('EX-06-113 a row without an answer', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    ok(model.quality.fillRow(id, 1, { result: 'OK' }));
    for (const row of [2, 3]) ok(model.quality.fillRow(id, row, { value: 18 }));
    expect(model.quality.finish(id)).toEqual(refusedBy(207));
  });

  it('EX-06-114 not OK, and still wanted', () => {
    const id = arrives('PANEL', 100);
    fill(id, false);
    expect(model.quality.finish(id)).toEqual(refusedBy(207));
    const { hold } = ok(model.quality.finish(id, { rejected: 100, reason: 'material' }));
    expect(now()).toEqual(['100', '0', '100', '0']);
    expect(model.quality.decide(hold!, 'Use as Is')).toEqual(refusedBy(213));
    expect(model.quality.decide(hold!, 'Use as Is', { note: 'only light scratches' })).toEqual(OK);
    expect(now()).toEqual(['100', '0', '0', '100']);
    expect(supplierReport()).toEqual([['BOARD MILL', 'PANEL', '100', '100', '100']]);
  });

  it('EX-06-115 all OK, and two broken', () => {
    const id = arrives('PANEL', 100);
    fill(id);
    expect(model.quality.finish(id, { rejected: 2 })).toEqual(refusedBy(207));
    ok(model.quality.finish(id, { rejected: 2, reason: 'damaged on the way' }));
    expect(now()).toEqual(['100', '0', '2', '98']);
  });

  it('EX-06-116 twenty people press Finish', () => {
    // Whoever comes first decides: after that it is done for all the others, in whatever order they come.
    for (let first = 1; first <= 20; first++) {
      beginQuality();
      fill(arrives('PANEL', 50));
      const press = (rejected: number) => model.quality.finish('IN-000001', { rejected, reason: 'material' }, INSPECTOR);
      expect(press(first)).toMatchObject(OK);
      for (let other = 1; other <= 20; other++) if (other !== first) expect(press(other)).toEqual(refusedBy(207));
      expect(now()).toEqual(['50', '0', String(first), String(50 - first)]);
    }
  });

  it('EX-06-117 twenty for today', () => {
    const id = arrives('PANEL', 100);
    const { inspections } = ok(model.quality.split(id, 20, INSPECTOR));
    pass(inspections![0]);
    expect(now()).toEqual(['100', '80', '0', '20']);
    expect(model.quality.split(id, 80)).toEqual(refusedBy(208));
    ok(model.quality.start(id));
    expect(model.quality.split(id, 10)).toEqual(refusedBy(208));
  });

  it('EX-06-118 a plan that changes', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.savePlan({ ...PANEL_PLAN, checks: [{ ...THICKNESS, highest: '18.3' }] }));
    ok(model.quality.start(id));
    ok(model.quality.savePlan(PANEL_PLAN));
    ok(model.quality.fillRow(id, 1, { value: '18.25' }));
    expect(model.quality.inspection(id).rows[0].result).toBe('OK');
  });

  const calibrate = (workshop: Workshop, reading?: number) => expect(workshop.finishJob('J000001', { certificate: true, reading })).toEqual(reading === undefined ? OK : { ...OK, readings: [expect.any(String)] });

  it('EX-06-119 the caliper', () => {
    const { workshop, measure } = withCaliper(T(-1));
    expect([measure('CAL-1'), measure('CAL-2'), measure()]).toEqual(many(3, refusedBy(206)));
    calibrate(workshop);
    expect(measure('CAL-1')).toEqual(OK);
    expect(withCaliper(T()).measure('CAL-1')).toEqual(OK);
  });

  it('EX-06-184 the caliper by its meter', () => {
    const { workshop, measure, yearly } = withCaliper(T());
    ok(workshop.saveEquipment({ code: 'CAL-1', responsible: 'Dana', meter: 'measurements' }));
    yearly({ every: undefined, unit: undefined, firstDue: undefined, run: 500, firstDueAt: 500 });
    const nextDue = () => workshop.plan('yearly').nextDueAt;
    expect(nextDue()).toBe('500');
    for (const [value, answer] of [[499, OK], [500, OK], [501, refusedBy(206)]] as const) {
      expect(workshop.enterReading({ equipment: 'CAL-1', value })).toMatchObject(OK);
      expect(measure('CAL-1')).toEqual(answer);
    }
    calibrate(workshop, 501);
    expect(nextDue()).toBe('1001');
    expect(measure('CAL-1')).toEqual(OK);
  });

  it('EX-06-185 the pictures of what is wrong', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id, INSPECTOR));
    const rows = [{ result: 'not OK', note: 'scratched', picture: 'A' }, { value: 18, picture: 'B' }, { value: 18 }, { value: 18 }] as const;
    rows.forEach((row, index) => ok(model.quality.fillRow(id, index + 1, row, INSPECTOR)));
    const { hold: panels } = ok(model.quality.finish(id, { rejected: 8, reason: 'material', pictures: ['C'] }, INSPECTOR));
    const { hold: oil } = ok(model.quality.finish(arrives('OIL', 5), { rejected: 1, reason: 'material', pictures: ['D'] }, INSPECTOR));
    ok(decide(oil!, 'Good after All', 1));
    expect([panels!, oil!].map((hold) => model.quality.hold(hold).pictures)).toEqual([['A', 'C'], ['D']]);
    expect(model.quality.inspection(id).rows.map(({ picture }) => picture)).toEqual(['A', 'B', null, null]);
    expect([panels!, oil!].map((hold) => model.quality.hold(hold).notOk)).toEqual(['8', '0']);
  });

  it('EX-06-120 accept several', () => {
    ok(model.saveBatch({ item: 'GLUE', number: 'L1' }));
    const ticked = [arrives('GLUE', 5, {}, 'L1'), arrives('OIL', 5), arrives('PANEL', 5)];
    expect(model.quality.accept(ticked, INSPECTOR)).toMatchObject({ ok: true, accepted: ticked.slice(0, 2), leftAlone: [{ inspection: ticked[2] }] });
    expect([now('GLUE', 'MAIN', 'L1'), now('OIL'), now()].map(([, waiting, , usable]) => [waiting, usable])).toEqual([['0', '5'], ['0', '5'], ['5', '0']]);
    expect(statusOf(ticked[2])).toBe('open');
  });

  it('EX-06-121 a look before delivery', () => {
    has([['DESK', 10]]);
    const { inspections } = ok(lookAt({ item: 'DESK', quantity: 4 }));
    expect(lookAt({ item: 'DESK', quantity: 7 })).toEqual(refusedBy(209));
    expect(now('DESK')).toEqual(['10', '4', '0', '6']);
    reject(inspections![0], 1);
    expect(now('DESK')).toEqual(['10', '0', '1', '9']);
  });
});

/** EX-06-122. Gives the two holds. */
const everyKind = (look: (what: string, first: string) => void = () => {}) => {
  const first = reject(arrives('PANEL', 100), 20);
  look('Finish', first);
  ok(decide(first, 'Good after All', 5));
  look('Good after All 5', first);
  ok(decide(first, 'Use as Is', 4));
  look('Use as Is 4', first);
  ok(decide(first, 'Scrap', 3));
  look('Scrap 3', first);
  const { inspections } = ok(decide(first, 'Inspect Again', 6));
  look('Inspect Again 6', first);
  expect(decide(first, 'Scrap', 3)).toEqual(refusedBy(213));
  const second = reject(inspections![0], 1);
  look('the second Finish', first);
  return [first, second];
};
/** A purchase order for 100 PANEL of which 8 were rejected, and the draft that sends them back. Gives the hold and the draft. */
const sentBack = (rest = { replacement: true }) => {
  bought('P', [['PANEL', 100]], MILL);
  const { inspections } = ok(receive([['P', 1, 100]], { ...MILL, id: 'R' }));
  const hold = reject(inspections![0], 8);
  const { made } = ok(decide(hold, 'Return to Supplier', undefined, rest));
  return [hold, made![0]];
};
const lower = (draft: string, quantity: number) => {
  const { of, warehouse, lines: [{ line: number, returns, replacement }] } = model.document(draft);
  return model.saveReturn({ id: draft, of: of!, warehouse, lines: [{ line: number, returns: returns!, quantity, replacement }] });
};

describe('goods that are not OK', () => {
  it('EX-06-122 every kind of decision', () => {
    const table: string[][] = [];
    const [first, second] = everyKind((what, hold) => table.push([what, ...now(), left(hold)]));
    expect(table).toEqual([
      ['Finish', '100', '0', '20', '80', '20'],
      ['Good after All 5', '100', '0', '15', '85', '15'],
      ['Use as Is 4', '100', '0', '11', '89', '11'],
      ['Scrap 3', '97', '0', '8', '89', '8'],
      ['Inspect Again 6', '97', '6', '2', '89', '2'],
      ['the second Finish', '97', '0', '3', '94', '2'],
    ]);
    expect(model.quality.holds()).toEqual([first, second]);
    expect([left(first), left(second)]).toEqual(['2', '1']);
    expect(rows()).toEqual(['100', '-3']);
  });

  it('EX-06-123 what the supplier is told', () => {
    everyKind();
    expect(supplierReport()).toEqual([['BOARD MILL', 'PANEL', '100', '15', '15']]);
  });

  it('EX-06-124 back to the supplier', () => {
    const [hold, draft] = sentBack();
    expect([...now(), line('P').open]).toEqual(['100', '0', '8', '92', '0']);
    expect(model.document(draft)).toMatchObject({ kind: 'return', of: 'R', status: 'draft', lines: [{ item: 'PANEL', quantity: '8', replacement: true }] });
    expect(model.postDocument(draft)).toEqual(OK);
    expect([...now(), line('P').open]).toEqual(['92', '0', '0', '92', '8']);
    expect(statusOf(hold)).toBe('decided');
    ok(receive([['P', 1, 8]], MILL));
    expect([...now(), line('P').open]).toEqual(['100', '8', '0', '92', '0']);
  });

  it('EX-06-125 only five fit into the van', () => {
    const [hold, draft] = sentBack();
    ok(lower(draft, 5));
    expect(model.postDocument(draft)).toEqual(OK);
    expect([now()[2], left(hold)]).toEqual(['3', '3']);
    const { made } = ok(decide(hold, 'Return to Supplier'));
    expect(model.document(made![0]).lines[0].quantity).toBe('3');
    expect(decide(hold, 'Return to Supplier')).toMatchObject({ ok: false, rule: 213, drafts: made });
    expect(decide(hold, 'Return to Supplier', 3)).toEqual(refusedBy(213));
  });

  it('EX-06-126 they would not take them', () => {
    const [hold, draft] = sentBack();
    expect(model.postDocument(draft)).toEqual(OK);
    expect(takeBack(draft)).toEqual(OK);
    expect([...now(), line('P').open]).toEqual(['100', '0', '8', '92', '0']);
    expect(model.quality.hold(hold)).toMatchObject({ status: 'open', left: '8', decisions: [{ decision: 'Return to Supplier', quantity: '8', document: draft, takenBack: true }] });
  });

  it('EX-06-127 twenty decisions at once', () => {
    const outcomes = race(() => void reject(arrives('PANEL', 20), 20), many(20, () => void decide('HG-000001', 'Scrap', 3)), () => (
      [now(), left('HG-000001'), model.quality.hold('HG-000001').decisions.length]
    ));
    expect(outcomes).toEqual([[['2', '0', '2', '0'], '2', 6]]);
  });

  it('EX-06-128 a draft that comes too late', () => {
    const hold = reject(arrives('PANEL', 100), 8);
    const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier'));
    ok(decide(hold, 'Scrap', 3));
    expect(model.post(draft)).toEqual(refusedBy(214));
    const { lines: [{ line: number, batch }], ...head } = model.movement(draft);
    ok(model.save({ ...head, lines: [{ line: number, item: 'PANEL', batch, quantity: 5 }] }));
    expect(model.post(draft)).toEqual(OK);
    expect(now()).toEqual(['92', '0', '0', '92']);
    expect(statusOf(hold)).toBe('decided');
    expect(model.movement(draft)).toMatchObject({ type: 'issue', reason: 'returned to supplier', partner: 'BOARD MILL' });
  });

  it('EX-06-129 six broken legs', () => {
    has([['LEG', 50]]);
    const { hold } = ok(putAside('LEG', 6));
    expect(now('LEG')).toEqual(['50', '0', '6', '44']);
    expect(putAside('LEG', 45)).toEqual(refusedBy(212));
    expect(decide(hold!, 'Good after All', undefined, {}, CLERK)).toEqual(refusedBy('role'));
  });

  it('EX-06-130 promised and broken', () => {
    has([['DESK', 10]]);
    sold('A', [['DESK', 9]]);
    expect(putAside('DESK', 3)).toEqual({ ok: true, hold: 'HG-000001', reservedBeyond: true });
    expect(model.available('DESK', 'MAIN')).toMatchObject({ usable: '7', reserved: '9', free: '-2' });
    expect(model.reservedBeyond()).toMatchObject([{ item: 'DESK', warehouse: 'MAIN', orders: ['A'] }]);
    expect(deliver([['A', 1, 8]])).toEqual(refusedBy(204));
    expect(deliver([['A', 1, 7]])).toEqual(OK);
    expect(now('DESK')).toEqual(['3', '0', '3', '0']);
    expect(reserved('A')).toEqual(['2']);
  });

  it('EX-06-131 bought for an order', () => {
    sold('A', [['PANEL', 10]]);
    bought('P', [['PANEL', 10, { for: { order: 'A', line: 1 } }]], MILL);
    const { inspections } = ok(receive([['P', 1, 10]], MILL));
    expect(reserved('A')).toEqual(['0']);
    const hold = reject(inspections![0], 2);
    expect(reserved('A')).toEqual(['8']);
    ok(decide(hold, 'Good after All', 2));
    expect(reserved('A')).toEqual(['10']);
  });

  it('EX-06-132 a customer brings a desk back', () => {
    has([['DESK', 3]]);
    sold('A', [['DESK', 3]]);
    ok(deliver([['A', 1, 3]], { id: 'D' }));
    const { inspections } = ok(sendBack('D', [[1, 3]]));
    expect(now('DESK')).toEqual(['3', '3', '0', '0']);
    expect(model.quality.inspection(inspections![0])).toMatchObject({ kind: 'returned by a customer', partner: 'NORTH' });
    reject(inspections![0], 1);
    expect(now('DESK')).toEqual(['3', '0', '1', '2']);
  });
});

describe('blocked batches', () => {
  it('EX-06-133 a bad batch', () => {
    ok(model.saveBatch({ item: 'GLUE', number: 'L1', expires: T(30) }));
    has([['GLUE', 10, 'L1']], { date: T(-2) });
    has([['GLUE', 4, 'L1']], { date: T(-2), to: 'SHOP' });
    expect(model.quality.block('GLUE', 'L1', 'it does not hold', ANA)).toEqual({ ok: true, onHand: [{ warehouse: 'MAIN', quantity: '10' }, { warehouse: 'SHOP', quantity: '4' }] });
    const usable = () => ['MAIN', 'SHOP'].map((warehouse) => model.available('GLUE', warehouse).usable);
    expect(usable()).toEqual(['0', '0']);
    const use = (date: string) => move('issue', [['GLUE', 1, 'L1']], { reason: 'own use', date });
    expect([use(T()), use(T(-1))]).toEqual(many(2, refusedBy(215)));
    expect(move('transfer', [['GLUE', 2, 'L1']])).toEqual(OK);
    expect(issue([['GLUE', 3, 'L1']], 'scrap')).toEqual(OK);
    arrives('GLUE', 5, {}, 'L1');
    expect(usable()).toEqual(['0', '0']);
    expect(model.quality.unblock('GLUE', 'L1', ANA)).toEqual(OK);
    expect(now('GLUE', 'MAIN', 'L1')).toEqual(['10', '5', '0', '5']);
    expect(now('GLUE', 'SHOP', 'L1')).toEqual(['6', '0', '0', '6']);
    expect(usable()).toEqual(['5', '6']);
  });

  it('EX-06-134 the other batch', () => {
    for (const [number, days, quantity] of [['L1', 5, 10], ['L2', 30, 5]] as const) {
      ok(model.saveBatch({ item: 'GLUE', number, expires: T(days) }));
      has([['GLUE', quantity, number]]);
    }
    ok(model.quality.block('GLUE', 'L1', 'it does not hold'));
    ok(model.save({ id: 'I', type: 'issue', reason: 'own use', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 7 }] }));
    ok(model.fillBatches('I'));
    expect(model.movement('I').lines.map(({ batch, quantity }) => [batch, quantity])).toEqual([['L2', '5'], [undefined, '2']]);
  });

  it('EX-06-135 blocked while it is handed out', () => {
    const outcomes = race(() => {
      ok(model.saveBatch({ item: 'GLUE', number: 'L1' }));
      has([['GLUE', 100, 'L1']]);
    }, [() => void ok(model.quality.block('GLUE', 'L1', 'it does not hold')), ...many(10, () => void own([['GLUE', 3, 'L1']]))], () => (
      { left: Number(onHand('GLUE')), later: model.ledger().filter(({ postedAt }) => postedAt > model.quality.blocked()[0].since).length }
    ));
    // As many as came before the block, none after it.
    expect(outcomes.map((one) => one.left).sort((a, b) => a - b)).toEqual([70, 73, 76, 79, 82, 85, 88, 91, 94, 97, 100]);
    for (const { later } of outcomes) expect(later).toBe(0);
  });
});

describe('reversing and counting', () => {
  it('EX-06-136 the wrong receipt', () => {
    const id = arrives('PANEL', 100, { id: 'R' });
    expect(undoMovement('R')).toEqual(OK);
    expect(now()).toEqual(['0', '0', '0', '0']);
    expect(statusOf(id)).toBe('cancelled');
  });

  it('EX-06-137 after the inspection', () => {
    const hold = reject(arrives('PANEL', 100, { id: 'R' }), 8);
    expect(undoMovement('R')).toEqual(OK);
    expect(now()).toEqual(['0', '0', '0', '0']);
    expect(statusOf(hold)).toBe('cancelled');

    beginQuality();
    reject(arrives('PANEL', 100, { id: 'R' }), 8);
    expect(own([['PANEL', 1]])).toEqual(OK);
    expect(undoMovement('R')).toEqual(refusedBy(6));
    expect(now()).toEqual(['99', '0', '8', '91']);
  });

  it('EX-06-138 after some were scrapped', () => {
    const hold = reject(arrives('PANEL', 100, { id: 'R' }), 8);
    const { made: [scrapped] = [] } = ok(decide(hold, 'Scrap', 3));
    expect(undoMovement('R')).toMatchObject({ rule: 216, tookFromHold: scrapped });
    expect(undoMovement(scrapped)).toEqual(OK);
    expect([...now(), left(hold)]).toEqual(['100', '0', '8', '92', '8']);
    expect(undoMovement('R')).toEqual(OK);
    expect(now()).toEqual(['0', '0', '0', '0']);
  });

  it('EX-06-139 reversed while it is finished', () => {
    const outcomes = race(() => fill(arrives('PANEL', 10, { id: 'R' }), false), [
      () => void model.quality.finish('IN-000001', { rejected: 4, reason: 'material' }), () => void undoMovement('R'),
    ], () => ({ stock: now(), receipt: model.movement('R').status, inspection: statusOf('IN-000001'), holds: model.quality.holds().map(statusOf) }));
    const gone = { stock: ['0', '0', '0', '0'], receipt: 'reversed' };
    expect(outcomes).toEqual([{ ...gone, inspection: 'done', holds: ['cancelled'] }, { ...gone, inspection: 'cancelled', holds: [] }]);
  });

  it('EX-06-140 counted', () => {
    reject(arrives('PANEL', 100), 20);
    expect(countOf('PANEL', 85)).toEqual(OK);
    expect(now()).toEqual(['85', '0', '20', '65']);

    beginQuality();
    const hold = reject(arrives('PANEL', 100), 20);
    const count = newCount('PANEL', 15);
    expect(model.workOut(count)).toEqual({ ok: true, again: [{ item: 'PANEL', batch: null }] });
    expect(model.postCount(count)).toMatchObject({ ok: false, rule: 217, keptBy: [hold] });
    ok(decide(hold, 'Scrap', 5, { note: 'they were not there' }));
    expect(now()).toEqual(['95', '0', '15', '80']);
    expect(model.postCount(count)).toEqual(refusedBy(22));
    again(count, 'PANEL', 15);
    expect(model.postCount(count)).toEqual(OK);
    expect(now()).toEqual(['15', '0', '15', '0']);
  });
});

/** What rule 128, which comes with part 4B, takes off on a line as rule 49 does: nobody else wants the goods here. Rule 218 takes off what waits. */
const missingFor = (order: string, item: string) => {
  const { open, reserved: taken } = line(order);
  const its = model.orders().map((id) => model.order(id)).filter(({ kind }) => kind === 'purchase').flatMap(({ id, lines }) => lines.map((one) => ({ id, ...one }))).filter((one) => one.for?.order === order);
  const coming = its.reduce((sum, one) => sum + Number(one.open), 0);
  const waiting = model.quality.inspections().map((id) => model.quality.inspection(id)).filter(({ status, item: of }) => of === item && (status === 'open' || status === 'in progress'))
    .reduce((sum, { quantity }) => sum + Number(quantity), 0);
  return Math.max(0, Number(open) - Number(taken) - Math.max(0, Number(free(item))) - coming - waiting);
};

describe('what follows from it', () => {
  it('EX-06-141 running low', () => {
    has([['PANEL', 20]]);
    ok(model.saveLevel({ item: 'PANEL', warehouse: 'MAIN', minimum: 50, target: 100 }));
    const look = () => {
      model.checkLevels();
      const { usable, projected, low, suggested } = model.levels()[0];
      return [usable, projected, low, suggested];
    };
    expect(look()).toEqual(['20', '20', true, '80']);
    const id = arrives('PANEL', 60);
    expect(look()).toEqual(['20', '80', false, null]);
    reject(id, 40);
    expect(look()).toEqual(['40', '40', true, '60']);
  });

  it('EX-06-142 what is missing for an order', () => {
    /** What the button asks for, if anything. The draft goes again: the next press would take it off. */
    const missing = (id: string) => {
      const { made } = ok(model.requestMissing('A', id));
      const asked = made!.flatMap((request) => model.request(request).lines.map(({ item, quantity }) => [item, quantity]));
      for (const request of made!) ok(model.deleteRequest(request));
      return asked;
    };
    const upToTheReceipt = () => {
      sold('A', [['PANEL', 10]]);
      bought('P', [['PANEL', 10, { for: { order: 'A', line: 1 } }]], MILL);
      return ok(receive([['P', 1, 10]], MILL)).inspections![0];
    };
    const inspection = upToTheReceipt();
    expect(missing('R1')).toEqual([]);
    const hold = reject(inspection, 4);
    expect(missing('R2')).toEqual([['PANEL', '4']]);
    // In the other case they are open on the purchase order again.
    const { made } = ok(decide(hold, 'Return to Supplier', undefined, { replacement: true }));
    ok(model.postDocument(made![0]));
    expect(missing('R3')).toEqual([]);
  });

  it("EX-06-143 a supplier's month", () => {
    ok(decide(reject(arrives('PANEL', 100), 20), 'Good after All', 5));
    pass(arrives('PANEL', 60));
    reject(arrives('PANEL', 40, { id: 'R' }), 5);
    expect(undoMovement('R')).toEqual(OK);
    expect(model.quality.bySupplier()).toEqual([{ supplier: 'BOARD MILL', item: 'PANEL', month: '2026-12', inspected: '160', notOk: '15', percent: '9.4' }]);
  });

  it('EX-06-144 who may do it', () => {
    const table = (['employee', 'clerk', 'inspector', 'quality manager'] as const).map((set) => {
      beginQuality();
      const by = person('Someone', set);
      ok(model.saveBatch({ item: 'GLUE', number: 'L1' }));
      has([['LEG', 5]]);
      const id = arrives('OIL', 5);
      const { hold } = ok(putAside('LEG', 1));
      const canFinish = [model.quality.start(id, by), model.quality.finish(id, {}, by)].map((answer) => answer.ok);
      const others = [putAside('LEG', 1, by), decide(hold!, 'Scrap', 1, {}, by), model.quality.block('GLUE', 'L1', 'it does not hold', by)].map((answer) => answer.ok);
      return [set, ...canFinish, ...others];
    });
    expect(table).toEqual([
      ['employee', false, false, false, false, false],
      ['clerk', false, false, true, false, false],
      ['inspector', true, true, true, false, false],
      ['quality manager', true, true, true, true, true],
    ]);
    // Nobody writes *waiting*: the model has no call for it.
  });
});

const assemble = (good: number, scrapped = 0, order = 'A') => did(order, 10, good, scrapped);
const pack = (good: number, scrapped = 0, order = 'A') => did(order, 20, good, scrapped);
const PACK = 20;
const look = (number: number) => {
  const { good, scrapped, toInspect, held, ready, leftToDo } = step(number);
  return { good, scrapped, waiting: String(Number(toInspect) + Number(held)), ready, leftToDo };
};
const order = () => {
  const { made, open } = model.making.order('A');
  return [onHand('DESK'), made, open];
};
/** Assembles 10 and finishes the inspection with 2 rejected; the 8 are packed. Gives the hold and the first report. */
const upToPack8 = () => {
  beginWorkshop('Assemble');
  toMake('A', 10);
  ok(did('A', 10, 10, 0, { id: 'first' }));
  const hold = reject('IN-000001', 2);
  ok(did('A', PACK, 8, 0, { id: 'pack 8' }));
  return hold;
};
const madeAgain = () => {
  const hold = upToPack8();
  ok(decide(hold, 'Scrap', 2));
  const afterScrap = look(10);
  const tooMany = assemble(3);
  const { inspections } = ok(assemble(2));
  pass(inspections![0]);
  ok(did('A', PACK, 2, 0, { id: 'pack 2' }));
  return { hold, afterScrap, tooMany };
};
const finished = () => {
  beginWorkshop('DESK');
  toMake('A', 10);
  ok(assemble(10));
  ok(did('A', PACK, 10, 0, { id: 'pack' }));
};
const deskRows = () => model.ledger().filter(({ item }) => item === 'DESK').map(({ quantity, reason, document }) => [quantity, reason, document]);

describe('in the workshop', () => {
  it('EX-06-145 between two operations', () => {
    beginWorkshop('Assemble');
    toMake('A', 10);
    expect(assemble(10)).toEqual({ ok: true, inspections: ['IN-000001'] });
    const show = () => [look(10).good, look(10).waiting, look(PACK).ready, ...order()];
    expect(show()).toEqual(['10', '10', '0', '0', '0', '10']);
    expect(pack(1)).toEqual(refusedBy(115));
    reject('IN-000001', 2);
    expect(show()).toEqual(['10', '2', '8', '0', '0', '10']);
    expect(pack(9)).toEqual(refusedBy(115));
    expect(pack(8)).toEqual(OK);
    expect(show()).toEqual(['10', '2', '0', '8', '8', '2']);
    expect([material('LEG').taken, look(10).leftToDo]).toEqual(['40', '0']);
  });

  it('EX-06-146 two are made again', () => {
    const { afterScrap, tooMany } = madeAgain();
    expect(afterScrap).toMatchObject({ good: '8', scrapped: '2', waiting: '0', leftToDo: '2' });
    expect(tooMany).toEqual(refusedBy(115));
    expect(order()).toEqual(['10', '10', '0']);
    expect([material('TOP').taken, material('LEG').taken]).toEqual(['12', '48']);
  });

  it('EX-06-147 two are repaired', () => {
    const { inspections } = ok(decide(upToPack8(), 'Inspect Again', 2));
    expect(pack(1)).toEqual(refusedBy(115));
    expect(look(10)).toMatchObject({ waiting: '2', leftToDo: '0' });
    pass(inspections![0]);
    expect(pack(2)).toEqual(OK);
    expect([onHand('DESK'), material('LEG').taken]).toEqual(['10', '40']);
  });

  it('EX-06-148 finished goods', () => {
    finished();
    const show = () => [...order(), look(PACK).good, look(PACK).waiting];
    expect(show()).toEqual(['0', '0', '10', '10', '10']);
    expect(pack(1)).toEqual(refusedBy(115));
    const hold = reject('IN-000001', 1);
    expect(show()).toEqual(['9', '9', '1', '10', '1']);
    for (const anyway of [false, true]) expect(model.making.finish('A', { anyway })).toMatchObject({ ok: false, rule: 211, keptBy: [hold] });
    ok(decide(hold, 'Use as Is', 1));
    expect(show()).toEqual(['10', '10', '0', '10', '0']);
    ok(model.making.finish('A'));
    expect(deskRows()).toEqual([['9', 'made', 'pack'], ['1', 'made', 'pack']]);
  });

  it('EX-06-149 a report taken back', () => {
    finished();
    const hold = reject('IN-000001', 1);
    expect(undo('pack')).toEqual(OK);
    expect([...order(), look(PACK).good, look(PACK).waiting]).toEqual(['0', '0', '10', '0', '0']);
    expect(statusOf(hold)).toBe('cancelled');

    finished();
    ok(decide(reject('IN-000001', 1), 'Use as Is', 1));
    expect(undo('pack')).toEqual(OK);
    expect(deskRows().map(([quantity]) => quantity)).toEqual(['9', '1', '-9', '-1']);
    expect(onHand('DESK')).toBe('0');

    finished();
    reject('IN-000001', 1);
    expect(own([['DESK', 1]])).toEqual(OK);
    expect(undo('pack')).toEqual(refusedBy(6));
    expect(onHand('DESK')).toBe('8');
  });

  it('EX-06-150 packed already', () => {
    const hold = upToPack8();
    expect(undo('first')).toEqual(refusedBy(115));
    expect(statusOf(hold)).toBe('open');
    expect(undo('pack 8')).toEqual(OK);
    expect(undo('first')).toEqual(OK);
    expect(statusOf(hold)).toBe('cancelled');
    expect(stock('TOP', 'LEG')).toEqual(['1000', '1000']);
  });

  it('EX-06-151 a batch of paint', () => {
    paintBill();
    has([['OIL', 100]], { date: T(-1) });
    toMake('A', 100, 'PAINT');
    ok(did('A', 10, 100, 0, { date: T(-1) }));
    expect(stock('OIL', 'PAINT')).toEqual(['40', '0']);
    expect(model.making.batch('PAINT', '000001')).toEqual({ item: 'PAINT', number: '000001', made: T(-1), expires: T(89) });
    const hold = reject('IN-000001', '4.5');
    expect(now('PAINT', 'MAIN', '000001')).toEqual(['95.5', '0', '0', '95.5']);
    expect(model.ledger().at(-1)).toMatchObject({ item: 'PAINT', batch: '000001', date: T(), quantity: '95.5' });
    expect([model.quality.hold(hold).isGoods, step(10).held]).toEqual([false, '4.5']);
  });

  it('EX-06-152 not while the order is changed', () => {
    beginWorkshop('Assemble');
    toMake('A', 10);
    ok(assemble(10));
    reopen('A');
    expect(finish('IN-000001')).toEqual(refusedBy(211));
    ok(model.making.release('A'));
    expect(finish('IN-000001')).toEqual(OK);
  });

  it('EX-06-153 taken apart and made again', () => {
    beginWorkshop('DESK');
    has([['DESK', 3]]);
    const { hold } = ok(putAside('DESK', 3));
    without('A', 'DESK', 3, [{ item: 'DESK', quantity: 1, how: 'by hand' }]);
    const { made } = ok(decide(hold!, 'Rework', undefined, { order: 'A' }));
    expect(model.making.postIssue(made![0])).toEqual(OK);
    expect([...now('DESK'), statusOf(hold!), material('DESK').issued]).toEqual(['0', '0', '0', '0', 'decided', '3']);
    const { inspections } = ok(did('A', 10, 3));
    expect([onHand('DESK'), step(10).toInspect]).toEqual(['0', '3']);
    pass(inspections![0]);
    expect(now('DESK')).toEqual(['3', '0', '0', '3']);
  });

  it('EX-06-189 rework and what is reserved', () => {
    model.making.install();
    has([['LEG', 10]]);
    const { hold } = ok(putAside('LEG', 2));
    sold('S', [['LEG', 4]]);
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 6, how: 'by hand' }]);
    const stands = () => {
      const { reserved: ofOrder, stillNeeded } = material('LEG');
      return [onHand('LEG'), now('LEG')[2], ofOrder, ...reserved('S'), free('LEG'), stillNeeded].map(Number);
    };
    expect(stands()).toEqual([10, 2, 4, 4, 0, 6]);
    const { made } = ok(decide(hold!, 'Rework', undefined, { order: 'A' }));
    expect(model.making.postIssue(made![0])).toEqual(OK);
    expect(stands()).toEqual([8, 0, 4, 4, 0, 4]);
    expect(undo(made![0])).toEqual(OK);
    expect(stands()).toEqual([10, 2, 4, 4, 0, 6]);
  });

  /** MAIN holds 10 LEG, 4 of them held; they go to the workshop, 2 more are issued, and 3 and 1 come back. */
  const backFromTheWorkshop = (lowered: [fromHold: number, other: number] = [3, 1]) => {
    beginQuality();
    has([['LEG', 10]]);
    const { hold } = ok(putAside('LEG', 4));
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 6, how: 'by hand' }]);
    const stands = () => {
      const { used, stillNeeded } = material('LEG');
      const [there, , held, usable] = now('LEG');
      const { left: rest, decisions } = model.quality.hold(hold!);
      return [there, held, usable, used, stillNeeded, decisions[0]?.quantity, rest].map(Number);
    };
    const { made: [rework] = [] } = ok(decide(hold!, 'Rework', 4, { order: 'A' }));
    expect(model.making.postIssue(rework)).toEqual(OK);
    const afterRework = stands();
    expect(model.making.proposeIssue('A', 'I')).toEqual({ ok: true, made: ['I-1'] });
    expect(model.making.issue('I-1').lines).toMatchObject([{ item: 'LEG', quantity: '2' }]);
    expect(model.making.postIssue('I-1')).toEqual(OK);
    const afterIssue = stands();
    expect(model.making.proposeReturn('A', 'B', ['clerk'])).toEqual({ ok: true, made: ['B'] });
    const offered = model.making.issue('B').lines;
    expect(offered.map(({ item, quantity, hold: its }) => [item, quantity, its]).sort()).toEqual([['LEG', '2', undefined], ['LEG', '4', hold]]);
    const lines = offered.map((one) => ({ ...one, quantity: one.hold === undefined ? lowered[1] : lowered[0] })).filter(({ quantity }) => quantity > 0);
    expect(model.making.saveIssue({ id: 'B', kind: 'return', order: 'A', warehouse: 'MAIN', lines }, ['clerk'])).toEqual(OK);
    expect(model.making.postIssue('B', ['clerk'])).toEqual(OK);
    return { hold: hold!, stands, afterRework, afterIssue };
  };

  it('EX-06-193 back from the workshop', () => {
    const { hold, stands, afterRework, afterIssue } = backFromTheWorkshop();
    expect([afterRework, afterIssue, stands()]).toEqual([
      [6, 0, 6, 4, 2, 4, 0],
      [4, 0, 4, 6, 0, 4, 0],
      [8, 3, 5, 2, 4, 1, 3],
    ]);
    const byHand = (quantity: number) => bringBack('A', [['LEG', quantity]]);
    expect(byHand(2)).toMatchObject({ ok: false, rule: 214, outFrom: [hold] });
    expect(byHand(1)).toEqual(OK);

    const second = backFromTheWorkshop();
    ok(decide(second.hold, 'Use as Is', 3));
    expect(now('LEG')).toEqual(['8', '0', '0', '8']);
    expect(undo('B')).toEqual(refusedBy(214));

    const third = backFromTheWorkshop([4, 0]);
    expect(now('LEG')).toEqual(['8', '0', '4', '4']);
    expect([statusOf(third.hold), left(third.hold)]).toEqual(['open', '4']);
    expect(model.quality.hold(third.hold).decisions).toMatchObject([{ decision: 'Rework', takenBack: true }]);

    const fourth = backFromTheWorkshop();
    expect(undo('I-1')).toMatchObject({ ok: false, rule: 214, outFrom: [fourth.hold] });
  });

  it('EX-06-194 two times to the workshop', () => {
    const start = () => {
      beginQuality();
      has([['LEG', 4]]);
      const hold = ok(putAside('LEG', 4)).hold!;
      without('A', 'DESK', 1, [{ item: 'LEG', quantity: 4, how: 'by hand' }]);
      const [first, second] = [1, 2].map(() => {
        const { made: [draft] = [] } = ok(decide(hold, 'Rework', 2, { order: 'A' }));
        expect(model.making.postIssue(draft)).toEqual(OK);
        return draft;
      });
      const stands = () => {
        const [there, , held] = now('LEG');
        return [there, held, left(hold), ...model.quality.hold(hold).decisions.map(({ quantity, takenBack }) => (takenBack ? 'taken back' : quantity)), material('LEG').used];
      };
      expect(stands()).toEqual(['0', '0', '0', '2', '2', '4']);
      expect(model.making.proposeReturn('A', 'B')).toEqual({ ok: true, made: ['B'] });
      const { lines } = model.making.issue('B');
      expect(lines).toMatchObject([{ item: 'LEG', quantity: '4', hold }]);
      ok(model.making.saveIssue({ id: 'B', kind: 'return', order: 'A', warehouse: 'MAIN', lines: [{ ...lines[0], quantity: 2 }] }));
      expect(model.making.postIssue('B')).toEqual(OK);
      expect(stands()).toEqual(['2', '2', '2', '2', 'taken back', '2']);
      return { first, second, stands };
    };
    const { second, stands } = start();
    expect(undo(second)).toMatchObject({ ok: false, rule: 214, returnedBy: ['B'] });
    expect(undo('B')).toEqual(OK);
    expect(stands()).toEqual(['0', '0', '0', '2', '2', '4']);
    const other = start();
    expect(undo(other.first)).toEqual(OK);
    expect(other.stands()).toEqual(['4', '4', '4', 'taken back', 'taken back', '0']);
  });

  it('EX-06-154 the next operation presses on', () => {
    const start = () => {
      beginWorkshop('Assemble');
      toMake('A', 10);
      ok(assemble(10));
      return model;
    };
    const finishIt: Deed = (on) => using(on, () => void reject('IN-000001', 4));
    const packTwo: Deed = (on) => using(on, () => void pack(2));
    const outcomes = allowedOutcomes(start, [finishIt, ...many(5, packTwo)], (on: Model) => using(on, () => look(PACK).good));
    expect(outcomes.sort()).toEqual(['0', '2', '4', '6']);
  });

  /** Rule 131 for what an order cost, over the rows with which its pieces came into stock: `making` and costs are not in one model. */
  const carried = (cost: number) => {
    const pieces = deskRows().map(([quantity]) => Number(quantity));
    const all = pieces.reduce((sum, quantity) => sum + quantity, 0);
    return pieces.map((quantity) => (cost * quantity) / all);
  };

  it('EX-06-155 what the good ones cost: 600.00 and 300.00 by hand, the pieces from the model', () => {
    finished();
    ok(decide(reject('IN-000001', 1), 'Scrap', 1));
    ok(model.making.finish('A'));
    expect(onHand('DESK')).toBe('9');
    expect(carried(900)).toEqual([900]);
    expect(look(PACK)).toMatchObject({ good: '9', scrapped: '1' });
  });
});

describe('more about goods', () => {
  it('EX-06-156 a return is not a sale', () => {
    ok(move('receipt', [['PANEL', 20]], { reason: 'opening stock', to: 'SHOP' }));
    has([['LEG', 50]]);
    const hold = reject(arrives('PANEL', 100), 8);
    const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier'));
    const { status: _, ...given } = model.movement(draft);
    const its = given.lines[0];
    for (const other of [
      { reason: 'sale', partner: 'NORTH' }, { from: 'SHOP' }, { lines: [{ ...its, item: 'LEG' }] }, { lines: [{ ...its, quantity: 9 }] },
    ]) expect(model.save({ ...given, ...other })).toEqual(refusedBy(214));
    ok(model.save({ id: 'other', type: 'issue', reason: 'own use', from: 'MAIN', lines: [{ item: 'PANEL', quantity: 1, hold }] }));
    expect(model.movement('other').lines[0].hold).toBeUndefined();
    expect(now()).toEqual(['100', '0', '8', '92']);
  });

  it('EX-06-157 a return for an order that is taken back', () => {
    sold('A', [['PANEL', 6]]);
    bought('P', [['PANEL', 6, { for: { order: 'A', line: 1 } }]], MILL);
    const hold = reject(ok(receive([['P', 1, 6]], MILL)).inspections![0], 2);
    const show = () => {
      const [there, , held, usable] = now();
      return [there, held, usable, ...reserved('A')];
    };
    expect(show()).toEqual(['6', '2', '4', '4']);
    const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier', 2));
    ok(model.postDocument(draft));
    expect(show()).toEqual(['4', '0', '4', '4']);
    expect(takeBack(draft)).toEqual(OK);
    expect(show()).toEqual(['6', '2', '4', '4']);
    ok(decide(hold, 'Good after All', 2));
    expect(show()).toEqual(['6', '0', '6', '6']);
  });

  it('EX-06-158 inspected three times, then reversed', () => {
    const [first, second] = everyKind();
    const receipt = model.quality.hold(first).source!.document;
    const { inspections: [third] = [] } = ok(decide(second, 'Inspect Again', 1));
    expect(now()).toEqual(['97', '1', '2', '94']);
    const scrapped = model.quality.hold(first).decisions.find(({ decision }) => decision === 'Scrap')!.document!;
    expect(undoMovement(receipt)).toMatchObject({ rule: 216, tookFromHold: scrapped });
    expect(undoMovement(scrapped)).toEqual(OK);
    expect(now()).toEqual(['100', '1', '5', '94']);
    expect(undoMovement(receipt)).toEqual(OK);
    expect(now()).toEqual(['0', '0', '0', '0']);
    expect([first, second, third].map(statusOf)).toEqual(['cancelled', 'cancelled', 'cancelled']);
  });

  it('EX-06-159 scrapped, and found to be good', () => {
    const hold = reject(arrives('PANEL', 100), 8);
    ok(decide(hold, 'Scrap', 3));
    const scrapped = lastDocument();
    ok(decide(hold, 'Good after All', 5));
    expect(statusOf(hold)).toBe('decided');
    expect(undoMovement(scrapped)).toEqual(OK);
    expect([statusOf(hold), left(hold), ...now()]).toEqual(['open', '3', '100', '0', '3', '97']);
  });

  it('EX-06-160 a part inspected, then the receipt reversed', () => {
    const id = arrives('PANEL', 100, { id: 'R' });
    expect(model.quality.split(id, '0.5')).toEqual(refusedBy(208));
    const { inspections: [part] = [] } = ok(model.quality.split(id, 20));
    const hold = reject(part, 5);
    expect(now()).toEqual(['100', '80', '5', '15']);
    expect(undoMovement('R')).toEqual(OK);
    expect(now()).toEqual(['0', '0', '0', '0']);
    expect([id, hold].map(statusOf)).toEqual(['cancelled', 'cancelled']);
  });

  it('EX-06-161 no caliper today', () => {
    ok(model.quality.savePlan({ ...PANEL_PLAN, checks: [{ ...THICKNESS, device: true }] }));
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    expect(model.quality.fillRow(id, 1, { value: 18 })).toEqual(refusedBy(206));
    expect(model.quality.choosePlan(id, 'LOOK', 'the caliper is away', INSPECTOR)).toEqual(refusedBy('role'));
    ok(model.quality.choosePlan(id, 'LOOK', 'the caliper is away', ANA));
    expect(model.quality.inspection(id)).toMatchObject({ status: 'open', rows: [], planNote: 'the caliper is away' });
    expect(model.quality.accept([id], INSPECTOR)).toEqual({ ok: true, accepted: [id] });
    expect(statusOf(id)).toBe('done');
    expect(now()).toEqual(['100', '0', '0', '100']);
  });

  it('EX-06-162 fewer came than the paper says', () => {
    const id = arrives('PANEL', 100);
    const count = newCount('PANEL', 90);
    expect(model.postCount(count)).toMatchObject({ ok: false, rule: 217, keptBy: [id] });
    ok(decide(reject(id, 10), 'Scrap', 10));
    again(count, 'PANEL', 90);
    expect(model.postCount(count)).toEqual(OK);
    expect(model.count(count).lines).toEqual([{ item: 'PANEL', batch: null, counted: '90', system: '90', difference: '0' }]);
    expect(now()).toEqual(['90', '0', '0', '90']);
  });

  it('EX-06-163 a closed day', () => {
    const id = arrives('PANEL', 100);
    ok(model.close(T()));
    const hold = reject(id, 8);
    expect(decide(hold, 'Good after All', 5)).toEqual(OK);
    expect(decide(hold, 'Scrap', 3)).toEqual(refusedBy(13));
    expect([...now(), left(hold)]).toEqual(['100', '0', '3', '97', '3']);
    expect(model.movements()).toHaveLength(1);
  });

  it('EX-06-164 inspecting a blocked batch', () => {
    ok(model.saveBatch({ item: 'GLUE', number: 'L1' }));
    has([['GLUE', 10, 'L1']]);
    ok(model.quality.block('GLUE', 'L1', 'it does not hold'));
    ok(putAside('GLUE', 4, CLERK, 'L1'));
    ok(lookAt({ item: 'GLUE', batch: 'L1', quantity: 3 }));
    expect(putAside('GLUE', 4, CLERK, 'L1')).toEqual(refusedBy(212));
    expect(own([['GLUE', 1, 'L1']])).toEqual(refusedBy(215));
    ok(model.quality.unblock('GLUE', 'L1'));
    expect(now('GLUE', 'MAIN', 'L1')).toEqual(['10', '3', '4', '3']);
  });

  it('EX-06-165 delivering what is left', () => {
    has([['DESK', 10]]);
    sold('A', [['DESK', 9]]);
    const { hold } = ok(putAside('DESK', 3));
    expect(model.deliver('A', 'D')).toMatchObject({ ok: true, made: ['D-1'] });
    expect(draftOf('D-1').lines).toEqual([['A', 1, '7', 'piece']]);
    ok(model.postDocument('D-1'));
    expect(model.deliver('A', 'E')).toEqual({ ok: true, made: [], keptBy: [hold] });
  });

  it('EX-06-166 broken at first sight', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    ok(model.quality.fillRow(id, 1, { result: 'not OK', note: 'wet' }));
    expect(model.quality.finish(id, { rejected: 99, reason: 'material' })).toEqual(refusedBy(207));
    ok(model.quality.finish(id, { rejected: 100, reason: 'material' }));
    expect(now()).toEqual(['100', '0', '100', '0']);
  });

  it('EX-06-167 who hears of it', () => {
    model.quality.saveKeeper('MAIN', 'Ben');
    has([['LEG', 50]]);
    const first = reject(arrives('PANEL', 10), 2);
    pass(arrives('PANEL', 10));
    reject(arrives('PANEL', 10), 1, ANA);
    const { hold } = ok(putAside('LEG', 6));
    expect(model.quality.notices()).toEqual([{ to: 'Ana', hold: first }, { to: 'Ben', hold }]);
  });

  it('EX-06-168 the second inspection does not count', () => {
    const [, second] = everyKind();
    ok(decide(second, 'Good after All', 1));
    expect(supplierReport()).toEqual([['BOARD MILL', 'PANEL', '100', '15', '15']]);
    expect(model.quality.reasons()).toEqual([{ kind: 'goods', reason: 'material', month: '2026-12', unit: 'piece', quantity: '15' }]);
  });

  it('EX-06-169 a plan that is refused', () => {
    const look1 = { what: 'Surface', kind: 'yes or no' } as const;
    const twenty = { ...THICKNESS, pieces: 20 };
    const save = (...checks: (typeof look1 | typeof twenty | (Partial<typeof THICKNESS> & { what: string; kind: 'measured' }))[]) => model.quality.savePlan({ id: 'NEW', responsible: 'Ana', checks });
    expect(save(...many(51, look1))).toEqual(refusedBy(201));
    expect(save(...many(10, twenty), look1)).toEqual(refusedBy(201));
    expect(save(...many(10, twenty))).toEqual(OK);
    expect(model.quality.savePlan({ id: 'NEW', responsible: 'Ana', checks: [{ ...THICKNESS, lowest: '18.3' }] })).toEqual(refusedBy(201));
    expect(save({ what: 'Thickness', kind: 'measured' })).toEqual(refusedBy(201));
    expect(model.quality.savePlan({ ...PANEL_PLAN, active: false })).toEqual(refusedBy(201));
  });
});

describe('more about the workshop', () => {
  it('EX-06-170 the first report taken back after two were made again', () => {
    const { hold } = madeAgain();
    for (const id of ['pack 8', 'pack 2', 'first']) expect(undo(id)).toEqual(OK);
    expect(look(10)).toMatchObject({ good: '2', scrapped: '0', waiting: '0', leftToDo: '8' });
    expect([material('TOP').taken, material('LEG').taken, onHand('DESK')]).toEqual(['2', '8', '0']);
    expect([statusOf('IN-000001'), statusOf(hold)]).toEqual(['done', 'cancelled']);
  });

  it('EX-06-171 repaired twice', () => {
    const { inspections: [second] = [] } = ok(decide(upToPack8(), 'Inspect Again', 2));
    const { inspections: [third] = [] } = ok(decide(reject(second, 1), 'Inspect Again', 1));
    expect(pack(1)).toEqual(OK);
    expect(pack(1)).toEqual(refusedBy(115));
    pass(third);
    expect(pack(1)).toEqual(OK);
    expect([onHand('DESK'), material('LEG').taken]).toEqual(['10', '40']);
  });

  it('EX-06-172 two reports, one batch', () => {
    paintBill();
    has([['OIL', 100]], { date: T(-10) });
    toMake('A', 150, 'PAINT');
    ok(did('A', 10, 100, 0, { date: T(-10) }));
    ok(did('A', 10, 50, 0, { date: T(-2) }));
    const batches = () => model.inStock().filter(({ item }) => item === 'PAINT').map(({ batch, onHand: there }) => [batch, there]);
    pass('IN-000002');
    expect(batches()).toEqual([['000001', '50']]);
    pass('IN-000001');
    expect(batches()).toEqual([['000001', '150']]);
    expect(model.making.batch('PAINT', '000001')).toMatchObject({ made: T(-10), expires: T(80) });
  });

  it('EX-06-173 too many scrapped', () => {
    const scrapTwo = () => {
      beginWorkshop('Assemble');
      toMake('A', 10);
      ok(assemble(10));
      const hold = reject('IN-000001', 2);
      ok(decide(hold, 'Scrap', 2));
      return hold;
    };
    const hold = scrapTwo();
    expect(look(10)).toMatchObject({ good: '8', scrapped: '2' });
    ok(model.quality.takeBack(hold, 1, ANA));
    expect([look(10).good, look(10).scrapped, look(10).waiting, left(hold)]).toEqual(['10', '0', '2', '2']);
    const other = scrapTwo();
    ok(assemble(2));
    expect(model.quality.takeBack(other, 1)).toEqual(refusedBy(115));
    expect(look(10)).toMatchObject({ good: '10', scrapped: '2' });
  });

  it('EX-06-174 a closed day in the workshop', () => {
    finished();
    ok(model.close(T()));
    expect(finish('IN-000001')).toEqual(refusedBy(13));
    expect(look(PACK)).toMatchObject({ good: '10', waiting: '10' });
  });

  it('EX-06-175 a plan on a reopened order', () => {
    toMake('A', 10, 'DESK', { bill: null, operations: [{ number: 10, name: 'Cut' }, { number: PACK, name: 'Pack', reported: true }] });
    expect(pack(5)).toEqual(OK);
    reopen('A');
    const give = (number: number) => change('A', ({ operations }) => ({ operations: operations.map((one) => (one.number === number ? { ...one, plan: 'LOOK' } : one)) }));
    expect(give(10)).toEqual(refusedBy(211));
    expect(give(PACK)).toEqual(OK);
    ok(model.making.release('A'));
    ok(pack(5));
    expect([onHand('DESK'), look(PACK).good, look(PACK).waiting]).toEqual(['5', '10', '5']);
  });

  it('EX-06-176 made for a customer: work orders for an order line are not in the model, what came into stock for it is', () => {
    finished();
    sold('S', [['DESK', 10]]);
    /** Rule 126, as rule 45: every row with the reason *made* is reserved, up to what is open. */
    const reservedByRule126 = () => Math.min(Number(line('S').open), deskRows().reduce((sum, [quantity]) => sum + Number(quantity), 0));
    expect(reservedByRule126()).toBe(0);
    const hold = reject('IN-000001', 1);
    expect(reservedByRule126()).toBe(9);
    ok(decide(hold, 'Use as Is', 1));
    expect(reservedByRule126()).toBe(10);
  });

  it('EX-06-177 it is there already: Make What Is Missing is not in the model, the numbers it starts from are', () => {
    ok(model.quality.setItemPlans('DESK', { received: 'LOOK' }));
    sold('A', [['DESK', 10]]);
    bought('P', [['DESK', 10, { for: { order: 'A', line: 1 } }]], MILL);
    ok(receive([['P', 1, 10]], MILL));
    // Rule 128 takes off what rule 49 does, and what is on work orders, of which there are none.
    expect(missingFor('A', 'DESK')).toBe(0);
    pass('IN-000001');
    expect(missingFor('A', 'DESK')).toBe(0);
  });

  it('EX-06-178 what came in on two days: 900.00 by hand, the rows from the model', () => {
    finished();
    const hold = reject('IN-000001', 1);
    onDay(1, () => ok(decide(hold, 'Use as Is', 1)));
    onDay(2, () => ok(model.making.finish('A')));
    expect(model.ledger().filter(({ item }) => item === 'DESK').map(({ quantity, date }) => [quantity, date])).toEqual([['9', T()], ['1', T(1)]]);
    const pieces = deskRows().map(([quantity]) => Number(quantity));
    expect(pieces.map((quantity) => (900 * quantity) / 10)).toEqual([810, 90]);
  });
});

describe('found by the second calculation', () => {
  it('EX-06-179 reserved, but not there', () => {
    const start = () => {
      beginQuality();
      has([['DESK', 10]]);
      sold('A', [['DESK', 5]]);
    };
    start();
    expect(countOf('DESK', 3)).toEqual(OK);
    expect(model.deliver('A', 'D')).toEqual({ ok: true, made: ['D-1'] });
    expect(draftOf('D-1').lines).toEqual([['A', 1, '5', 'piece']]);
    expect(model.postDocument('D-1')).toEqual(expect.objectContaining({ ok: false }));
    start();
    const { hold } = ok(putAside('DESK', 7));
    expect(model.deliver('A', 'D')).toEqual({ ok: true, made: ['D-1'], keptBy: [hold] });
    expect(draftOf('D-1').lines).toEqual([['A', 1, '3', 'piece']]);
  });

  it('EX-06-180 not OK, and nobody says why', () => {
    const id = arrives('PANEL', 100);
    ok(model.quality.start(id));
    expect(model.quality.fillRow(id, 1, { result: 'not OK' })).toEqual(OK);
    expect(model.quality.finish(id, { rejected: 100, reason: 'material' })).toEqual(refusedBy(207));
    expect(model.quality.fillRow(id, 1, { note: 'wet' })).toEqual(OK);
    expect(model.quality.finish(id, { rejected: 100, reason: 'material' })).toMatchObject(OK);
    expect(statusOf(id)).toBe('done');
  });

  it('EX-06-181 made again, and then found', () => {
    finished();
    const hold = reject('IN-000001', 2);
    const show = () => [look(10).good, look(10).leftToDo, look(PACK).good, look(PACK).scrapped, look(PACK).waiting, look(PACK).ready, onHand('DESK')];
    ok(decide(hold, 'Scrap', 2));
    expect(show()).toEqual(['10', '2', '8', '2', '0', '0', '8']);
    ok(assemble(2));
    expect(show()).toEqual(['12', '0', '8', '2', '0', '2', '8']);
    ok(model.quality.takeBack(hold, 1, ANA));
    expect(show()).toEqual(['12', '0', '10', '0', '2', '2', '8']);
    ok(decide(hold, 'Good after All', 2));
    expect(show()).toEqual(['12', '0', '10', '0', '0', '2', '10']);
    expect(pack(2)).toEqual(refusedBy(115));
  });

  it('EX-06-182 a plan that is no longer used', () => {
    const polish = { id: 'POLISH', responsible: 'Ana' };
    ok(model.quality.savePlan(polish));
    ok(model.making.save({ id: 'A', product: 'DESK', quantity: 10, from: 'MAIN', to: 'MAIN', bill: null, operations: [{ number: PACK, name: 'Pack', plan: 'POLISH' }] }));
    expect(model.quality.savePlan({ ...polish, active: false })).toEqual(OK);
    expect(model.making.release('A')).toEqual(refusedBy(201));
    expect(model.quality.setItemPlans('LEG', { received: 'POLISH' })).toEqual(refusedBy(201));
  });
});

describe('back to the supplier', () => {
  it('EX-06-215 the rest goes back on a return of its own', () => {
    has([['PANEL', 20]]);
    bought('P', [['PANEL', 100]], MILL);
    const hold = reject(ok(receive([['P', 1, 100]], { ...MILL, id: 'R' })).inspections![0], 8);
    expect(model.proposeReturn('R', 'B')).toEqual({ ok: true, made: ['B'] });
    expect(model.document('B').lines).toMatchObject([{ returns: 1, item: 'PANEL', quantity: '92' }]);
    ok(model.saveReturn({ id: 'B', of: 'R', lines: [{ line: 1, returns: 1, quantity: 100 }] }));
    expect(now()).toEqual(['120', '0', '8', '112']);
    expect(model.postDocument('B')).toMatchObject({ ok: false, rule: 204, keptBy: [hold], ask: ['Ana'] });
    ok(model.saveReturn({ id: 'B', of: 'R', lines: [{ line: 1, returns: 1, quantity: 92 }] }));
    const { made: [draft] = [] } = ok(decide(hold, 'Return to Supplier', 8));
    ok(model.saveReturn({ id: draft, of: 'R', lines: [{ line: 1, returns: 1, quantity: 8 }, { returns: 1, quantity: 92 }] }));
    expect(model.postDocument(draft)).toMatchObject({ ok: false, rule: 214, says: expect.stringMatching(/^Line 2 .*only has lines of the document it returns/) });
    ok(model.saveReturn({ id: draft, of: 'R', lines: [{ line: 1, returns: 1, quantity: 8 }] }));
    expect([model.postDocument(draft), model.postDocument('B')]).toEqual([OK, OK]);
    expect(line('P')).toMatchObject({ returned: '100' });
    expect([...now(), statusOf(hold)]).toEqual(['20', '0', '0', '20', 'decided']);

    // Without an order it is an issue, and that takes a line without a hold.
    beginQuality();
    has([['PANEL', 20]]);
    const plain = reject(arrives('PANEL', 100), 8);
    const { made: [issue] = [] } = ok(decide(plain, 'Return to Supplier', 8));
    const { status: _, ...given } = model.movement(issue);
    expect(given).toMatchObject({ type: 'issue', reason: 'returned to supplier' });
    ok(model.save({ ...given, lines: [...given.lines, { item: 'PANEL', quantity: 92 }] }));
    expect(model.post(issue)).toEqual(OK);
    expect([...now(), statusOf(plain)]).toEqual(['20', '0', '0', '20', 'decided']);
  });

  it('EX-06-187 the same hold sent back twice', () => {
    bought('P', [['PANEL', 10]], MILL);
    const hold = reject(ok(receive([['P', 1, 10]], { ...MILL, id: 'R' })).inspections![0], 8);
    const [first] = ok(decide(hold, 'Return to Supplier', 5)).made!;
    const [second] = ok(decide(hold, 'Return to Supplier')).made!;
    expect([first, second].map((id) => model.document(id).lines[0].quantity)).toEqual(['5', '3']);
    expect(decide(hold, 'Return to Supplier')).toMatchObject({ ok: false, rule: 213, drafts: [first, second] });

    beginQuality();
    const plain = reject(arrives('PANEL', 10), 8);
    expect(decide(plain, 'Return to Supplier', undefined, { replacement: true })).toEqual(refusedBy(213));
    const [issued] = ok(decide(plain, 'Return to Supplier')).made!;
    expect(model.movement(issued)).toMatchObject({ type: 'issue', reason: 'returned to supplier', lines: [{ item: 'PANEL', quantity: '8' }] });
  });
});

describe('done outside', () => {
  it.each([true, false])('EX-06-188 coated outside, and the month is closed, when scrapped pieces are paid: %s', (paysScrap) => {
    beginOutside(beginWithCosts);
    ok(model.quality.savePlan({ id: 'LOOK', responsible: 'Ana' }));
    recipe('FRAME 2', 'FRAME', [{ item: 'TUBE', quantity: 3 }], { operations: [{ number: 10, name: 'Coat', service: 'COATING', workCenter: 'COATER', plan: 'LOOK' }] });
    has([['TUBE', 300]]);
    toMake('W', 100, 'FRAME');
    coating('P', 100, { price: 2, paysScrap, operation: { order: 'W', number: 10 } });
    const hold = reject(ok(receiveWork('P', 100, 0, { id: 'R' })).inspections![0], 8);
    ok(model.close(T()));
    expect(decide(hold, 'Scrap', 3)).toEqual(paysScrap ? expect.objectContaining(OK) : refusedBy(13));
    expect([step(10, 'W').scrapped, line('P').delivered]).toEqual([paysScrap ? '3' : '0', '100']);
    // Both ways are closed, also with today open again.
    expect(model.reopen('P')).toEqual(OK);
    ok(model.close(T(-1)));
    if (paysScrap) expect(model.quality.takeBack(hold, 1)).toEqual(refusedBy(213));
    else expect(decide(hold, 'Scrap', 3)).toEqual(refusedBy(213));
  });

  it.each([false, true])('EX-06-183 coated outside, and eight are bad, when scrapped pieces are paid: %s', (paysScrap) => {
    beginOutside(beginWithCosts);
    ok(model.quality.savePlan({ id: 'LOOK', responsible: 'Ana' }));
    recipe('FRAME 2', 'FRAME', [{ item: 'TUBE', quantity: 3 }], { operations: [{ number: 10, name: 'Coat', service: 'COATING', workCenter: 'COATER', plan: 'LOOK' }] });
    has([['TUBE', 300]]);
    toMake('W', 100, 'FRAME');
    coating('P', 100, { price: 2, paysScrap, operation: { order: 'W', number: 10 } });
    const look = () => {
      const { good, scrapped, toInspect, held } = step(10, 'W');
      const { delivered, open } = line('P');
      const [{ keeps, billed, expected }] = model.costs.outside.received('P');
      expect(model.document('R').lines).toMatchObject([{ work: { good, scrapped, keeps } }]);
      return [[Number(good), Number(scrapped), Number(toInspect) + Number(held)], Number(onHand('FRAME')), [delivered, open].map(Number), Number(billed) + Number(expected)];
    };
    const [inspection] = ok(receiveWork('P', 100, 0, { id: 'R' })).inspections!;
    expect(look()).toEqual([[100, 0, 100], 0, [100, 0], 200]);
    const hold = reject(inspection, 8);
    expect(look()).toEqual([[100, 0, 8], 92, [100, 0], 200]);
    pass(ok(decide(hold, 'Inspect Again', 5)).inspections![0]);
    expect(look()).toEqual([[100, 0, 3], 97, [100, 0], 200]);
    ok(decide(hold, 'Scrap', 3));
    expect(look()).toEqual([[97, 3, 0], 97, paysScrap ? [100, 0] : [97, 3], paysScrap ? 200 : 194]);
    expect([model.quality.inspection(inspection).partner, model.quality.hold(hold).partner]).toEqual([BRIGHT, BRIGHT]);
    const coated = { item: 'FRAME', inspected: '100', notOk: '8', percent: '8' };
    expect(model.quality.bySupplier()).toEqual([{ supplier: BRIGHT, month: T().slice(0, 7), ...coated }]);
    expect(model.quality.byOperation()).toEqual([{ operation: 10, month: T().slice(0, 7), ...coated }]);
  });
});

describe('added after the acceptance', () => {
  const LEGS = (quantity: number) => ({ item: 'LEG', quantity, how: 'by hand' as const });
  const rework = (hold: string, quantity: number) => {
    const { made: [draft] = [] } = ok(decide(hold, 'Rework', quantity, { order: 'A' }));
    ok(model.making.postIssue(draft));
    return draft;
  };
  const used = () => model.making.order('A').materials.map((one) => Number(one.used));

  it('EX-06-217 two lines of one work order for the same item', () => {
    has([['LEG', 10]]);
    model.making.install();
    without('A', 'DESK', 1, [LEGS(4), LEGS(5)]);
    ok(model.making.reserve('A'));
    expect(model.making.order('A').materials.map((one) => one.reserved)).toEqual(['4', '5']);
    ok(putAside('LEG', 5));
    const { made, missing } = ok(model.making.proposeIssue('A', 'I'));
    expect(made).toEqual(['I-1']);
    expect(model.making.issue('I-1').lines).toMatchObject([{ material: 1, quantity: '4' }, { material: 2, quantity: '1' }]);
    expect(missing).toMatchObject([{ item: 'LEG' }]);
    const again = ok(model.making.proposeIssue('A', 'J'));
    expect(again).toMatchObject({ made: [], drafts: ['I-1'], missing: [{ item: 'LEG' }], keptBy: ['HG-000001'] });
  });
  it('rule 218: *Deliver* takes off what drafts hold for another line of the order, not for another order', () => {
    has([['LEG', 10]]);
    sold('S', [['LEG', 4], ['LEG', 5]]);
    ok(putAside('LEG', 5));
    ok(model.deliver('S', 'D'));
    expect(model.document('D-1').lines.map(({ quantity }) => quantity)).toEqual(['4', '1']);
    expect(ok(model.deliver('S', 'E'))).toMatchObject({ made: [], keptBy: ['HG-000001'] });
    // Who posts first is served.
    ok(model.deleteDocument('D-1'));
    sold('Z', [['LEG', 1]]);
    ok(model.deliver('Z', 'F'));
    ok(model.deliver('S', 'G'));
    expect(model.document('G-1').lines.map(({ quantity }) => quantity)).toEqual(['4', '1']);
  });

  it('EX-06-213 the same item on two materials', () => {
    has([['LEG', 4]]);
    const hold = ok(putAside('LEG', 4)).hold!;
    without('A', 'DESK', 1, [LEGS(2), LEGS(2)]);
    const first = rework(hold, 2);
    expect(used()).toEqual([2, 0]);
    const second = rework(hold, 2);
    expect(used()).toEqual([2, 2]);
    expect(ok(model.making.proposeReturn('A', 'B')).made).toEqual(['B']);
    const { kind, order, warehouse, lines } = model.making.issue('B');
    expect(lines).toMatchObject([{ material: 1, quantity: '2', hold }, { material: 2, quantity: '2', hold }]);
    ok(model.making.saveIssue({ id: 'B', kind, order, warehouse, lines: lines.slice(0, 1) }));
    ok(model.making.postIssue('B'));
    expect([onHand('LEG'), left(hold), used()]).toEqual(['2', '2', [0, 2]]);
    expect(model.quality.hold(hold).decisions.map(({ takenBack }) => takenBack)).toEqual([true, false]);
    expect(undo(first)).toMatchObject({ rule: 214, returnedBy: ['B'] });
    expect(undo(second)).toEqual(OK);
    expect([onHand('LEG'), left(hold)]).toEqual(['4', '4']);
  });

  it('EX-06-213 a return written by hand goes on the material that used goods of no hold', () => {
    has([['LEG', 7]]);
    const hold = ok(putAside('LEG', 4)).hold!;
    without('A', 'DESK', 1, [LEGS(2), LEGS(3)]);
    rework(hold, 4);
    const byHand = (kind: 'issue' | 'return', quantity: number) => {
      ok(model.making.saveIssue({ id: kind, kind, order: 'A', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity }] }));
      ok(model.making.postIssue(kind));
    };
    byHand('issue', 3);
    expect(used()).toEqual([4, 3]);
    byHand('return', 1);
    expect(used()).toEqual([4, 2]);
  });

  it('EX-06-214 a receipt that cannot be taken back', () => {
    ok(model.quality.savePlan({ id: 'LOOK', responsible: 'Ana' }));
    ok(model.quality.setItemPlans('LEG', { received: 'LOOK' }));
    bought('P', [['LEG', 4]], { partner: 'MILL' });
    const [inspection] = ok(receive([['P', 1, 4]], { id: 'R' })).inspections!;
    const hold = reject(inspection, 4);
    without('A', 'DESK', 1, [LEGS(4)]);
    const taken = rework(hold, 4);
    ok(model.making.proposeReturn('A', 'B'));
    ok(model.making.postIssue('B'));
    ok(decide(hold, 'Use as Is', 4));
    expect(undo('B')).toEqual(refusedBy(214));
    expect(undo(taken)).toMatchObject({ rule: 214, returnedBy: ['B'] });
    expect(takeBack('R')).toMatchObject({ rule: 216, tookFromHold: taken, onlyReturn: true });
    ok(sendBack('R', [[1, 4]]));
    expect(onHand('LEG')).toBe('0');
  });

  it.each([false, true])("EX-06-216 a customer's return that cannot be taken back, a replacement wanted: %s", (replacement) => {
    beginMoney();
    furnishQuality(model);
    ok(model.quality.setItemPlans('PANEL', { returned: 'LOOK' }));
    const goods = { order: 'N', line: 1 };
    // Net delivered, billed, to bill and open.
    const stands = () => {
      const { delivered, returned, open } = line('N');
      const net = Number(delivered) - Number(returned);
      const billedSoFar = Number(model.money.billed(goods));
      return [net, billedSoFar, Math.max(0, net - billedSoFar), Number(open)];
    };
    has([['PANEL', 10]]);
    sold('N', [['PANEL', 10]]);
    ok(deliver([['N', 1, 10]], { id: 'D' }));
    billed('N');
    expect(stands()).toEqual([10, 10, 0, 0]);
    const [inspection] = ok(sendBack('D', [[1, 4, { replacement }]], { id: 'B' })).inspections!;
    const hold = reject(inspection, 4);
    without('A', 'DESK', 1, [{ ...LEGS(4), item: 'PANEL' }]);
    const taken = rework(hold, 4);
    ok(model.making.proposeReturn('A', 'C'));
    ok(model.making.postIssue('C'));
    ok(decide(hold, 'Use as Is', 4));
    expect(takeBack('B')).toMatchObject({ ok: false, rule: 216, tookFromHold: taken });
    expect(undo(taken)).toMatchObject({ rule: 214, returnedBy: ['C'] });
    expect(undo('C')).toEqual(refusedBy(214));

    expect([onHand('PANEL'), stands()]).toEqual(['4', [6, 10, 0, replacement ? 4 : 0]]);
    if (!replacement) {
      reopenSales('N');
      expect(setLine('N', 1, { quantity: 14 })).toEqual(OK);
      expect(model.confirm('N')).toEqual(OK);
      expect(stands()).toEqual([6, 10, 0, 4]);
    }
    ok(deliver([['N', 1, 4]]));
    expect([onHand('PANEL'), stands()]).toEqual(['0', [10, 10, 0, 0]]);
    expect(model.money.bill('sales', ['N'], 'again')).toMatchObject({ ok: true, made: [] });
  });
});
