/** Points of rules 101 to 123 of docs/stages/04/design.md that no worked example reaches. */
import { beforeEach, describe, expect, it } from 'vitest';
import { holds, issue, model, move, OK, refusedBy, sold, T } from './bench';
import { brokenInMaking, makingBooksOf, type MakingBooks } from './making-holds';
import {
  assemble, ASSEMBLE, beginMaking, bringBack, change, check, CHECK, DESK_LINES, DESK_STEPS, did, full, issueFor, material, ok, plan, recipe, release, reopen,
  setMaterial, step, stock, toMake, undo, without,
} from './making-bench';
import type { Bill, BillLine, Operation } from './model';
import type { PermissionSet } from './roles';

beforeEach(() => beginMaking());

const bill = (lines: BillLine[], rest: Partial<Bill> = {}) => model.making.saveBill({ id: 'TOP 1', item: 'TOP', makes: 1, lines, ...rest });
const switchOff = (code: string) => expect(model.saveItem({ ...model.item(code), active: false })).toEqual(OK);
const boards = [{ item: 'BOARD', quantity: 2 }];

describe('bills', () => {
  it.each<[string, () => unknown, number]>([
    ['a service', () => bill([{ item: 'ASSEMBLY', quantity: 1 }]), 101],
    ['nothing', () => bill([{ item: 'BOARD', quantity: 0 }]), 1],
    ['a unit that the item does not have', () => bill([{ item: 'BOARD', quantity: 1, unit: 'box' }]), 2],
    ['waste above 100 %', () => bill([{ item: 'BOARD', quantity: 1, waste: '100.01' }]), 101],
    ['waste below zero', () => bill([{ item: 'BOARD', quantity: 1, waste: -1 }]), 101],
    ['waste with three decimals', () => bill([{ item: 'BOARD', quantity: 1, waste: '1.005' }]), 101],
    ['a bill that makes nothing', () => bill(boards, { makes: 0 }), 101],
    ['a bill of a service', () => model.making.saveBill({ id: 'X', item: 'ASSEMBLY', makes: 1, lines: boards }), 101],
    ['set-up below zero', () => bill(boards, { operations: [{ number: 10, setup: -1 }] }), 101],
    ['minutes below zero', () => bill(boards, { operations: [{ number: 10, minutes: -1 }] }), 101],
  ])('rule 101: %s is refused', (_, save, rule) => {
    expect(save()).toEqual(refusedBy(rule));
    expect(model.making.bills()).toEqual(['DESK 1']);
  });

  it('rule 101: waste may be 100 %, and an item with batches is taken by hand unless told otherwise', () => {
    expect(bill([{ item: 'BOARD', quantity: 1, waste: 100 }, { item: 'GLUE', quantity: 1 }])).toEqual(OK);
    expect(model.making.bill('TOP 1').lines.map(({ how }) => how)).toEqual(['when reported', 'by hand']);
    ok(model.making.activate('TOP 1'));
    toMake('A', 3, 'TOP');
    expect(material('BOARD').required).toBe('6');
  });

  it.each<[string, () => unknown]>([
    ['no line', () => bill([])],
    ['201 lines', () => bill(Array.from({ length: 201 }, () => boards[0]))],
    ['51 operations', () => bill(boards, { operations: Array.from({ length: 51 }, (_, i) => ({ number: i + 1 })) })],
    ['two operations with one number', () => bill(boards, { operations: [{ number: 10 }, { number: 10 }] })],
    ['a line on an operation that is not reported', () => bill([{ ...boards[0], operation: 10 }], { operations: [{ number: 10 }, { number: 20 }] })],
    ['a line on an operation that is not there', () => bill([{ ...boards[0], operation: 30 }], { operations: [{ number: 10 }] })],
    ['an inactive component', () => (bill(boards), switchOff('BOARD'))],
    ['an inactive product', () => (bill(boards), switchOff('TOP'))],
  ])('rule 102: Activate refuses %s', (_, prepare) => {
    prepare();
    expect(model.making.activate('TOP 1')).toEqual(refusedBy(102));
    expect(model.making.bill('TOP 1').status).toBe('draft');
  });

  it('rule 102: 200 lines and 50 operations are enough, and the last operation is reported without a mark', () => {
    ok(bill(Array.from({ length: 200 }, () => ({ ...boards[0], operation: 50 })), { operations: Array.from({ length: 50 }, (_, i) => ({ number: 50 - i })) }));
    expect(model.making.activate('TOP 1')).toEqual(OK);
    expect(model.making.bill('TOP 1').operations.filter(({ reported }) => reported).map(({ number }) => number)).toEqual([50]);
  });

  it('rule 102: a ring over three bills is refused, one that does not reach the product is not followed for ever', () => {
    recipe('PANEL 1', 'PANEL', [{ item: 'BOARD', quantity: 1 }]);
    recipe('BOARD 1', 'BOARD', [{ item: 'LEG', quantity: 1 }]);
    ok(model.making.saveBill({ id: 'LEG 1', item: 'LEG', makes: 1, lines: [{ item: 'PANEL', quantity: 1 }] }));
    expect(model.making.activate('LEG 1')).toEqual(refusedBy(102));
    // Retired, the bill of BOARD leads nowhere.
    recipe('BOARD 2', 'BOARD', [{ item: 'SCREW', quantity: 1 }]);
    expect(model.making.activate('LEG 1')).toEqual(OK);
    recipe('TOP 1', 'TOP', [{ item: 'LEG', quantity: 1 }, { item: 'BOARD', quantity: 1 }]);
    expect(model.making.activate('BOARD 1')).toEqual(refusedBy(102));
  });

  it('rule 102: a retired version is activated again as it was, also when a unit is gone since, but not with an inactive component', () => {
    recipe('LEG 1', 'LEG', [{ item: 'SCREW', quantity: 1, unit: 'box' }]);
    recipe('LEG 2', 'LEG', [{ item: 'SCREW', quantity: 7 }]);
    model.deleteUnit('SCREW', 'box');
    expect(model.making.activate('LEG 1')).toEqual(OK);
    expect(model.making.bill('LEG 1').lines[0].baseQuantity).toBe('200');
    expect(model.making.activate('LEG 1')).toEqual(refusedBy(102));
    // Rule 103: the copy converts again, and cannot.
    expect(model.making.newVersion('LEG 1', 'LEG 3')).toEqual(OK);
    expect(model.making.bill('LEG 3')).toMatchObject({ version: 3, status: 'draft' });
    expect(model.making.activate('LEG 3')).toEqual(refusedBy(102));
    switchOff('SCREW');
    expect(model.making.activate('LEG 2')).toEqual(refusedBy(102));
  });

  it('rules 101 and 103: a line in a unit that is gone stays on a draft and on a copy, with a quantity', () => {
    const line = { line: 1, item: 'SCREW', quantity: 1, unit: 'box' };
    recipe('LEG 1', 'LEG', [line]);
    model.deleteUnit('SCREW', 'box');
    ok(model.making.newVersion('LEG 1', 'LEG 2'));
    const save = (patch: Partial<BillLine>) => model.making.saveBill({ id: 'LEG 2', item: 'LEG', makes: 1, lines: [{ ...line, ...patch }] });
    expect(save({ quantity: 3 })).toEqual(OK);
    expect(save({ quantity: 0 })).toEqual(refusedBy(1));
    expect(save({ line: undefined })).toEqual(refusedBy(2));
    expect(save({ item: 'BOARD' })).toEqual(refusedBy(2));
    expect(model.making.bill('LEG 2').lines).toMatchObject([{ quantity: '3', unit: 'box' }]);
  });

  it('rule 101: may make more by is 0 to 100, on an order too', () => {
    for (const mayExceed of [-1, '100.01', '1.005']) expect(bill(boards, { mayExceed })).toEqual(refusedBy(101));
    expect(bill(boards, { mayExceed: 100 })).toEqual(OK);
    plan('A', 'DESK', 1);
    expect(change('A', () => ({ mayExceed: 101 }))).toEqual(refusedBy(101));
    expect(change('A', () => ({ mayExceed: 100 }))).toEqual(OK);
  });

  it('rule 103: an active bill is not edited, and a draft needs no new version', () => {
    const { item, makes, lines } = { item: 'DESK', makes: 1, lines: DESK_LINES };
    expect(model.making.saveBill({ id: 'DESK 1', item, makes, lines })).toEqual(refusedBy(103));
    ok(bill(boards));
    expect(model.making.newVersion('TOP 1', 'TOP 2')).toEqual(refusedBy(103));
  });
});

describe('work orders', () => {
  it('rule 103: a draft that becomes a bill of another product takes the next number of that one', () => {
    recipe('LEG 1', 'LEG', boards);
    ok(model.making.newVersion('LEG 1', 'other'));
    expect(model.making.saveBill({ id: 'other', item: 'TOP', makes: 1, lines: boards })).toEqual(OK);
    expect(model.making.bill('other')).toMatchObject({ item: 'TOP', version: 1 });
    expect(model.making.saveBill({ id: 'other', item: 'DESK', makes: 1, lines: boards })).toEqual(OK);
    expect(model.making.bill('other')).toMatchObject({ item: 'DESK', version: 2 });
    expect(model.making.saveBill({ id: 'other', item: 'DESK', makes: 2, lines: boards })).toEqual(OK);
    expect(model.making.bill('other').version).toBe(2);
    // Its number of legs is free again.
    ok(model.making.newVersion('LEG 1', 'LEG 2'));
    expect(model.making.bill('LEG 2').version).toBe(2);
    ok(model.making.activate('other'));
    expect(model.making.saveBill({ id: 'other', item: 'LEG', makes: 1, lines: boards })).toEqual(refusedBy(103));
  });

  it('rule 104: takes a bill that was activated and makes its product, and all that the bill says', () => {
    ok(bill(boards, { makes: 3, mayExceed: '12.5', operations: [{ number: 20, setup: '0.5', minutes: 10 }] }));
    plan('A', 'TOP', 4);
    expect(model.making.order('A')).toMatchObject({ bill: null, makes: '1', materials: [], operations: [] });
    const save = (id: string, bill: string) => model.making.save({ id, product: 'TOP', bill, quantity: 4, from: 'MAIN', to: 'MAIN' });
    expect(save('B', 'TOP 1')).toEqual(refusedBy(104));
    expect(save('B', 'DESK 1')).toEqual(refusedBy(104));
    expect(model.making.loadBill('A')).toEqual(refusedBy(104));
    ok(model.making.activate('TOP 1'));
    // Chosen later, a bill changes nothing until it is loaded.
    expect(save('A', 'TOP 1')).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ bill: 'TOP 1', makes: '1', mayExceed: '0', materials: [] });
    expect(model.making.loadBill('A')).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ makes: '3', mayExceed: '12.5', materials: [{ planned: '3', warehouse: 'MAIN' }] });
    // Rule 105: 0.5 + 10 × 4 ÷ 3 = 13.83.
    expect(step(20)).toMatchObject({ planned: 14, reported: true });
  });

  it('rule 104: the operations of the bill are copied by number, the last one reported', () => {
    recipe('TOP 1', 'TOP', boards, { operations: [{ number: 30 }, { number: 10, reported: true }, { number: 20 }] });
    toMake('A', 1, 'TOP');
    expect(model.making.order('A').operations.map(({ line, number, reported }) => [line, number, reported])).toEqual([[1, 10, true], [2, 20, false], [3, 30, true]]);
    // Released once, it does not load a bill again.
    reopen('A');
    expect(model.making.loadBill('A')).toEqual(refusedBy(104));
  });

  it('rules 1 and 2: the quantity of a material on an order', () => {
    plan('A', 'DESK', 1);
    expect(setMaterial('A', 'LEG', { quantity: -1 })).toEqual(refusedBy(1));
    expect(setMaterial('A', 'LEG', { quantity: '0.5' })).toEqual(refusedBy(2));
    expect(setMaterial('A', 'LEG', { quantity: 0 })).toEqual(OK);
    // Planned follows the quantity to make.
    expect(model.making.save({ id: 'A', product: 'DESK', quantity: 3, from: 'MAIN', to: 'MAIN' })).toEqual(OK);
    expect([material('TOP').planned, material('LEG').planned]).toEqual(['3', '0']);
  });

  it('rule 104: an order without a bill stays without', () => {
    plan('A', 'DESK', 1, { bill: null });
    ok(model.making.save({ id: 'A', product: 'DESK', quantity: 2, from: 'MAIN', to: 'MAIN' }));
    expect(model.making.order('A')).toMatchObject({ bill: null, quantity: '2' });
    expect(model.making.save({ id: 'A', product: 'TOP', quantity: 2, from: 'MAIN', to: 'MAIN' })).toEqual(refusedBy(104));
    release('A');
    expect(model.making.order('A')).toMatchObject({ operations: [{ line: 1, number: 10, name: 'Make', reported: true }] });
    plan('B', 'DESK', 1);
    ok(model.making.cancel('B'));
    expect(model.making.loadBill('B')).toEqual(refusedBy(104));
  });

  it('rule 104: the lines that Load Bill writes are numbered 1, 2, 3 again', () => {
    plan('A', 'DESK', 1);
    ok(change('A', ({ materials, operations }) => ({
      materials: [...materials.slice(1), { item: 'OIL', quantity: 1 }], operations: [...operations, { number: 30, reported: true }],
    })));
    expect(model.making.order('A').materials.map(({ line }) => line)).toEqual([2, 3, 4, 5]);
    ok(model.making.loadBill('A'));
    expect(model.making.order('A').materials.map(({ line, item }) => [line, item])).toEqual(DESK_LINES.map(({ item }, index) => [index + 1, item]));
    expect(model.making.order('A').operations.map(({ line, number }) => [line, number])).toEqual([[1, ASSEMBLE], [2, CHECK]]);
    // What is added next goes on from there.
    ok(change('A', ({ materials, operations }) => ({ materials: [...materials, { item: 'OIL', quantity: 1 }], operations: [...operations, { number: 30 }] })));
    expect([material('OIL').line, model.making.order('A').operations.at(-1)!.line]).toEqual([5, 3]);
  });

  it('rule 104: may make more by is that of the bill when left out, and a 0 that was typed stays 0', () => {
    recipe('TOP 1', 'TOP', boards, { mayExceed: 10 });
    plan('A', 'TOP', 1);
    plan('B', 'TOP', 1, { mayExceed: 0 });
    plan('C', 'TOP', 1, { bill: null });
    expect(['A', 'B', 'C'].map((id) => model.making.order(id).mayExceed)).toEqual(['10', '0', '0']);
  });

  it('rule 106: an order may name no warehouse for materials, but each material of a released one has its own', () => {
    plan('A', 'DESK', 10, { from: null });
    expect(model.making.order('A')).toMatchObject({ from: null, materials: DESK_LINES.map(() => ({ warehouse: null })) });
    expect(model.making.checkMaterials('A')).toMatchObject(DESK_LINES.map(() => ({ warehouse: null, there: '0' })));
    expect(model.making.release('A')).toEqual(refusedBy(106));
    ok(change('A', ({ materials }) => ({ materials: materials.map((one) => ({ ...one, warehouse: one.item === 'LEG' ? 'SHOP' : 'MAIN' })) })));
    release('A');
    // Named by materials only, a warehouse is in use all the same.
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    reopen('A');
    ok(change('A', ({ materials }) => ({ materials: [...materials, { item: 'OIL', quantity: 1 }] })));
    expect(model.making.release('A')).toEqual(refusedBy(106));
    // It asks for nothing until Release, so the order can be finished with it.
    expect(model.making.finish('A')).toEqual(OK);
    reopen('A');
    // Another warehouse for the order later is for what is added from then on.
    ok(change('A', () => ({ from: 'SHOP' })));
    expect([material('TOP').warehouse, material('OIL').warehouse]).toEqual(['MAIN', null]);
    ok(setMaterial('A', 'OIL', { warehouse: undefined }));
    expect(material('OIL').warehouse).toBe('SHOP');
    release('A');
  });

  it.each<[string, () => unknown]>([
    ['nothing to make', () => plan('A', 'DESK', 0)],
    ['an inactive product', () => (plan('A', 'DESK', 1), switchOff('DESK'))],
    ['a service as product', () => plan('A', 'ASSEMBLY', 1)],
    ['an inactive warehouse for the product', () => (model.saveWarehouse('OLD', false), plan('A', 'DESK', 1, { to: 'OLD' }))],
    ['an inactive warehouse for materials', () => (model.saveWarehouse('OLD', false), plan('A', 'DESK', 1, { from: 'OLD' }))],
    ['an inactive warehouse of one material', () => (model.saveWarehouse('OLD', false), plan('A', 'DESK', 1), setMaterial('A', 'LEG', { warehouse: 'OLD' }))],
    ['two operations with one number', () => plan('A', 'DESK', 1, { bill: null, operations: [{ number: 10 }, { number: 10 }] })],
    ['51 operations', () => plan('A', 'DESK', 1, { bill: null, operations: Array.from({ length: 51 }, (_, i) => ({ number: i })) })],
  ])('rule 106: Release refuses %s', (_, prepare) => {
    prepare();
    expect(model.making.release('A')).toEqual(refusedBy(106));
    expect(model.making.order('A')).toMatchObject({ status: 'draft', revision: 0, toMake: '0' });
  });

  it('rule 106: an order may have no materials and no dates, and Release says the first', () => {
    plan('A', 'DESK', 1, { bill: null });
    expect(model.making.release('A')).toEqual({ ok: true, withoutMaterials: true });
    expect(model.making.release('A')).toEqual(refusedBy(106));
  });

  it('rule 106: released again, only new lines are looked at for what is inactive', () => {
    model.making.saveWorkCenter({ code: 'SAW' });
    toMake('A', 1, 'DESK', { bill: null, materials: [{ item: 'LEG', quantity: 1 }], operations: [{ number: 20, workCenter: 'SAW' }] });
    switchOff('LEG');
    switchOff('DESK');
    model.making.saveWorkCenter({ code: 'SAW', active: false });
    reopen('A');
    release('A');
    reopen('A');
    ok(change('A', ({ materials }) => ({ materials: [...materials, { item: 'LEG', quantity: 1 }] })));
    expect(model.making.release('A')).toEqual(refusedBy(106));
    ok(change('A', ({ materials }) => ({ materials: materials.slice(0, 1) })));
    // A warehouse or a work center is refused as it is entered; one that is there already is not looked at.
    model.making.saveWorkCenter({ code: 'MILL', active: false });
    model.saveWarehouse('SHOP', false);
    for (const edit of [
      () => change('A', ({ operations }) => ({ operations: [...operations, { number: 10, workCenter: 'SAW' }] })),
      () => change('A', ({ operations }) => ({ operations: [{ ...operations[0], workCenter: 'MILL' }] })),
      () => change('A', () => ({ from: 'SHOP' })), () => change('A', () => ({ to: 'SHOP' })),
      () => change('A', ({ materials }) => ({ materials: [...materials, { item: 'TOP', quantity: 1, warehouse: 'SHOP' }] })),
    ]) expect(edit()).toEqual(refusedBy(106));
    ok(change('A', ({ operations }) => ({ quantity: 2, operations: [{ ...operations[0], name: 'Saw' }] })));
    release('A');
    // On a draft that was never released it is Release that refuses.
    plan('B', 'TOP', 1, { bill: null, to: 'SHOP' });
    expect(model.making.release('B')).toEqual(refusedBy(106));
  });

  it("rule 106: the product's warehouse is looked at by every Release", () => {
    toMake('A', 1, 'DESK', { bill: null, to: 'SHOP' });
    model.making.finish('A');
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    reopen('A');
    expect(model.making.release('A')).toEqual(refusedBy(106));
    ok(change('A', () => ({ to: 'MAIN' })));
    release('A');
  });

  it('rule 106: a warehouse that became inactive since stays on a reopened order, and an active work center is entered', () => {
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 1, warehouse: 'SHOP' }], { from: 'SHOP', to: 'SHOP' });
    ok(model.making.finish('A', { anyway: true }));
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    ok(model.making.saveWorkCenter({ code: 'SAW' }));
    reopen('A');
    expect(change('A', ({ operations }) => ({ quantity: 2, operations: [{ ...operations[0], workCenter: 'SAW' }] }))).toEqual(OK);
    expect(model.making.release('A')).toEqual(refusedBy(106));
    expect(change('A', () => ({ to: 'MAIN' }))).toEqual(OK);
    release('A');
    plan('B', 'DESK', 1, { bill: null, from: 'SHOP' });
    expect(model.making.release('B')).toEqual(refusedBy(106));
  });

  it('rule 104: an order that was released keeps its bill', () => {
    recipe('TOP 1', 'TOP', boards, { makes: 4, mayExceed: 10 });
    recipe('TOP 2', 'TOP', boards);
    plan('A', 'TOP', 4, { bill: 'TOP 1' });
    const save = (bill: string | null) => model.making.save({ id: 'A', product: 'TOP', quantity: 4, from: 'MAIN', to: 'MAIN', bill });
    // What the bill makes stays when the bill is emptied.
    expect(save(null)).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ bill: null, makes: '4', mayExceed: '10', materials: [{ planned: '2' }] });
    expect(save('TOP 1')).toEqual(OK);
    release('A');
    reopen('A');
    for (const other of [null, 'TOP 2']) expect(save(other)).toEqual(refusedBy(104));
    expect(save('TOP 1')).toEqual(OK);
  });

  it('what is short: materials of one item and warehouse share what is free in the order of their lines, and expired goods are not free', () => {
    holds([['LEG', 30], ['GLUE', 1, 'L0']]);
    holds([['LEG', 5]], { to: 'SHOP' });
    sold('N', [['LEG', 4]]);
    plan('A', 'DESK', 10, {
      bill: null, materials: [{ item: 'LEG', quantity: 2 }, { item: 'LEG', quantity: 1 }, { item: 'LEG', quantity: 1, warehouse: 'SHOP' }, { item: 'GLUE', quantity: '0.1' }],
    });
    expect(model.making.release('A')).toEqual({
      ok: true,
      missing: [
        { line: 2, item: 'LEG', warehouse: 'MAIN', quantity: '4' }, { line: 3, item: 'LEG', warehouse: 'SHOP', quantity: '5' }, { line: 4, item: 'GLUE', warehouse: 'MAIN', quantity: '1' },
      ],
    });
    expect(model.making.checkMaterials('A').map(({ stillNeeded, there, short }) => [stillNeeded, there, short]))
      .toEqual([['20', '20', '0'], ['10', '6', '4'], ['10', '5', '5'], ['1', '0', '1']]);
  });

  describe('rule 107: a reopened order', () => {
    beforeEach(() => {
      full();
      holds([['OIL', 5]]);
      toMake('A', 10);
    });

    it('keeps what was released of a material', () => {
      reopen('A');
      expect(model.making.save({ id: 'A', product: 'TOP', bill: null, quantity: 10, from: 'MAIN', to: 'MAIN' })).toEqual(refusedBy(104));
      expect(setMaterial('A', 'LEG', { item: 'OIL' })).toEqual(refusedBy(107));
      expect(setMaterial('A', 'LEG', { warehouse: 'SHOP' })).toEqual(refusedBy(107));
      // No document names it: how it is taken may change, and it may go. Its number is not given again.
      expect(setMaterial('A', 'LEG', { how: 'by hand' })).toEqual(OK);
      expect(change('A', ({ materials }) => ({ materials: [...materials.filter(({ item }) => item !== 'LEG'), { item: 'OIL', quantity: '0.1' }] }))).toEqual(OK);
      expect(model.making.order('A').materials.map(({ line, item }) => [line, item])).toEqual([[1, 'TOP'], [3, 'SCREW'], [4, 'GLUE'], [5, 'OIL']]);
      expect(setMaterial('A', 'OIL', { warehouse: 'SHOP' })).toEqual(OK);
    });

    it('keeps a material that a ledger row or a draft names, also after a reversal', () => {
      assemble(1, 0, { id: 'report' });
      expect(undo('report')).toEqual(OK);
      ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 4, quantity: 1 }] }));
      reopen('A');
      for (const gone of ['LEG', 'GLUE']) {
        expect(change('A', ({ materials }) => ({ materials: materials.filter(({ item }) => item !== gone) }))).toEqual(refusedBy(107));
      }
      expect(setMaterial('A', 'GLUE', { how: 'when reported' })).toEqual(refusedBy(107));
      ok(model.making.deleteIssue('I'));
      expect(change('A', ({ materials }) => ({ materials: materials.filter(({ item }) => item !== 'GLUE') }))).toEqual(OK);
    });

    const edit = (operations: (now: Operation[]) => Operation[]) => change('A', (order) => ({ operations: operations(order.operations) }));
    it('keeps the last operation as it is while a report is in force', () => {
      assemble(10, 0, { id: 'report' });
      reopen('A');
      expect(edit(([first, last]) => [first, { ...last, number: 30 }])).toEqual(refusedBy(107));
      expect(edit(([first, last]) => [{ ...first, number: 30 }, last])).toEqual(refusedBy(107));
      expect(edit(([first, last]) => [first, last, { number: 20 }])).toEqual(refusedBy(107));
      // An operation that a report names may be numbered anew, but goes on being reported.
      expect(edit(([first, last]) => [{ ...first, reported: false }, last])).toEqual(refusedBy(107));
      expect(edit(([first, last]) => [{ ...first, number: 12 }, last])).toEqual(OK);
      expect(edit((now) => [...now, { number: 15, name: 'Look' }])).toEqual(OK);
      const other = { number: 20, name: 'Other', reported: true };
      expect(edit(([first, look, last]) => [first, look, other, last])).toEqual(refusedBy(107));
      expect(edit(([first, look]) => [first, look, other])).toEqual(refusedBy(107));
      expect(edit(([first, look, last]) => [{ ...first, number: 20 }, look, last])).toEqual(refusedBy(107));
      release('A');
      expect(model.making.order('A').operations.map(({ number, good }) => [number, good])).toEqual([[12, '10'], [15, '0'], [20, '0']]);
      expect(model.making.reportOf('report').operation).toBe(12);
      expect(undo('report')).toEqual(OK);
      reopen('A');
      expect(edit((now) => [...now, { number: 30, name: 'Pack' }])).toEqual(OK);
      release('A');
    });

    it('is refused by Release when its operations in their new order break rule 115', () => {
      assemble(10);
      check(4);
      reopen('A');
      expect(edit((now) => [...now, { number: 15, name: 'Look', reported: true }])).toEqual(OK);
      expect(model.making.release('A')).toEqual(refusedBy(115));
      expect(model.making.order('A')).toMatchObject({ status: 'draft', revision: 1 });
    });

    it('is looked at again when only the percentage or an operation has changed', () => {
      assemble(10);
      check(9, 1, { id: 'scrap' });
      assemble(1);
      undo('scrap');
      const releasedWith = (patch: () => unknown) => {
        reopen('A');
        patch();
        return model.making.release('A');
      };
      expect(releasedWith(() => change('A', () => ({ mayExceed: 5 })))).toEqual(refusedBy(115));
      model.making.save({ id: 'A', product: 'DESK', quantity: 10, from: 'MAIN', to: 'MAIN', mayExceed: 10 });
      release('A');
      expect(releasedWith(() => change('A', () => ({ mayExceed: 0 })))).toEqual(refusedBy(115));
    });

    it.each<[string, () => unknown, () => unknown]>([
      ['the quantity', () => change('A', () => ({ quantity: 12 })), () => change('A', () => ({ quantity: 10 }))],
      ['an operation more', () => edit((now) => [...now, { number: 15 }]), () => edit((now) => now.filter(({ number }) => number !== 15))],
      ['a number', () => edit(([first, last]) => [{ ...first, number: 5 }, last]), () => edit(([first, last]) => [{ ...first, number: 10 }, last])],
    ])('is looked at again though the change was put back: %s', (_, there, back) => {
      assemble(10);
      check(9, 1, { id: 'scrap' });
      assemble(1);
      undo('scrap');
      // 11 are good where 10 are wanted. Another name or other minutes are no change, and Release says nothing.
      reopen('A');
      ok(edit(([first, last]) => [{ ...first, name: 'Build', minutes: 1 }, last]));
      expect(model.making.order('A').changed).toBe(false);
      release('A');
      reopen('A');
      expect(there()).toEqual(OK);
      expect(back()).toEqual(OK);
      expect(model.making.order('A').changed).toBe(true);
      ok(edit(([first, ...others]) => [{ ...first, name: 'Put together' }, ...others]));
      expect(model.making.order('A').changed).toBe(true);
      expect(model.making.release('A')).toEqual(refusedBy(115));
      ok(change('A', () => ({ quantity: 11 })));
      release('A');
      expect(model.making.order('A').changed).toBe(false);
    });

    it('stays live: open, and owed and still needed as they were released', () => {
      assemble(6);
      reopen('A');
      change('A', () => ({ quantity: 20 }));
      expect(model.making.order('A')).toMatchObject({ quantity: '20', toMake: '10', open: '10' });
      expect(material('LEG')).toMatchObject({ planned: '80', required: '40', stillNeeded: '16' });
      expect([step(ASSEMBLE), step(CHECK)]).toMatchObject([{ ready: '0', leftToDo: '0' }, { ready: '0', leftToDo: '0' }]);
      expect(model.saveWarehouse('MAIN', false)).toEqual(refusedBy(11));
    });

    it('is a released or a finished one', () => {
      reopen('A');
      expect(model.making.reopen('A')).toEqual(refusedBy(107));
      expect(model.making.changeDates('A', { due: T() })).toEqual(refusedBy(107));
      release('A');
      expect(change('A', () => ({ quantity: 1 }))).toEqual(refusedBy(107));
      ok(model.making.cancel('A'));
      expect(model.making.reopen('A')).toEqual(refusedBy(107));
    });
  });

  describe('rule 107: a draft written while the order is reopened', () => {
    beforeEach(() => {
      full();
      holds([['OIL', 5], ['BOARD', 5]]);
      toMake('A', 10);
      reopen('A');
    });
    const mark = (reported: boolean) => change('A', ({ operations: [first, ...rest] }) => ({ operations: [{ ...first, reported }, ...rest] }));

    it('issues nothing for a material that has become another item (rule 110)', () => {
      ok(change('A', ({ materials }) => ({ materials: [...materials, { item: 'OIL', quantity: 1, how: 'by hand' }] })));
      ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 5, quantity: 1 }] }));
      expect(setMaterial('A', 'OIL', { item: 'BOARD' })).toEqual(OK);
      release('A');
      expect(model.making.postIssue('I')).toEqual(refusedBy(110));
      expect(stock('OIL', 'BOARD')).toEqual(['5', '5']);
      // It holds nothing for the material either.
      ok(model.making.proposeIssue('A', 'J'));
      expect(model.making.issue('J-1').lines).toContainEqual(expect.objectContaining({ material: 5, item: 'BOARD', quantity: '5' }));
      ok(model.making.deleteIssue('J-1'));
      // Saved again, it takes the item of its material.
      ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 5, quantity: 1 }] }));
      expect(model.making.postIssue('I')).toEqual(OK);
      expect(material('BOARD')).toMatchObject({ line: 5, issued: '1' });
    });

    it('keeps the order from being released when it reports an operation that is no longer reported', () => {
      expect(mark(false)).toEqual(OK);
      ok(model.making.saveReport({ id: 'draft', order: 'A', operation: ASSEMBLE, good: 1 }));
      expect(model.making.release('A')).toEqual(refusedBy(107));
      expect(mark(false)).toEqual(refusedBy(107));
      expect(mark(true)).toEqual(OK);
      release('A');
      expect(model.making.postReport('draft')).toEqual(OK);
    });

    it('is no hindrance at an operation that never was reported', () => {
      ok(change('A', ({ operations }) => ({ operations: [...operations, { number: 15, name: 'Look' }] })));
      ok(model.making.saveReport({ id: 'draft', order: 'A', operation: 15, good: 1 }));
      ok(change('A', () => ({ quantity: 5 })));
      // It is not deleted, all the same.
      expect(change('A', ({ operations }) => ({ operations: operations.filter(({ number }) => number !== 15) }))).toEqual(refusedBy(107));
      release('A');
      expect(model.making.postReport('draft')).toEqual(refusedBy(114));
    });
  });

  it('rule 107: Change Dates leaves a date that is not given and empties one with null', () => {
    toMake('A', 1, 'DESK', { start: T(3), due: T(3) });
    expect(model.making.changeDates('A', { due: T(2) })).toEqual(refusedBy(107));
    expect(model.making.changeDates('A', { start: null })).toEqual(OK);
    expect(model.making.changeDates('A', { due: T(2) })).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ start: null, due: T(2) });
    expect(model.making.changeDates('A', { start: T(1) })).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ start: T(1), due: T(2) });
    // Saving the order leaves them too.
    reopen('A');
    ok(change('A', () => ({ quantity: 2 })));
    expect(model.making.order('A')).toMatchObject({ start: T(1), due: T(2) });
    plan('B', 'DESK', 1, { start: T(2), due: T(1) });
    expect(model.making.release('B')).toEqual(refusedBy(106));
  });

  describe('rule 108', () => {
    beforeEach(() => full());

    it('Finish names what waits, what was taken beyond the pieces, and the drafts that are left; a started draft goes', () => {
      holds([['BOARD', 9]]);
      without('A', 'TOP', 3, [{ item: 'BOARD', quantity: 3, operation: 10 }], { operations: [{ number: 10, reported: true }, { number: 20 }] });
      ok(did('A', 10, 3));
      ok(did('A', 20, 1));
      ok(model.making.start('A', 10, 'Ann', 'worked'));
      ok(model.making.report({ order: 'A', operation: 10, minutes: 5 }, 'Ann', 'x'));
      ok(model.making.start('A', 10, 'Ann', 'started'));
      ok(model.making.saveReport({ id: 'draft', order: 'A', operation: 10, good: 1 }));
      ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'BOARD', quantity: 1 }] }));
      expect(model.making.finish('A')).toEqual({ ok: true, waiting: [{ operation: 20, pieces: '2' }], drafts: ['I', 'draft'] });
      expect(model.making.reports()).not.toContain('started');
      expect(model.making.reportOf('worked').status).toBe('posted');
      expect(model.making.finish('A')).toEqual(refusedBy(108));
    });

    it('Finish names what was taken beyond the pieces, also on a reopened order', () => {
      toMake('A', 10);
      issueFor('A', [['GLUE', 1, 'L1']]);
      assemble(4);
      expect(material('SCREW')).toMatchObject({ taken: '68', beyond: '0' });
      reopen('A');
      setMaterial('A', 'SCREW', { quantity: 10 });
      release('A');
      // Due are 105 × 4 ÷ 10 = 42.
      expect(material('SCREW')).toMatchObject({ required: '105', beyond: '26', moreThanPlanned: '26' });
      reopen('A');
      expect(model.making.finish('A')).toEqual({
        ok: true, waiting: [{ operation: CHECK, pieces: '4' }], beyond: [{ line: 3, item: 'SCREW', warehouse: 'MAIN', quantity: '26' }],
      });
    });

    it('Finish is for a live order, and Cancel not for a finished one', () => {
      plan('A', 'DESK', 1);
      expect(model.making.finish('A')).toEqual(refusedBy(108));
      release('A');
      ok(model.making.finish('A'));
      expect(model.making.cancel('A')).toEqual(refusedBy(108));
      plan('B', 'DESK', 1);
      expect(model.making.cancel('B')).toEqual(OK);
      expect(model.making.release('B')).toEqual(refusedBy(106));
    });

    it('Cancel deletes the started drafts and no other, and an issue that came back is no hindrance', () => {
      toMake('A', 1);
      issueFor('A', [['GLUE', 1, 'L1']], { id: 'out' });
      expect(model.making.cancel('A')).toEqual(refusedBy(108));
      undo('out');
      ok(model.making.start('A', ASSEMBLE, 'Ann', 'started'));
      ok(model.making.saveReport({ id: 'draft', order: 'A', operation: ASSEMBLE, good: 1 }));
      expect(model.making.cancel('A')).toEqual(OK);
      expect(model.making.reports()).toEqual(['draft']);
      expect(model.making.postReport('draft')).toEqual(refusedBy(107));
    });

    it('a material that is taken when reported is settled when nothing is owed, though all of it came back', () => {
      without('A', 'DESK', 1, [{ item: 'LEG', quantity: 1 }]);
      ok(did('A', 10, 1));
      ok(bringBack('A', [['LEG', 1]]));
      expect(model.making.finish('A')).toEqual(OK);
    });

    it('a material of which some was used and brought back in full asks again', () => {
      toMake('A', 1);
      issueFor('A', [['GLUE', '0.05', 'L1']]);
      bringBack('A', [['GLUE', '0.05', 'L1']]);
      assemble(1);
      // Nothing was made yet.
      expect(model.making.finish('A')).toMatchObject(OK);
      reopen('A');
      release('A');
      check(1);
      expect(model.making.finish('A')).toEqual(refusedBy(108));
    });
  });

  it('Copy takes the order as it is now, without dates and without what was done', () => {
    full();
    toMake('A', 10, 'DESK', { start: T(), due: T(1) });
    assemble(2);
    reopen('A');
    ok(change('A', ({ materials }) => ({ quantity: 5, mayExceed: 50, materials: materials.filter(({ item }) => item !== 'GLUE').map((one) => ({ ...one, operation: CHECK })) })));
    expect(model.making.copy('A', 'B')).toEqual(OK);
    expect(model.making.order('B')).toMatchObject({
      number: 2, status: 'draft', revision: 0, bill: 'DESK 1', quantity: '5', toMake: '0', mayExceed: '50', start: null, due: null,
      materials: [{ line: 1, planned: '5', required: '0', operation: CHECK }, { line: 2, planned: '20' }, { line: 3, planned: '84' }],
      operations: [{ line: 1, good: '0' }, { line: 2 }],
    });
    // Nobody planned it: a copy does not ask for it.
    without('F', 'TOP', 1, [{ item: 'BOARD', quantity: 0 }, { item: 'LEG', quantity: 1 }]);
    ok(model.making.copy('F', 'G'));
    expect(model.making.order('G').materials.map(({ line, item }) => [line, item])).toEqual([[1, 'LEG']]);
    for (const id of ['F', 'G']) ok(model.making.cancel(id));
    // A material of no operation stays so.
    ok(model.making.save({ id: 'D', product: 'TOP', bill: null, quantity: 1, from: 'MAIN', to: 'MAIN', materials: [{ item: 'LEG', quantity: 1 }], operations: DESK_STEPS }));
    ok(model.making.copy('D', 'E'));
    ok(model.making.delete('D'));
    expect(material('LEG', 'E').operation).toBeNull();
    release('E');
    ok(model.making.cancel('E'));
    // Its lines were never released, so they are free.
    expect(setMaterial('B', 'LEG', { item: 'BOARD' })).toEqual(OK);
    expect(model.making.delete('B')).toEqual(OK);
    expect(model.making.orders()).toEqual(['A', 'F', 'G', 'E']);
    expect(model.making.delete('A')).toEqual(refusedBy(107));
    plan('C', 'DESK', 1);
    ok(model.making.cancel('C'));
    expect(model.making.delete('C')).toEqual(refusedBy(107));
  });

  it('rules 4, 11 and 50: what a bill or a work order names stays as it is', () => {
    const item = { code: 'BOARD', unit: 'piece', decimals: 0 };
    ok(bill(boards));
    // A draft bill holds the unit, and once it has been active batch tracking too.
    expect(model.saveItem({ ...item, unit: 'metre' })).toEqual(refusedBy(50));
    expect(model.saveItem({ ...item, batches: true })).toEqual(OK);
    expect(model.saveItem(item)).toEqual(OK);
    ok(model.making.activate('TOP 1'));
    expect(model.saveItem({ ...item, batches: true })).toEqual(refusedBy(4));
    model.saveItem({ code: 'NEW', unit: 'piece', decimals: 0 });
    plan('A', 'NEW', 1, { bill: null, from: 'SHOP' });
    expect(model.saveItem({ code: 'NEW', unit: 'piece', decimals: 0, batches: true })).toEqual(refusedBy(4));
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    model.saveWarehouse('SHOP');
    release('A');
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    ok(model.making.finish('A'));
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    model.saveWarehouse('SHOP');
    without('B', 'DESK', 1, [], { to: 'SHOP' });
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    expect(model.saveWarehouse('SHOP')).toEqual(OK);
    ok(model.making.cancel('B'));
    without('C', 'DESK', 1, [{ item: 'LEG', quantity: 1, warehouse: 'SHOP' }]);
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    // On an order only, as its product and as its material.
    for (const code of ['ONE', 'TWO']) model.saveItem({ code, unit: 'piece', decimals: 0 });
    plan('D', 'ONE', 1, { bill: null, materials: [{ item: 'TWO', quantity: 1 }] });
    for (const code of ['ONE', 'TWO']) {
      expect(model.saveItem({ code, unit: 'metre', decimals: 0 })).toEqual(refusedBy(4));
      expect(model.saveItem({ code, unit: 'piece', decimals: 0, batches: true })).toEqual(refusedBy(4));
    }
    // A product of a bill and a material of an order, neither of which has moved.
    expect(model.saveItem({ code: 'LEG', unit: 'piece', decimals: 0, batches: true })).toEqual(refusedBy(4));
    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: 1 }]);
    expect(model.saveItem({ code: 'PAINT', unit: 'litre', decimals: 3, shelfLife: 90 })).toEqual(refusedBy(4));
  });
});

describe('issues and returns', () => {
  /** Posts an issue or a return whose lines name an item only, and gives the material lines they went on. */
  const unnamed = (kind: 'issue' | 'return', lines: [item: string, quantity: string | number, batch?: string][], warehouse = 'MAIN') => {
    const id = `${kind} ${model.making.issues().length}`;
    ok(model.making.saveIssue({ id, kind, order: 'A', warehouse, lines: lines.map(([item, quantity, batch]) => ({ item, quantity, batch })) }));
    const answer = model.making.postIssue(id);
    return answer.ok ? model.making.issue(id).lines.map(({ material: line }) => line) : answer;
  };

  it('rule 110: lines of one issue are placed one after the other', () => {
    holds([['LEG', 100]]);
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 1, how: 'by hand' }, { item: 'LEG', quantity: 1, how: 'by hand' }]);
    expect(unnamed('issue', [['LEG', 9], ['LEG', 7], ['LEG', 3], ['LEG', 7], ['LEG', 2]])).toEqual([1, 1, 2, 2, 1]);
    expect(unnamed('issue', [['LEG', 1]])).toEqual([1]);
    expect(unnamed('return', [['LEG', 19], ['LEG', 10]])).toEqual([1, 2]);
    expect(unnamed('return', [['LEG', 1]])).toEqual(refusedBy(110));
  });

  it('rule 110: what is issued of a material taken when reported leaves it as much needed, in the same document as in the one before', () => {
    holds([['LEG', 100]]);
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 1, how: 'by hand' }, { item: 'LEG', quantity: 1 }, { item: 'LEG', quantity: 1, how: 'by hand' }]);
    ok(did('A', 10, 4));
    // Line 2 still needs 6, whatever is issued of it.
    expect(unnamed('issue', [['LEG', 10], ['LEG', 6], ['LEG', 7], ['LEG', 1]])).toEqual([1, 2, 2, 2]);
    expect(unnamed('issue', [['LEG', 1]])).toEqual([2]);
    expect(material('LEG').stillNeeded).toBe('0');
    expect(model.making.order('A').materials[1]).toMatchObject({ taken: '4', issued: '15', stillNeeded: '6' });
    ok(did('A', 10, 6));
    expect(unnamed('issue', [['LEG', 1]])).toEqual([3]);
  });

  it('rule 110: a return goes on the first line that has used so much of that batch', () => {
    holds([['GLUE', 5, 'L1']]);
    model.saveBatch({ item: 'GLUE', number: 'L2' });
    holds([['GLUE', 5, 'L2']]);
    const glue = { item: 'GLUE', quantity: 1 };
    without('A', 'DESK', 2, [glue, glue]);
    expect(unnamed('issue', [['GLUE', 2, 'L1'], ['GLUE', 1, 'L1'], ['GLUE', 1, 'L2']])).toEqual([1, 2, 2]);
    // What comes back of one batch leaves the other where it was.
    expect(unnamed('return', [['GLUE', 1, 'L2'], ['GLUE', 2, 'L1'], ['GLUE', 1, 'L1']])).toEqual([2, 1, 2]);
  });

  it('rule 8: a posted issue is not saved, filled in or deleted', () => {
    full();
    toMake('A', 10);
    ok(issueFor('A', [['LEG', 1]], { id: 'out' }));
    expect(model.making.saveIssue({ id: 'out', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [] })).toEqual(refusedBy(8));
    expect(model.making.fillBatches('out')).toEqual(refusedBy(8));
    expect(model.making.deleteIssue('out')).toEqual(refusedBy(8));
    ok(assemble(1, 0, { id: 'report' }));
    expect(model.making.deleteReport('report')).toEqual(refusedBy(8));
    ok(model.making.saveReport({ id: 'draft', order: 'A', operation: ASSEMBLE }));
    ok(model.making.deleteReport('draft'));
    expect(model.making.reports()).toEqual(['report']);
  });

  it('rule 110: something nobody planned comes from the warehouse of the issue, is added once, and the product may be it', () => {
    holds([['OIL', 5], ['DESK', 1]], { to: 'SHOP' });
    toMake('A', 10);
    expect(unnamed('issue', [['OIL', '0.2'], ['DESK', 1], ['OIL', '0.3']], 'SHOP')).toEqual([5, 6, 5]);
    expect(model.making.order('A').materials.slice(4)).toMatchObject([
      { item: 'OIL', warehouse: 'SHOP', how: 'by hand', quantity: '0', planned: '0', issued: '0.5', moreThanPlanned: '0.5', operation: null }, { item: 'DESK' },
    ]);
    // Refused as a whole: no material is added.
    expect(unnamed('issue', [['BOARD', 1]], 'SHOP')).toEqual(refusedBy(6));
    expect(model.making.order('A').materials).toHaveLength(6);
    expect(unnamed('return', [['BOARD', 1]], 'SHOP')).toEqual(refusedBy(110));
  });

  it('rule 110: a service is refused when the line is saved, and when an item has become one since', () => {
    toMake('A', 10);
    const save = (item: string, kind: 'issue' | 'return' = 'issue') => model.making.saveIssue({ id: 'I', kind, order: 'A', warehouse: 'MAIN', lines: [{ item: 'OIL', quantity: 1 }, { item, quantity: 1 }] });
    expect([save('ASSEMBLY'), save('ASSEMBLY', 'return')]).toEqual([refusedBy(110), refusedBy(110)]);
    expect(model.making.issues()).toEqual([]);
    ok(save('BOARD'));
    expect(save('ASSEMBLY')).toEqual(refusedBy(110));
    expect(model.making.issue('I').lines.map(({ item }) => item)).toEqual(['OIL', 'BOARD']);
    holds([['OIL', 1]]);
    expect(model.saveItem({ ...model.item('BOARD'), kind: 'service' })).toEqual(OK);
    expect(model.making.postIssue('I')).toEqual(refusedBy(110));
  });

  it('rule 110: an order with 200 materials takes no other, but more of those', () => {
    holds([['OIL', 5], ['LEG', 5]]);
    without('A', 'DESK', 1, Array.from({ length: 200 }, () => ({ item: 'LEG', quantity: 1 })));
    expect(unnamed('issue', [['OIL', 1]])).toEqual(refusedBy(110));
    expect(unnamed('issue', [['LEG', 1]])).toEqual([1]);
  });

  it('rule 110: the ledger reasons, a date before the release, and another item than that of the material', () => {
    holds([['GLUE', 5, 'L1'], ['LEG', 5]], { date: T(-5) });
    toMake('A', 10);
    expect(issueFor('A', [['GLUE', 1, 'L1']], { date: T(-3), id: 'out' })).toEqual(OK);
    expect(bringBack('A', [['GLUE', '0.4', 'L1']], { date: T(-2), warehouse: 'SHOP' })).toEqual(OK);
    expect(model.ledger().slice(2).map(({ reason, quantity, warehouse, date }) => [reason, quantity, warehouse, date])).toEqual([
      ['used in making', '-1', 'MAIN', T(-3)], ['brought back', '0.4', 'SHOP', T(-2)],
    ]);
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 4, item: 'LEG', quantity: 1 }] })).toEqual(refusedBy(110));
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity: 1, unit: 'box' }] })).toEqual(refusedBy(2));
    expect(model.making.postIssue('out')).toEqual(refusedBy(8));
    // Rules 10, 11, 12 and 15.
    const post = (lines: [string, number, string?][], rest = {}) => issueFor('A', lines, rest);
    expect(post([])).toEqual(refusedBy(10));
    model.saveWarehouse('OLD', false);
    expect(post([['LEG', 1]], { warehouse: 'OLD' })).toEqual(refusedBy(11));
    expect(post([['LEG', 1]], { date: T(1) })).toEqual(refusedBy(12));
    expect(post([['GLUE', 1]])).toEqual(refusedBy(15));
    expect(post([['LEG', 1]], { date: T(-6) })).toEqual(refusedBy(14));
  });

  it('rule 42: an issue does not take what is reserved for others, and neither does the reversal of a return', () => {
    holds([['LEG', 10]]);
    toMake('A', 10);
    issueFor('A', [['LEG', 4]]);
    bringBack('A', [['LEG', 4]], { id: 'back' });
    sold('N', [['LEG', 8]]);
    expect(issueFor('A', [['LEG', 3]])).toEqual(refusedBy(42));
    expect(undo('back')).toEqual(refusedBy(42));
    expect(issueFor('A', [['LEG', 2]])).toEqual(OK);
  });

  const linesOf = (id: string) => model.making.issue(id).lines.map((one) => [one.material, one.quantity]);
  it('rule 112: one draft for each warehouse, only of what is issued by hand, and never what is reserved or in other drafts', () => {
    holds([['LEG', 10], ['BOARD', 9]]);
    holds([['LEG', 3]], { to: 'SHOP' });
    sold('N', [['LEG', 2]]);
    const byHand = { quantity: 1, how: 'by hand' as const };
    const materials = [{ item: 'LEG', ...byHand }, { item: 'LEG', ...byHand, warehouse: 'SHOP' }, { item: 'LEG', ...byHand }, { item: 'BOARD', quantity: 1 }];
    without('A', 'DESK', 5, materials);
    without('B', 'DESK', 5, materials.slice(0, 1));
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'B', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity: 1 }] }));
    // Free are 10 − 2 reserved − 1 on the draft of B = 7: 5 for line 1, 2 for line 3.
    // What is made does not cover everything: that is said too.
    expect(model.making.proposeIssue('A', 'J')).toEqual({
      ok: true, made: ['J-1', 'J-2'], missing: [{ line: 2, item: 'LEG', warehouse: 'SHOP', quantity: '2' }, { line: 3, item: 'LEG', warehouse: 'MAIN', quantity: '3' }],
    });
    expect([linesOf('J-1'), linesOf('J-2')]).toEqual([[[1, '5'], [3, '2']], [[2, '3']]]);
    expect(model.making.issue('J-2').warehouse).toBe('SHOP');
    expect(model.making.proposeIssue('A', 'K')).toEqual({
      ok: true, made: [], drafts: ['J-1', 'J-2', 'I'],
      missing: [{ line: 2, item: 'LEG', warehouse: 'SHOP', quantity: '2' }, { line: 3, item: 'LEG', warehouse: 'MAIN', quantity: '3' }],
    });
    expect(model.making.proposeIssue('B', 'K')).toMatchObject({ made: [], drafts: ['I', 'J-1'] });
    // What is short is named beside the drafts that have it all; nothing at all is missing of a material that has its draft.
    ok(model.making.deleteIssue('I'));
    without('C', 'DESK', 1, [{ item: 'BOARD', ...byHand }, { item: 'LEG', ...byHand }]);
    expect(model.making.proposeIssue('C', 'K')).toEqual({ ok: true, made: ['K-1'] });
    expect(linesOf('K-1')).toEqual([[1, '1'], [2, '1']]);
    expect(model.making.proposeIssue('C', 'L')).toEqual({ ok: true, made: [], drafts: ['K-1'] });
    ok(model.making.postIssue('K-1'));
    expect(model.making.proposeIssue('C', 'L')).toEqual({ ok: true, made: [] });
    without('D', 'DESK', 1, [{ item: 'SCREW', ...byHand }]);
    expect(model.making.proposeIssue('D', 'L')).toEqual({ ok: true, made: [], missing: [{ line: 1, item: 'SCREW', warehouse: 'MAIN', quantity: '1' }] });
    reopen('A');
    expect(model.making.proposeIssue('A', 'K')).toEqual(refusedBy(107));
  });

  it('rule 112: a draft whose line names an item only holds for the material that posting would choose, from any warehouse', () => {
    holds([['LEG', 100]]);
    without('A', 'DESK', 5, [{ item: 'LEG', quantity: 1, how: 'by hand' }, { item: 'LEG', quantity: 2, how: 'by hand' }]);
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'SHOP', lines: [{ item: 'LEG', quantity: 5 }, { item: 'LEG', quantity: 4 }] }));
    // A draft return holds nothing.
    ok(model.making.saveIssue({ id: 'R', kind: 'return', order: 'A', warehouse: 'MAIN', lines: [{ material: 2, quantity: 3 }] }));
    ok(model.making.proposeIssue('A', 'J'));
    expect(linesOf('J-1')).toEqual([[2, '6']]);
  });

  it('rule 112: a draft whose lines go on a material taken when reported holds nothing for the one after it', () => {
    holds([['LEG', 100]]);
    without('A', 'DESK', 5, [{ item: 'LEG', quantity: 1 }, { item: 'LEG', quantity: 2, how: 'by hand' }]);
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 1, quantity: 7 }, { item: 'LEG', quantity: 4 }] }));
    ok(model.making.proposeIssue('A', 'J'));
    expect(linesOf('J-1')).toEqual([[2, '10']]);
    ok(model.making.postIssue('I'));
    expect(model.making.issue('I').lines.map(({ material: line }) => line)).toEqual([1, 1]);
  });

  it('rule 112: what a draft of the order holds is not taken off twice, and a draft of more than is needed makes none', () => {
    holds([['LEG', 10], ['BOARD', 9]]);
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 1, how: 'by hand' }]);
    const draft = (id: string, order: string, item: string, quantity: number) => ok(model.making.saveIssue({ id, kind: 'issue', order, warehouse: 'MAIN', lines: [{ item, quantity }] }));
    draft('I', 'A', 'LEG', 4);
    expect(model.making.proposeIssue('A', 'J')).toEqual({ ok: true, made: ['J-1'] });
    expect(linesOf('J-1')).toEqual([[1, '6']]);
    without('B', 'DESK', 2, [{ item: 'BOARD', quantity: 1, how: 'by hand' }]);
    draft('K', 'B', 'BOARD', 5);
    expect(model.making.proposeIssue('B', 'L')).toEqual({ ok: true, made: [], drafts: ['K'] });
    // Nothing is needed any more, so its draft is not named either.
    ok(issueFor('B', [['BOARD', 2]]));
    expect(model.making.proposeIssue('B', 'L')).toEqual({ ok: true, made: [] });
  });

  it('rule 112: a draft lowers what is needed from any warehouse, and what is there only in its own', () => {
    holds([['LEG', 10]]);
    holds([['LEG', 20]], { to: 'SHOP' });
    const byHand = { item: 'LEG', quantity: 1, how: 'by hand' as const };
    const draft = (id: string, order: string, warehouse: string, line: { material?: number; item?: string; quantity: number }) =>
      ok(model.making.saveIssue({ id, kind: 'issue', order, warehouse, lines: [line] }));
    without('A', 'DESK', 12, [byHand]);
    draft('I', 'A', 'SHOP', { item: 'LEG', quantity: 5 });
    draft('J', 'A', 'MAIN', { item: 'LEG', quantity: 1 });
    // Needed are 12 − 5 − 1, there are 10 − 1.
    ok(model.making.proposeIssue('A', 'K'));
    expect(linesOf('K-1')).toEqual([[1, '6']]);
    for (const id of ['J', 'K-1']) ok(model.making.deleteIssue(id));

    // Two drafts of the order are taken by their numbers: the first fills line 1, so the second is for line 2.
    without('B', 'DESK', 4, [byHand, byHand]);
    draft('L', 'B', 'SHOP', { item: 'LEG', quantity: 4 });
    draft('M', 'B', 'SHOP', { item: 'LEG', quantity: 1 });
    ok(model.making.proposeIssue('B', 'N'));
    expect(linesOf('N-1')).toEqual([[2, '3']]);
    ok(model.making.deleteIssue('N-1'));

    // What another order holds in MAIN is not free, unless that order is finished or cancelled.
    without('C', 'DESK', 10, [byHand]);
    const left = (order: string) => {
      const answer = model.making.proposeIssue('C', 'X');
      for (const id of answer.ok ? answer.made ?? [] : []) ok(model.making.deleteIssue(id));
      return [order, answer.ok && answer.missing?.map(({ quantity }) => quantity)];
    };
    without('D', 'DESK', 3, [byHand]);
    draft('O', 'D', 'MAIN', { item: 'LEG', quantity: 3 });
    expect(left('live')).toEqual(['live', ['3']]);
    reopen('D');
    expect(left('reopened')).toEqual(['reopened', ['3']]);
    ok(model.making.finish('D'));
    expect(left('finished')).toEqual(['finished', undefined]);
    without('E', 'DESK', 3, [byHand]);
    draft('P', 'E', 'MAIN', { item: 'LEG', quantity: 20 });
    // More than there is: nothing is free, and not less than nothing.
    expect(left('greedy')).toEqual(['greedy', ['10']]);
    ok(model.making.cancel('E'));
    expect(left('cancelled')).toEqual(['cancelled', undefined]);
    expect(model.making.saveIssue({ id: 'P', kind: 'issue', order: 'E', warehouse: 'MAIN', lines: [] })).toEqual(refusedBy(110));
    expect(model.making.saveReport({ id: 'R', order: 'E', operation: 10 })).toEqual(refusedBy(110));
  });

  it('rule 113: Return leaves out what drafts hold, line by line and batch by batch', () => {
    model.saveBatch({ item: 'GLUE', number: 'L2' });
    holds([['GLUE', 9, 'L1'], ['GLUE', 9, 'L2']]);
    const glue = { item: 'GLUE', quantity: 1 };
    without('A', 'DESK', 3, [glue, glue]);
    ok(model.making.saveIssue({ id: 'out', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [
      { material: 1, quantity: 3, batch: 'L1' }, { material: 2, quantity: 2, batch: 'L1' }, { material: 2, quantity: 1, batch: 'L2' },
    ] }));
    ok(model.making.postIssue('out'));
    const draft = (id: string, ...lines: { material?: number; item?: string; quantity: number; batch: string }[]) =>
      ok(model.making.saveIssue({ id, kind: 'return', order: 'A', warehouse: 'SHOP', lines }));
    // Without a material: 2 go on line 1, the next 2 on line 2, as 1 is left on line 1. The draft issue is another matter.
    draft('one', { item: 'GLUE', quantity: 2, batch: 'L1' });
    draft('two', { item: 'GLUE', quantity: 2, batch: 'L1' });
    ok(model.making.saveIssue({ id: 'issue', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 2, quantity: 1, batch: 'L2' }] }));
    ok(model.making.proposeReturn('A', 'B'));
    expect(model.making.issue('B').lines.map(({ material: line, batch, quantity }) => [line, batch, quantity])).toEqual([[1, 'L1', '1'], [2, 'L2', '1']]);
    // More than is out: no line, and the draft is named.
    draft('B', { material: 1, quantity: 9, batch: 'L1' }, { material: 2, quantity: 9, batch: 'L2' });
    expect(model.making.proposeReturn('A', 'C')).toEqual({ ok: true, made: [], drafts: ['one', 'B', 'two'] });
  });

  it('rule 113: without a warehouse on the order, Return makes a draft for each one that its materials name', () => {
    full();
    holds([['LEG', 10]], { to: 'SHOP' });
    // GLUE and TOP come from MAIN, the legs between them from SHOP.
    without('A', 'DESK', 1, [
      { item: 'GLUE', quantity: 2, warehouse: 'MAIN' }, { item: 'LEG', quantity: 4, how: 'by hand', warehouse: 'SHOP' }, { item: 'TOP', quantity: 1, how: 'by hand', warehouse: 'MAIN' },
    ], { from: null });
    expect(model.making.proposeReturn('A', 'none')).toEqual({ ok: true, made: [] });
    // The legs are fetched from MAIN after all, and go back to where the order has them.
    ok(issueFor('A', [['GLUE', 2, 'L1'], ['LEG', 4], ['TOP', 1]]));
    expect(model.making.proposeReturn('A', 'B')).toEqual({ ok: true, made: ['B-1', 'B-2'] });
    expect(['B-1', 'B-2'].map(model.making.issue)).toMatchObject([
      { kind: 'return', warehouse: 'MAIN', lines: [{ material: 1, batch: 'L1', quantity: '2' }, { material: 3, quantity: '1' }] },
      { kind: 'return', warehouse: 'SHOP', lines: [{ material: 2, quantity: '4' }] },
    ]);
    expect(model.making.proposeReturn('A', 'C')).toEqual({ ok: true, made: [], drafts: ['B-1', 'B-2'] });
    ok(model.making.deleteIssue('B-1'));
    ok(model.making.postIssue('B-2'));
    expect([model.onHand('LEG', 'MAIN'), model.onHand('LEG', 'SHOP')]).toEqual(['996', '14']);
    // One warehouse left, and still a name of its own.
    expect(model.making.proposeReturn('A', 'C')).toEqual({ ok: true, made: ['C-1'] });
  });

  it('rule 113: a batch that has expired comes back', () => {
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T(5) });
    holds([['GLUE', 1, 'L2']]);
    toMake('A', 10);
    ok(issueFor('A', [['GLUE', 1, 'L2']]));
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T(-1) });
    expect(bringBack('A', [['GLUE', 1, 'L2']])).toEqual(OK);
  });

  it('rule 113: Return proposes, for each batch, what was issued and has not come back', () => {
    full();
    model.saveBatch({ item: 'GLUE', number: 'K9' });
    holds([['GLUE', 1, 'K9']]);
    toMake('A', 10);
    assemble(10);
    expect(model.making.proposeReturn('A', 'B0')).toEqual({ ok: true, made: [] });
    issueFor('A', [['GLUE', '0.5', 'L1'], ['GLUE', '0.3', 'K9'], ['LEG', 2]]);
    bringBack('A', [['GLUE', '0.1', 'L1']]);
    expect(model.making.proposeReturn('A', 'B')).toEqual({ ok: true, made: ['B'] });
    expect(model.making.issue('B')).toMatchObject({
      kind: 'return', warehouse: 'MAIN',
      lines: [{ item: 'LEG', quantity: '2' }, { item: 'GLUE', batch: 'K9', quantity: '0.3' }, { item: 'GLUE', batch: 'L1', quantity: '0.4' }],
    });
    expect(model.making.fillBatches('B')).toEqual(refusedBy(17));
    expect(model.making.postIssue('B')).toEqual(OK);
    // Taken materials can come back too: 40 legs were taken.
    expect(bringBack('A', [['LEG', 41]])).toEqual(refusedBy(113));
    expect(bringBack('A', [['LEG', 40]])).toEqual(OK);
    expect(model.making.proposeReturn('A', 'C')).toEqual({ ok: true, made: [] });
  });
});

describe('reports', () => {
  beforeEach(() => full());

  it.each<[string, Parameters<typeof assemble>]>([
    ['pieces below zero', [-1, 0, { minutes: 5 }]],
    ['scrap below zero', [1, -1]],
    ['half a desk', [0.5]],
    ['half a minute', [1, 0, { minutes: 0.5 }]],
    ['minutes below zero', [1, 0, { minutes: -1 }]],
    ['a reason that is none', [1, 1, { reason: 'weather' }]],
    ['nothing at all', [0]],
  ])('rule 114: %s is refused', (_, report) => {
    toMake('A', 10);
    expect(assemble(...report)).toEqual(refusedBy(114));
    expect(step(ASSEMBLE)).toMatchObject({ good: '0', scrapped: '0', minutesReported: 0 });
  });

  it('rule 114: a report without pieces and minutes takes what is owed, and is refused when there is nothing to take', () => {
    beginMaking();
    full({ LEG: 3 });
    toMake('A', 10);
    ok(assemble(1, 0, { anyway: true }));
    expect(material('LEG').owed).toBe('1');
    expect(assemble(0)).toEqual(refusedBy(114));
    // Only minutes: posted, although nothing is there.
    expect(assemble(0, 0, { minutes: 5 })).toEqual(OK);
    holds([['LEG', 5]]);
    expect(check(0)).toEqual(refusedBy(114));
    expect(assemble(0)).toEqual(OK);
    expect([material('LEG').taken, ...stock('LEG')]).toEqual(['4', '4']);
  });

  it('rule 115: more may be made only at the first operation, down to whole pieces, and scrap has no limit', () => {
    recipe('TOP 1', 'TOP', [{ item: 'LEG', quantity: 1 }], { mayExceed: '19.99', operations: DESK_STEPS });
    toMake('A', 10, 'TOP');
    expect(assemble(12)).toEqual(refusedBy(115));
    expect(assemble(11, 30)).toEqual(OK);
    expect(check(12)).toEqual(refusedBy(115));
    expect(check(11)).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ made: '11', open: '0' });
    expect(assemble(0, 5)).toEqual(OK);
    expect(assemble(1)).toEqual(refusedBy(115));
  });

  it('rule 115: what is wanted is looked at only when good rises', () => {
    toMake('A', 10);
    ok(assemble(10));
    ok(check(9, 1, { id: 'scrap' }));
    ok(assemble(1));
    ok(undo('scrap'));
    expect(step(ASSEMBLE)).toMatchObject({ good: '11', leftToDo: '0' });
    expect(assemble(0, 1)).toEqual(OK);
    expect(assemble(0, 0, { minutes: 5 })).toEqual(OK);
    expect(assemble(1)).toEqual(refusedBy(115));
  });

  it('rule 116: a material without an operation belongs to the first reported one, wherever it stands', () => {
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 1 }, { item: 'TOP', quantity: 1, operation: 20 }], {
      operations: [{ number: 30 }, { number: 20, reported: true }, { number: 10, reported: false }],
    });
    ok(did('A', 20, 3));
    expect([material('LEG').taken, material('TOP').taken]).toEqual(['3', '3']);
    ok(did('A', 30, 1, 1));
    expect([material('LEG').stillNeeded, material('TOP').stillNeeded]).toEqual(['8', '8']);
  });

  it('rule 116: Report anyway takes no more than is there on any later day, or than is free', () => {
    holds([['BOARD', 10]], { date: T(-4) });
    expect(move('issue', [['BOARD', 7]], { date: T(-2) })).toEqual(OK);
    holds([['BOARD', 20]]);
    without('A', 'TOP', 20, [{ item: 'BOARD', quantity: 1 }]);
    expect(did('A', 10, 5, 0, { date: T(-3) })).toMatchObject({ ok: false, rule: 116, allows: '3', short: [{ item: 'BOARD', asked: '5', onHand: '3' }] });
    expect(did('A', 10, 5, 0, { date: T(-3), anyway: true })).toEqual(OK);
    expect(material('BOARD')).toMatchObject({ taken: '3', owed: '2' });
    sold('N', [['BOARD', 14]]);
    // 20 on hand, 14 reserved: 6 are free and 2 are owed.
    expect(did('A', 10, 5)).toMatchObject({ ok: false, allows: '4' });
    expect(did('A', 10, 10, 0, { anyway: true })).toEqual(OK);
    expect(material('BOARD')).toMatchObject({ taken: '9', owed: '6' });
    expect(did('A', 10, 1)).toMatchObject({ ok: false, allows: '0', short: [{ asked: '7', onHand: '0' }] });
  });

  it('rule 116: the pieces that the stock allows count in the decimals of the product, over all materials and warehouses', () => {
    holds([['BOARD', 5], ['OIL', 1]]);
    holds([['BOARD', 1]], { to: 'SHOP' });
    without('A', 'PAINT', '7.5', [{ item: 'BOARD', quantity: 1 }, { item: 'BOARD', quantity: '1', warehouse: 'SHOP' }, { item: 'OIL', quantity: '0.75' }]);
    // The litre of OIL is enough for 1.333. The board in SHOP is one of 8 for 7.5 pieces, so for 0.9375.
    expect(did('A', 10, 4, '0.001')).toMatchObject({ allows: '0.937', short: [{ item: 'BOARD', warehouse: 'SHOP' }, { item: 'OIL' }] });
    expect(did('A', 10, '0.937')).toEqual(OK);
  });

  it('rule 109: a material of the second operation is needed again for what is scrapped there, not before', () => {
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 1, operation: CHECK }], { operations: DESK_STEPS });
    ok(assemble(5, 3));
    expect(material('LEG')).toMatchObject({ stillNeeded: '10', owed: '0' });
    ok(check(3, 2));
    expect(material('LEG')).toMatchObject({ taken: '5', stillNeeded: '7' });
  });

  it('rule 117: the ledger rows of a report, materials first, and the rules of a stock movement', () => {
    toMake('A', 2, 'DESK', { to: 'SHOP' });
    ok(assemble(2, 0, { id: 'first' }));
    ok(check(2, 0, { id: 'second' }));
    const rows = model.ledger().filter(({ document }) => ['first', 'second'].includes(document));
    expect(rows.map(({ item, warehouse, line, reason, quantity }) => [item, warehouse, line, reason, quantity])).toEqual([
      ['TOP', 'MAIN', 1, 'used in making', '-2'], ['LEG', 'MAIN', 2, 'used in making', '-8'], ['SCREW', 'MAIN', 3, 'used in making', '-34'], ['DESK', 'SHOP', 0, 'made', '2'],
    ]);
    expect(model.making.postReport('first')).toEqual(refusedBy(8));
    expect(model.making.saveReport({ id: 'first', order: 'A', operation: ASSEMBLE, good: 1 })).toEqual(refusedBy(8));
  });

  it('rule 118: a batch with a ledger row is taken as it is, one without gets both dates, and only the last operation of a product with batches takes a number', () => {
    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: 0.6 }]);
    holds([['OIL', 50]], { date: T(-9) });
    toMake('A', 50, 'PAINT');
    model.saveBatch({ item: 'PAINT', number: 'OLD', expires: T(3) });
    model.saveBatch({ item: 'PAINT', number: 'NEW', expires: T(3) });
    holds([['PAINT', 1, 'OLD']]);
    expect(did('A', 10, 1, 0, { batch: 'OLD', date: T(-1) })).toEqual(OK);
    expect(did('A', 10, 1, 0, { batch: 'NEW', date: T(-1) })).toEqual({ ok: true, replacedExpiry: T(3) });
    expect(model.making.batch('PAINT', 'OLD')).toEqual({ item: 'PAINT', number: 'OLD', expires: T(3) });
    expect(model.making.batch('PAINT', 'NEW')).toEqual({ item: 'PAINT', number: 'NEW', made: T(-1), expires: T(89) });
    // No shelf life: no expiry.
    toMake('B', 5, 'PANEL', { bill: null, number: 1234567 });
    ok(did('B', 10, 1));
    expect(model.making.batch('PANEL', '1234567')).toEqual({ item: 'PANEL', number: '1234567', made: T() });
    toMake('C', 5);
    expect(model.making.order('C').number).toBe(1234568);
    for (const pieces of [[1], [0, 1]]) expect(did('C', ASSEMBLE, pieces[0], pieces[1], { batch: 'X' })).toEqual(refusedBy(15));
    ok(did('C', ASSEMBLE, 1));
    expect(did('C', CHECK, 1, 0, { batch: 'X' })).toEqual(refusedBy(15));
    toMake('D', 5, 'PANEL', { bill: null, operations: DESK_STEPS });
    for (const pieces of [[1], [0, 1]]) expect(did('D', ASSEMBLE, pieces[0], pieces[1], { batch: 'X' })).toEqual(refusedBy(118));
    // Nothing good: no batch is made.
    ok(did('B', 10, 0, 1, { batch: 'SCRAP' }));
    expect(() => model.making.batch('PANEL', 'SCRAP')).toThrow();
  });

  it('rule 118: a number of blanks counts as none', () => {
    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: 0.6 }]);
    holds([['OIL', 50]]);
    toMake('A', 50, 'PAINT');
    ok(did('A', 10, 1, 0, { batch: '  ' }));
    ok(did('A', 10, 1, 0, { batch: '' }));
    expect(model.onHand('PAINT', 'MAIN', '000001')).toBe('2');
    toMake('B', 2, 'PANEL', { bill: null, operations: DESK_STEPS });
    ok(did('B', ASSEMBLE, 1, 0, { batch: ' ' }));
    full();
    toMake('C', 1);
    ok(did('C', ASSEMBLE, 1, 0, { batch: ' ' }));
  });

  it('rule 118: a batch of another item with the same number says nothing', () => {
    model.saveBatch({ item: 'GLUE', number: '000001' });
    holds([['GLUE', 1, '000001']]);
    model.saveBatch({ item: 'PANEL', number: '000001', expires: T(3) });
    toMake('A', 5, 'PANEL', { bill: null });
    ok(did('A', 10, 1));
    expect(model.making.batch('PANEL', '000001')).toEqual({ item: 'PANEL', number: '000001', made: T(), expires: T(3) });
  });

  it('rule 118: reversed rows and their reversals count for nothing', () => {
    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: 0.6 }]);
    holds([['OIL', 50]], { date: T(-9) });
    toMake('B', 50, 'PAINT', { number: 7 });
    ok(did('B', 10, 1, 0, { id: 'three', date: T(-3) }));
    ok(did('B', 10, 1, 0, { id: 'four', date: T(-3) }));
    ok(undo('three'));
    // The other report still counts.
    expect(did('B', 10, 1, 0, { id: 'five' })).toEqual(OK);
    expect(model.making.batch('PAINT', '000007')).toMatchObject({ made: T(-3), expires: T(87) });
    for (const id of ['four', 'five']) ok(undo(id));
    expect(model.making.report({ order: 'B', operation: 10, good: 1 }, 'Ann', 'six')).toEqual({ ok: true, made: ['six'], replacedExpiry: T(87) });
    ok(undo('six'));
    // The same day again: nothing is replaced.
    expect(did('B', 10, 1)).toEqual(OK);
  });

  it('rule 118: a batch whose only report was reversed is new again', () => {
    toMake('A', 5, 'PANEL', { bill: null });
    ok(did('A', 10, 1, 0, { id: 'one', date: T(-2) }));
    ok(undo('one'));
    ok(did('A', 10, 1));
    expect(model.making.batch('PANEL', '000001').made).toBe(T());
  });

  it('rule 119: Start, Report and Stop', () => {
    let clock = Date.parse(`${T()}T01:00:00Z`);
    beginMaking(() => clock);
    toMake('A', 10, 'DESK', { bill: null, operations: [{ number: 10 }, { number: 20 }] });
    expect(model.making.start('A', 10, 'Ann', 'one')).toEqual(refusedBy(114));
    ok(model.making.start('A', 20, 'Ann', 'one'));
    ok(model.making.start('A', 20, 'Ben', 'two'));
    clock += (720 * 60 + 29) * 1000;
    const work = { order: 'A', operation: 20 };
    expect(model.making.report({ ...work, good: 11 }, 'Ann', 'x')).toEqual(refusedBy(115));
    // The refused report has left the draft as it was.
    expect(model.making.reportOf('one')).toMatchObject({ status: 'draft', good: '0', minutes: undefined });
    ok(model.making.report({ ...work, good: 1 }, 'Ann', 'x'));
    expect(model.making.reportOf('one')).toMatchObject({ minutes: 720, good: '1' });
    clock += 1000;
    expect(model.making.report({ ...work, good: 1 }, 'Ben', 'x')).toEqual(refusedBy(119));
    expect(model.making.stop('A', 20, 'Ben', { by: ['shop floor'], own: false })).toEqual(refusedBy('role'));
    expect(model.making.stop('A', 20, 'Ben', { by: ['production'], own: false })).toEqual(OK);
    // Without Start no time has passed.
    ok(model.making.report({ ...work, good: 1 }, 'Ben', 'three'));
    expect(model.making.reportOf('three').minutes).toBe(0);
    reopen('A');
    expect(model.making.start('A', 20, 'Ann', 'four')).toEqual(refusedBy(107));
  });

  it('rule 119: a reason without anything scrapped is taken off', () => {
    full();
    toMake('A', 10);
    ok(assemble(1, 0, { id: 'good', reason: 'work' }));
    ok(assemble(1, 1, { id: 'bad', reason: 'work' }));
    expect(['good', 'bad'].map((id) => model.making.reportOf(id).reason)).toEqual([undefined, 'work']);
  });

  it('rule 119: everybody has a started draft of their own at each operation of each order', () => {
    for (const id of ['A', 'B']) toMake(id, 10, 'DESK', { bill: null, operations: DESK_STEPS });
    const starts: [string, number, string][] = [['A', 10, 'Ann'], ['A', 10, 'Ben'], ['A', 20, 'Ann'], ['B', 10, 'Ann']];
    for (const [index, [order, operation, person]] of starts.entries()) {
      expect(model.making.start(order, operation, person, `S${index}`)).toEqual({ ok: true, made: [`S${index}`] });
    }
    for (const [index, [order, operation, person]] of starts.entries()) {
      expect(model.making.start(order, operation, person, 'again')).toEqual({ ok: true, made: [], drafts: [`S${index}`] });
    }
    expect(model.making.start('A', 10, 'Ann', 'again', ['clerk'])).toEqual(refusedBy('role'));
    // Saved again as a draft, it stays the work that Ann started.
    ok(model.making.saveReport({ id: 'S0', order: 'A', operation: 10, good: 3 }));
    ok(model.making.report({ order: 'A', operation: 10, good: 1 }, 'Ann', 'x'));
    expect(model.making.reportOf('S0')).toMatchObject({ status: 'posted', good: '1' });
    expect(model.making.start('A', 10, 'Ann', 'S4')).toMatchObject({ made: ['S4'] });
    expect(model.making.stop('B', 10, 'Ann')).toEqual(OK);
    expect(model.making.reports()).toEqual(['S0', 'S1', 'S2', 'S4']);
  });

  it('rule 119: a draft that was started on another day is posted with the day of Report', () => {
    let clock = Date.parse(`${T()}T23:50:00Z`);
    beginMaking(() => clock);
    toMake('A', 10, 'DESK', { bill: null });
    ok(model.making.start('A', 10, 'Ann', 'one'));
    clock += 20 * 60_000;
    ok(model.making.report({ order: 'A', operation: 10, good: 1 }, 'Ann', 'x'));
    expect(model.making.reportOf('one')).toMatchObject({ date: T(1), minutes: 20 });
  });
});

describe('reversing', () => {
  beforeEach(() => full());

  it('rule 18: a posted document, once, and not before its date', () => {
    toMake('A', 10);
    ok(assemble(2, 0, { id: 'one', date: T(0), minutes: 7 }));
    ok(model.making.saveReport({ id: 'draft', order: 'A', operation: ASSEMBLE, good: 1 }));
    expect(model.making.reverse('draft', 'x')).toEqual(refusedBy(18));
    expect(model.making.reverse('one', 'x', { date: T(-1) })).toEqual(refusedBy(18));
    expect(model.making.reverse('one', 'back')).toEqual(OK);
    expect(model.making.reportOf('back')).toMatchObject({ status: 'reversal', reverses: 'one', good: '2' });
    expect(step(ASSEMBLE)).toMatchObject({ good: '0', minutesReported: 0 });
    expect(model.making.reverse('one', 'x')).toEqual(refusedBy(8));
    expect(model.making.reverse('back', 'x')).toEqual(refusedBy(18));
    ok(issueFor('A', [['GLUE', 1, 'L1']], { id: 'out' }));
    ok(model.making.reverse('out', 'in'));
    expect(model.making.issue('in')).toMatchObject({ status: 'reversal', lines: [{ material: 4, batch: 'L1', quantity: '1' }] });
    expect(model.ledger().slice(-1)).toMatchObject([{ document: 'in', quantity: '1', reason: 'used in making', batch: 'L1' }]);
  });

  it('rule 42: what a report made is not taken back once it is reserved for somebody', () => {
    toMake('A', 2);
    assemble(2);
    check(2, 0, { id: 'check' });
    sold('N', [['DESK', 1]]);
    expect(undo('check')).toEqual(refusedBy(42));
    expect(stock('DESK')).toEqual(['2']);
    ok(model.release('N'));
    expect(undo('check')).toEqual(OK);
  });

  it('rule 13: also a report that moved nothing is not taken back into a closed month', () => {
    toMake('A', 10);
    ok(assemble(0, 0, { id: 'minutes', minutes: 9, date: T(-3) }));
    model.close(T(-1));
    expect(model.making.reverse('minutes', 'x', { date: T(-2) })).toEqual(refusedBy(13));
    expect(model.making.reverse('minutes', 'x')).toEqual(OK);
  });

  it('rule 121: a reversal, and a report that is entered late, ask for goods to be counted again', () => {
    toMake('A', 10);
    ok(assemble(1, 0, { id: 'one' }));
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'LEG', null, 996);
    ok(model.postCount('C'));
    const again = [{ item: 'LEG', warehouse: 'MAIN', batch: null, count: 'C' }];
    // What is posted on the day it carries was not there to be seen.
    expect(assemble(1)).toEqual(OK);
    expect(undo('one')).toEqual({ ok: true, again });

    beginMaking();
    holds([['LEG', 20]], { date: T(-2) });
    without('A', 'DESK', 5, [{ item: 'LEG', quantity: 1 }]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'LEG', null, 20);
    ok(model.postCount('C'));
    expect(did('A', 10, 1, 0, { date: T(-1) })).toEqual({ ok: true, again });
    expect(model.making.report({ order: 'A', operation: 10, good: 1 }, 'Ann', 'x')).toEqual({ ok: true, made: ['x'] });
  });
});

describe('finding a batch', () => {
  const of = (item: string, batch: string | null, quantity: string) => ({ item, batch, quantity });
  it('rule 123: each batch is followed once, an order stands on its first level with all it used of the list', () => {
    model.saveBatch({ item: 'PAINT', number: 'X' });
    holds([['GLUE', 10, 'L1'], ['PAINT', 9, 'X'], ['BOARD', 9]]);
    // One makes a panel from glue; Two paints it over with glue again; Three uses both, and is reached from the glue at once.
    without('One', 'PANEL', 5, [{ item: 'GLUE', quantity: 1 }], { number: 30 });
    ok(issueFor('One', [['GLUE', 2, 'L1']]));
    ok(did('One', 10, 5, 0, { batch: 'P1' }));
    without('Two', 'PANEL', 5, [{ item: 'PANEL', quantity: 1 }], { number: 20 });
    ok(issueFor('Two', [['PANEL', 3, 'P1']]));
    ok(did('Two', 10, 2, 0, { batch: 'P2' }));
    ok(did('Two', 10, 1, 0, { batch: 'P1' }));
    without('Three', 'TOP', 5, [{ item: 'GLUE', quantity: 1 }, { item: 'PANEL', quantity: 1 }, { item: 'PAINT', quantity: 1 }, { item: 'BOARD', quantity: 1, how: 'by hand' }], { number: 10 });
    ok(issueFor('Three', [['GLUE', 1, 'L1'], ['PANEL', 1, 'P2'], ['PAINT', 1, 'X'], ['BOARD', 1]]));
    const three = [of('GLUE', 'L1', '1'), of('PANEL', 'P2', '1')];
    expect(model.making.whereDidItGo('GLUE', 'L1').orders).toEqual([
      { level: 1, order: 'Three', used: three, made: [] },
      { level: 1, order: 'One', used: [of('GLUE', 'L1', '2')], made: [of('PANEL', 'P1', '5')] },
      { level: 2, order: 'Two', used: [of('PANEL', 'P1', '3')], made: [of('PANEL', 'P1', '1'), of('PANEL', 'P2', '2')] },
    ]);
    // Back from P2: Two made it, from P1, which One and Two made.
    expect(model.making.whatIsInIt('PANEL', 'P2').orders.map(({ level, order }) => [level, order])).toEqual([[1, 'Two'], [2, 'One']]);
  });

  it('rule 123: goods without batches are shown and lead nowhere, and a report of an earlier operation made nothing', () => {
    holds([['GLUE', 5, 'L1'], ['LEG', 9], ['BOARD', 9], ['OIL', 5]]);
    without('One', 'TOP', 5, [{ item: 'LEG', quantity: 1 }, { item: 'GLUE', quantity: 1 }], { operations: DESK_STEPS });
    ok(issueFor('One', [['GLUE', 1, 'L1']]));
    ok(did('One', 10, 4));
    ok(did('One', 20, 3));
    ok(did('One', 20, 1, 0, { id: 'one' }));
    ok(undo('one'));
    without('Two', 'PANEL', 5, [{ item: 'TOP', quantity: 1 }, { item: 'BOARD', quantity: 1 }]);
    ok(did('Two', 10, 1));
    expect(model.making.whereDidItGo('GLUE', 'L1').orders).toEqual([{ level: 1, order: 'One', used: [of('GLUE', 'L1', '1')], made: [of('TOP', null, '3')] }]);
    expect(model.making.whatIsInIt('PANEL', '000002').orders)
      .toEqual([{ level: 1, order: 'Two', used: [of('BOARD', null, '1'), of('TOP', null, '1')], made: [of('PANEL', '000002', '1')] }]);
  });

  it('rule 123: sales and samples of every batch on the list, receipts behind it, and nothing that was reversed', () => {
    model.saveBatch({ item: 'PANEL', number: 'P' });
    expect(move('receipt', [['PANEL', 5, 'P']], { id: 'made', reason: 'made', date: T(-1) })).toEqual(OK);
    expect(move('receipt', [['PANEL', 5, 'P']], { id: 'undone' })).toEqual(OK);
    expect(model.reverse('undone', 'undone back')).toEqual(OK);
    for (const reason of ['sale', 'sample', 'scrap']) expect(move('issue', [['PANEL', 1, 'P']], { id: reason, reason })).toEqual(OK);
    expect(move('issue', [['PANEL', 1, 'P']], { id: 'returned', reason: 'sale' })).toEqual(OK);
    expect(model.reverse('returned', 'returned back')).toEqual(OK);
    expect(model.making.whereDidItGo('PANEL', 'P').movements.map(({ document }) => document)).toEqual(['sale', 'sample']);
    expect(model.making.whatIsInIt('PANEL', 'P')).toEqual({ orders: [], movements: [{ document: 'made', reason: 'made', date: T(-1), item: 'PANEL', batch: 'P', quantity: '5' }] });
  });
});

describe('the checks after every step', () => {
  it.each<[string, (books: MakingBooks) => void]>([
    ['good', ({ orders }) => void (orders[0].operations[0].good = '5')],
    ['scrapped', ({ orders }) => void (orders[0].operations[1].scrapped = '0')],
    ['minutes', ({ orders }) => void (orders[0].operations[0].minutesReported = 1)],
    ['left to do', ({ orders }) => void (orders[0].operations[0].leftToDo = '0')],
    ['ready', ({ orders }) => void (orders[0].operations[1].ready = '0')],
    ['made', ({ orders }) => void (orders[0].made = '4')],
    ['open', ({ orders }) => void (orders[0].open = '0')],
    ['issued', ({ orders }) => void (orders[0].materials[3].issued = '0.4')],
    ['returned', ({ orders }) => void (orders[0].materials[3].returned = '0')],
    ['taken', ({ orders }) => void (orders[0].materials[1].taken = '23')],
    ['still needed of one taken when reported', ({ orders }) => void (orders[0].materials[1].stillNeeded = '16')],
    ['still needed of one issued by hand', ({ orders }) => void (orders[0].materials[3].stillNeeded = '0')],
    ['owed', ({ orders }) => void (orders[0].materials[1].owed = '1')],
    ['a row of the ledger that is missing', ({ rows }) => void rows.pop()],
    ['a line that is gone', ({ orders }) => void orders[0].materials.shift()],
    ['a report of a cancelled order', ({ orders }) => void (orders[0].status = 'cancelled')],
    ['used below zero', ({ issues }) => void (issues[1].lines[0].batch = 'L2')],
    ['a return dated before the issue', ({ issues }) => void (issues[1].date = T(-1))],
    ['an operation that is no longer reported', ({ orders }) => void (orders[0].operations[0].reported = false)],
    ['more processed than was given', ({ reports }) => void (reports[0].good = '3')],
    ['an issue of another item', ({ issues }) => void (issues[0].lines[0].item = 'OIL')],
    ['a row of another item', ({ rows }) => void (rows[1].item = 'OIL')],
    ['documents of an order that was never released', ({ orders }) => void (orders[0].revision = 0)],
  ])('see what is wrong with %s', (_, spoil) => {
    full();
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    bringBack('A', [['GLUE', '0.1', 'L1']]);
    assemble(6, 0, { minutes: 8 });
    check(2, 1);
    const books = structuredClone(makingBooksOf(model));
    expect(brokenInMaking(books)).toEqual([]);
    spoil(books);
    expect(brokenInMaking(books)).not.toEqual([]);
  });

  /** What the checks say of two orders in every state, changed by `spoil`. */
  const said = (spoil: (books: MakingBooks) => void = () => undefined) => {
    const books = structuredClone(makingBooksOf(model));
    spoil(books);
    return brokenInMaking(books);
  };
  it('say what is wrong, and nothing of orders that are all right in whatever state', () => {
    full({ LEG: 30 });
    toMake('A', 10);
    toMake('B', 10);
    ok(issueFor('A', [['GLUE', '0.5', 'L1']], { id: 'issue' }));
    ok(issueFor('B', [['GLUE', '0.5', 'L1']], { id: 'undone' }));
    undo('undone');
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'B', warehouse: 'MAIN', lines: [{ material: 4, quantity: 1 }] }));
    ok(assemble(6, 0, { id: 'first', minutes: 8 }));
    ok(check(2, 1, { id: 'second' }));
    ok(did('B', ASSEMBLE, 3, 0, { anyway: true, id: 'other' }));
    plan('C', 'TOP', 1);
    plan('D', 'DESK', 1);
    ok(model.making.cancel('D'));
    without('E', 'TOP', 1, [{ item: 'LEG', quantity: 1 }], { operations: [] });
    expect(said()).toEqual([]);
    // In whatever order the operations are given.
    expect(said(({ orders }) => orders.forEach(({ operations }) => operations.reverse()))).toEqual([]);
    expect(said(({ reports }) => void (reports[1].scrapped = '0'))).toContain('A: scrapped of 20 is 1, and should be 0');
    expect(said(({ orders }) => void (orders[0].operations[0].reported = false))).toContain('A: operation 10 has reports and is not reported');
    expect(said(({ reports }) => void (reports[0].good = '2'))).toContain('A: good of 10 is 6, and should be 2');
    const givenLess = said(({ orders, reports }) => {
      reports[0].good = orders[0].operations[0].good = '2';
      orders[0].operations[0].leftToDo = orders[0].operations[0].ready = '9';
      orders[0].operations[1].ready = '-1';
    });
    expect(givenLess).toContain('A: operation 20 has processed more than it was given');
    expect(givenLess).not.toContain('A: ready of 20 is -1, and should be -1');
    const never = 'A: has documents in force and is released';
    for (const only of ['issues', 'reports'] as const) {
      expect(said((books) => {
        books.orders[0].revision = 0;
        books[only] = [];
      })).toContain(never);
    }
    expect(said(({ orders }) => void (orders[0].status = 'cancelled'))).toContain('A: has documents in force and is cancelled');
    for (const id of ['A', 'B']) reopen(id);
    // Reopened: open, still needed and owed stay, left to do and ready are zero.
    expect(material('LEG', 'B').owed).toBe('6');
    expect(said()).toEqual([]);
    expect(said(({ orders }) => void (orders[0].operations[0].leftToDo = '5'))).toEqual(['A: left to do of 10 is 5, and should be 0']);
    expect(said(({ orders }) => void (orders[1].materials[1].owed = '0'))).toEqual(['B: owed of LEG on line 2 is 0, and should be 6']);
    release('B');
    ok(model.making.finish('B', { anyway: true }));
    ok(model.making.cancel('E'));
    expect(said()).toEqual([]);
    expect(said(({ orders }) => void (orders[1].materials[1].owed = '6'))).toEqual(['B: owed of LEG on line 2 is 6, and should be 0']);
  });
});

it('a work center costs nothing or more', () => {
  for (const hourlyRate of [0, '36.5', undefined]) expect(model.making.saveWorkCenter({ code: 'SAW', hourlyRate })).toEqual(OK);
  for (const hourlyRate of [-1, '1.555555']) expect(model.making.saveWorkCenter({ code: 'SAW', hourlyRate })).toEqual(refusedBy('document'));
});

describe('mistakes of a test', () => {
  it('names that are taken, and records that are not there', () => {
    full();
    toMake('A', 1);
    ok(assemble(1, 0, { id: 'report' }));
    plan('draft', 'DESK', 1);
    const issue = { id: 'I', kind: 'issue' as const, order: 'A', warehouse: 'MAIN', lines: [] };
    const order = { id: 'B', product: 'DESK', quantity: 1, from: 'MAIN', to: 'MAIN' };
    const mistakes: (() => unknown)[] = [
      () => model.making.copy('draft', 'A'), () => model.making.newVersion('DESK 1', 'DESK 1'), () => undo('A'), () => model.making.reverse('report', 'A'),
      () => model.making.save({ ...order, id: 'report' }), () => model.making.save({ ...order, product: 'NONE' }), () => model.making.save({ ...order, to: 'NONE' }),
      () => model.making.save({ ...order, materials: [] }), () => model.making.save({ ...order, operations: [] }),
      () => model.making.save({ ...order, bill: null, materials: [{ item: 'LEG', quantity: 1, warehouse: 'NONE' }] }),
      () => model.making.save({ ...order, bill: null, operations: [{ number: 10, workCenter: 'NONE' }] }),
      () => model.making.saveBill({ id: 'DESK 2', item: 'DESK', makes: 1, lines: [], operations: [{ number: 10, workCenter: 'NONE' }] }),
      () => model.making.saveIssue({ ...issue, id: 'A' }), () => model.making.saveIssue({ ...issue, warehouse: 'NONE' }),
      () => model.making.saveReport({ id: 'A', order: 'A', operation: 10 }),
      () => model.making.whereDidItGo('GLUE', 'NONE'),
    ];
    for (const [index, mistake] of mistakes.entries()) expect(mistake, String(index)).toThrow();
  });
});

describe('who may do what', () => {
  const asked: [string, (by: PermissionSet[]) => unknown, PermissionSet[]][] = [
    ['save a work center', (by) => model.making.saveWorkCenter({ code: 'SAW' }, by), ['production']],
    ['save a bill', (by) => model.making.saveBill({ id: 'TOP 1', item: 'TOP', makes: 1, lines: boards }, by), ['production']],
    ['make a new version', (by) => model.making.newVersion('DESK 1', 'DESK 2', by), ['production']],
    ['save an order', (by) => model.making.save({ id: 'B', product: 'DESK', quantity: 1, from: 'MAIN', to: 'MAIN' }, by), ['production']],
    ['load a bill', (by) => model.making.loadBill('draft', by), ['production']],
    ['reopen', (by) => model.making.reopen('A', by), ['production']],
    ['change the dates', (by) => model.making.changeDates('A', { due: T() }, by), ['production']],
    ['finish', (by) => model.making.finish('A', { by }), ['production']],
    ['cancel', (by) => model.making.cancel('draft', by), ['production']],
    ['delete an order', (by) => model.making.delete('draft', by), ['production']],
    ['copy', (by) => model.making.copy('A', 'B', by), ['production']],
    ['save an issue', (by) => model.making.saveIssue({ id: 'J', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [] }, by), ['fetches materials', 'production', 'clerk', 'manager']],
    ['press Issue', (by) => model.making.proposeIssue('A', 'J', by), ['fetches materials', 'production', 'clerk', 'manager']],
    ['press Return', (by) => model.making.proposeReturn('A', 'J', by), ['fetches materials', 'production', 'clerk', 'manager']],
    ['fill in batches', (by) => model.making.fillBatches('I', by), ['fetches materials', 'production', 'clerk', 'manager']],
    ['delete an issue', (by) => model.making.deleteIssue('I', by), ['fetches materials', 'production', 'clerk', 'manager']],
    ['save a report', (by) => model.making.saveReport({ id: 'S', order: 'A', operation: 10 }, by), ['shop floor', 'production']],
    ['delete a report', (by) => model.making.deleteReport('R', by), ['shop floor', 'production']],
    ['start', (by) => model.making.start('A', 10, 'Ben', 'S', by), ['shop floor', 'production']],
    ['report', (by) => model.making.report({ order: 'A', operation: 10, good: 1 }, 'Ann', 'S', by), ['shop floor', 'production']],
    ['stop', (by) => model.making.stop('A', 10, 'Ann', { by }), ['shop floor', 'production']],
  ];
  it.each(asked)('%s', (_, act, may) => {
    const ready = () => {
      beginMaking();
      full();
      toMake('A', 10);
      plan('draft', 'DESK', 1);
      ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'GLUE', quantity: 1 }] }));
      ok(model.making.saveReport({ id: 'R', order: 'A', operation: 10 }));
      ok(model.making.start('A', 10, 'Ann', 'started'));
    };
    for (const one of ['production', 'shop floor', 'fetches materials', 'clerk', 'manager', 'sales', 'purchasing', 'master data', 'sees costs'] as const) {
      ready();
      expect(act([one]), one).toMatchObject(may.includes(one) ? OK : { ok: false, rule: 'role' });
    }
  });
});

describe('rules 113 and 120: nothing comes back before it left', () => {
  const day = (n: number) => ({ date: T(n) });
  const out = (id: string, quantity: number, n: number) => expect(issueFor('A', [['LEG', quantity]], { id, ...day(n) })).toMatchObject(OK);
  const back = (id: string, quantity: number, n: number) => bringBack('A', [['LEG', quantity]], { id, ...day(n) });
  const undo = (id: string, n = 0) => model.making.reverse(id, `${id} reversed`, day(n));
  const tooMuch = (n: number, last: string, left: string, more: string) => ({ ok: false, rule: 113, cameBack: { item: 'LEG', batch: null, day: T(n), last, left, back: more } });
  beforeEach(() => {
    holds([['LEG', 100]], { date: T(-20) });
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 5, how: 'by hand' }], { operations: [{ number: 10, name: 'Assemble', minutes: 1, reported: true }] });
  });

  it('EX-04-148 the return comes first', () => {
    out('I1', 10, -5);
    expect(back('B', 10, -3)).toMatchObject(OK);
    out('I2', 10, -1);
    expect(undo('I1')).toMatchObject(tooMuch(-3, 'B', '0', '10'));
    expect(undo('B')).toMatchObject(OK);
    expect(undo('I1')).toMatchObject(OK);
    expect(model.making.order('A').materials[0].issued).toBe('10');
  });
  it('the whole day counts, whatever was posted first', () => {
    out('I', 4, -3);
    expect(back('B', 5, -3)).toMatchObject({ rule: 113 });
    out('later', 4, -2);
    expect(back('C', 8, -2)).toMatchObject(OK);
  });
  it('a return on a later day takes from what a day between has left', () => {
    out('I1', 5, -6);
    out('I2', 5, -2);
    expect(back('B1', 5, -1)).toMatchObject(OK);
    // Through T−4 only 5 had left, and through T−1 10 for 5 and 5.
    expect(back('B2', 5, -4)).toMatchObject(OK);
    out('I3', 5, 0);
    expect(undo('I1')).toMatchObject(tooMuch(-4, 'B2', '0', '5'));
    // Without I2 it is T−1 on which too much is back.
    expect(undo('I2')).toMatchObject(tooMuch(-1, 'B1', '5', '10'));
  });
  it('of several returns on one day the message names the one posted last', () => {
    out('I1', 6, -6);
    out('I2', 6, -1);
    for (const id of ['B1', 'B2']) expect(back(id, 3, -4)).toMatchObject(OK);
    expect(undo('I1')).toMatchObject(tooMuch(-4, 'B2', '0', '6'));
    expect(back('B3', 1, -5)).toMatchObject(tooMuch(-4, 'B2', '6', '7'));
  });
  it('what a report took counts like an issue, over all lines of the item', () => {
    without('A2', 'DESK', 10, [{ item: 'LEG', quantity: 1, how: 'when reported', operation: 10 }], { operations: [{ number: 10, name: 'Assemble', minutes: 1, reported: true }] });
    for (const [id, n] of [['P1', -5], ['P2', -1]] as const) expect(did('A2', 10, 5, 0, { id, ...day(n) })).toMatchObject(OK);
    expect(bringBack('A2', [['LEG', 5]], { id: 'B', ...day(-3) })).toMatchObject(OK);
    expect(undo('P1')).toMatchObject(tooMuch(-3, 'B', '0', '5'));
    expect(undo('P2')).toMatchObject(OK);
  });
  it('what was posted before the rule stays, and stops only what makes it worse', () => {
    out('I1', 4, -6);
    out('I2', 9, -1);
    model.making.beforeRule113(() => expect(back('B1', 6, -4)).toMatchObject(OK));
    // 2 too many through T−4 to T−2.
    expect(back('B2', 1, -3)).toMatchObject(tooMuch(-3, 'B2', '4', '7'));
    expect(undo('I1')).toMatchObject(tooMuch(-4, 'B1', '0', '6'));
    expect(back('B3', 2, -1)).toMatchObject(OK);
    expect(undo('B3')).toMatchObject(OK);
    out('I3', 1, -5);
    expect(undo('I3')).toMatchObject(tooMuch(-4, 'B1', '4', '6'));
    expect(undo('B1')).toMatchObject(OK);
  });
  it('a reversal counts from the beginning, whatever its date', () => {
    out('I1', 5, -6);
    expect(back('B1', 5, -4)).toMatchObject(OK);
    out('I2', 5, -1);
    expect(undo('B1')).toMatchObject(OK);
    // On T−4 B1 was still back by the ledger. It never came back by the rule.
    expect(back('B2', 5, -4)).toMatchObject(OK);
  });
  it('each batch counts for itself', () => {
    for (const number of ['P1', 'P2']) expect(model.saveBatch({ item: 'PANEL', number })).toEqual(OK);
    holds([['PANEL', 50, 'P1'], ['PANEL', 50, 'P2']], day(-20));
    without('P', 'DESK', 10, [{ item: 'PANEL', quantity: 5, how: 'by hand' }]);
    for (const [batch, n] of [['P1', -6], ['P2', -1]] as const) expect(issueFor('P', [['PANEL', 5, batch]], day(n))).toMatchObject(OK);
    expect(bringBack('P', [['PANEL', 5, 'P2']], { id: 'B', ...day(-4) })).toMatchObject({ rule: 113, cameBack: { item: 'PANEL', batch: 'P2', day: T(-4), last: 'B', left: '0', back: '5' } });
    expect(bringBack('P', [['PANEL', 5, 'P1']], day(-4))).toMatchObject(OK);
  });
  it('what a report made of the same item never came back', () => {
    holds([['DESK', 20]], day(-20));
    expect(did('A', 10, 5, 0, day(-5))).toMatchObject(OK);
    expect(issueFor('A', [['DESK', 3]], day(-3))).toMatchObject(OK);
    expect(bringBack('A', [['DESK', 3]], day(-3))).toMatchObject(OK);
  });
  it('the first day can be one that only the reversed issue has', () => {
    for (const [id, n] of [['I1', -3], ['I2', -1], ['I3', 0]] as const) out(id, 4, n);
    model.making.beforeRule113(() => expect(back('B', 6, -5)).toMatchObject(OK));
    // Through T−5 it is 6 too many as before, through T−3 it was 2 and would be 6.
    expect(undo('I1')).toMatchObject(tooMuch(-3, 'B', '0', '6'));
  });
  it('work as before the rule that stops half-way leaves the rule in force', () => {
    expect(() => model.making.beforeRule113(() => { throw new Error('stopped'); })).toThrow('stopped');
    out('I', 5, -1);
    expect(back('B', 5, -3)).toMatchObject({ rule: 113 });
  });
  it('a later line of the return is looked at too', () => {
    holds([['TOP', 100]], day(-20));
    out('I', 5, -5);
    expect(issueFor('A', [['TOP', 5]], day(-1))).toMatchObject(OK);
    expect(bringBack('A', [['LEG', 1], ['TOP', 1]], day(-3))).toMatchObject({ rule: 113, cameBack: { item: 'TOP' } });
  });
  it('of two items the first line of the return is named', () => {
    holds([['TOP', 100]], day(-20));
    expect(issueFor('A', [['TOP', 5], ['LEG', 5]], day(-1))).toMatchObject(OK);
    for (const lines of [[['LEG', 1], ['TOP', 1]], [['TOP', 1], ['LEG', 1]]] as [string, number][][])
      expect(bringBack('A', lines, day(-3))).toMatchObject({ rule: 113, cameBack: { item: lines[0][0] } });
  });
});
