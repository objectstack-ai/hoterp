/** The worked examples of docs/stages/05/examples.md about work done outside, on the model. The items, bills and usual order are those of `outside-bench.ts`. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, buy, confirm, holds, line, model, move, OK, onHand, refusedBy, reopen as reopenPurchase, sendBack, setLine, T, takeBack, using } from './bench';
import { change, did, material, plan, recipe, release, reopen, step, toMake, undo } from './making-bench';
import type { Model, Operation } from './model';
import { allowedOutcomes } from './orders';
import { may } from './roles';
import { beginOutside, BRIGHT, COAT, coat, coating, FRAME_LINES, FRAME_STEPS, OAK, orderOutside, PACK, pieces, receiveWork, returned, send, sent, thereAndBack, usualOrder, WELD, workLine } from './outside-bench';

beforeEach(() => beginOutside());

const delivered = (order = 'P', number = 1) => [line(order, number).delivered, line(order, number).open].map(Number);
const setOperation = (id: string, number: number, patch: Partial<Operation>) =>
  change(id, ({ operations }) => ({ operations: operations.map((one) => (one.number === number ? { ...one, supplier: undefined, ...patch } : one)) }));
const notNeeded = () => model.outside.lists().notNeeded.map((one) => [one.order, one.operation, Number(one.notNeeded)]);
const hangers = () => Number(onHand('HANGER'));

describe('ordering, sending, receiving', () => {
  it('EX-05-31 there and back', () => {
    usualOrder();
    expect(orderOutside()).toEqual([[BRIGHT, ['COATING', 20, '6', null]]]);
    expect(model.order('P-1').lines).toMatchObject([{ warehouse: 'MAIN', operation: { order: 'W', number: COAT }, paysScrap: false }]);
    confirm('P-1');
    expect(coat()).toEqual([20, 0, 0, 0, 0, 12, 20]);
    const [draft, ...none] = send();
    expect([draft, none]).toEqual([{ id: draft.id, warehouse: 'MAIN', pieces: 12, lines: [['HANGER', 40]] }, []]);
    expect(model.making.postIssue(draft.id)).toEqual(OK);
    expect(coat()).toEqual([20, 12, 0, 0, 12, 12, 20]);
    expect(receiveWork('P-1', 10, 1, { id: 'R' })).toEqual(OK);
    expect(coat()).toEqual([10, 12, 10, 1, 1, 1, 10]);
    expect(hangers()).toBe(10);
    expect(delivered('P-1')).toEqual([10, 10]);
    expect([step(PACK, 'W').ready, step(WELD, 'W').leftToDo]).toEqual(['10', '9']);
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toEqual({ ok: true, made: [], drafts: ['P-1'] });
    expect(model.making.reports().map((id) => model.making.reportOf(id)).filter(({ operation }) => operation === COAT)).toMatchObject([{ id: 'R/1', good: '10', scrapped: '1', reason: 'work', status: 'posted' }]);
  });

  it('EX-05-32 the scrapped piece is paid', () => {
    thereAndBack(true);
    expect(delivered()).toEqual([11, 9]);
    expect([coat()[0], coat()[6]]).toEqual([9, 10]);
    expect(orderOutside('W', COAT, 'Q')).toEqual([[BRIGHT, ['COATING', 1, '6', null]]]);
  });

  it('EX-05-33 sending the rest', () => {
    thereAndBack();
    expect(did('W', WELD, 9)).toEqual(OK);
    expect(send()).toMatchObject([{ pieces: 9, lines: [['HANGER', 2]] }]);
  });

  const receivedUnsent = (id = 'R') => {
    coating('P', 20);
    expect(receiveWork('P', 10, 0, { id })).toEqual(OK);
  };
  it('EX-05-34 received without sending', () => {
    usualOrder();
    receivedUnsent();
    expect([coat()[1], coat()[4]]).toEqual([10, 0]);
    expect(pieces('issue', 12)).toEqual(refusedBy(274));
    sent(2);
    expect([coat()[1], coat()[4]]).toEqual([12, 2]);
  });

  it('EX-05-35 a receipt taken back', () => {
    usualOrder();
    receivedUnsent();
    expect(takeBack('R')).toEqual(OK);
    expect(delivered()).toEqual([0, 20]);
    expect([coat()[1], coat()[2]]).toEqual([0, 0]);
    expect(model.making.reportOf('R/1').status).toBe('reversed');
    beginOutside();
    usualOrder();
    sent(5);
    receivedUnsent();
    expect(coat()[1]).toBe(10);
    expect(takeBack('R')).toEqual(OK);
    expect(coat()[1]).toBe(5);
  });

  it('EX-05-36 more than was welded', () => {
    usualOrder();
    coating('P', 20);
    sent(12);
    const before = [model.ledger(), coat(), delivered(), model.making.reports()];
    expect(receiveWork('P', 13)).toEqual(refusedBy(115));
    expect(receiveWork('P', 12, 1)).toEqual(refusedBy(115));
    expect([model.ledger(), coat(), delivered(), model.making.reports()]).toEqual(before);
  });

  it('EX-05-37 taking back what was sent', () => {
    holds([['TUBE', 200]]);
    toMake('W', 20, 'FRAME');
    expect(did('W', WELD, 12, 0, { id: 'welded' })).toEqual(OK);
    sent(12);
    expect(undo('welded')).toEqual(refusedBy(274));
    returned(12);
    expect(coat()[1]).toBe(0);
    expect(undo('welded')).toEqual(OK);
  });

  it('EX-05-38 pieces that come back as they went', () => {
    usualOrder();
    coating('P', 20);
    expect(pieces('issue', 12, [['HANGER', 40]])).toEqual(OK);
    expect(receiveWork('P', 5)).toEqual(OK);
    expect(pieces('return', 8, [['HANGER', 10]])).toEqual(refusedBy(274));
    expect(pieces('return', 7, [['HANGER', 10]])).toEqual(OK);
    expect(coat()).toEqual([15, 5, 5, 0, 0, 7, 15]);
    expect(hangers()).toBe(20);
  });

  const drawers = () => {
    holds([['BOARD', 30]]);
    toMake('D', 10, 'DRAWER', { due: T(9) });
    expect(orderOutside('D', 10)).toEqual([[OAK, ['DRAWER WORK', 10, '9', T(9)]]]);
    confirm('P-1');
    const drafts = send('D', 10);
    expect(drafts).toMatchObject([{ pieces: 0, lines: [['BOARD', 10]] }]);
    expect(model.making.postIssue(drafts[0].id)).toEqual(OK);
  };
  it('EX-05-39 made outside altogether', () => {
    drawers();
    expect(receiveWork('P-1', 10, 0, { warehouse: 'SHOP' })).toEqual(OK);
    const number = String(model.making.order('D').number).padStart(6, '0');
    expect(model.onHand('DRAWER', 'SHOP', number)).toBe('10');
    expect(model.making.order('D')).toMatchObject({ made: '10', open: '0' });
    expect(onHand('BOARD')).toBe('20');
  });

  it('EX-05-40 being changed', () => {
    usualOrder();
    coating('P', 20);
    expect(model.saveDocument({ id: 'R', kind: 'receipt', partner: BRIGHT, warehouse: 'MAIN', lines: [{ order: 'P', orderLine: 1, quantity: 5 }] })).toEqual(OK);
    reopenPurchase('P');
    expect(model.postDocument('R')).toMatchObject({ ok: false, says: expect.stringContaining('P is') });
    confirm('P');
    reopen('W');
    expect(model.postDocument('R')).toMatchObject({ ok: false, says: expect.stringContaining('W is') });
    release('W');
    expect(model.postDocument('R')).toEqual(OK);
  });

  it('EX-05-41 forty at once', () => {
    for (const ordered of [60, 50]) {
      const prepare = () => {
        beginOutside();
        holds([['TUBE', 200]]);
        toMake('W', 50, 'FRAME');
        expect(did('W', WELD, 50)).toEqual(OK);
        coating('P', ordered);
        return model;
      };
      const press = (on: Model) => using(on, () => void receiveWork('P', 3));
      const outcome = (on: Model) => using(on, () => [model.documents().filter((id) => model.document(id).status === 'posted').length, coat()[2]]);
      expect(allowedOutcomes(prepare, Array.from({ length: 40 }, () => press), outcome)).toEqual([[16, 48]]);
    }
  });

  it('EX-05-42 more than ordered', () => {
    usualOrder(22, { mayExceed: 10 });
    coating('P', 20);
    expect(receiveWork('P', 21)).toEqual(refusedBy(35));
    expect(model.saveItem({ ...model.item('COATING'), mayExceed: 5 })).toEqual(OK);
    expect(receiveWork('P', 21)).toEqual(OK);
  });

  it('EX-05-43 only through a receipt', () => {
    thereAndBack();
    expect(model.making.start('W', COAT, 'Ann', 'S')).toEqual(refusedBy(277));
    expect(model.making.report({ order: 'W', operation: COAT, good: 1 }, 'Ann', 'S')).toEqual(refusedBy(277));
    expect(model.making.saveReport({ id: 'S', order: 'W', operation: COAT, good: 1 })).toEqual(refusedBy(277));
    expect(undo('R/1')).toEqual(refusedBy(277));
    expect(sendBack('R', [[1, 1]])).toMatchObject({ ok: false, rule: 38 });
  });

  it('EX-05-44 finished with something on order', () => {
    thereAndBack();
    expect(did('W', PACK, 10)).toEqual(OK);
    expect(model.making.finish('W')).toEqual({ ok: true, waiting: [{ operation: COAT, pieces: '1' }], ordered: [{ order: 'P', line: 1, open: '10' }] });
    expect(notNeeded()).toEqual([['W', COAT, 10]]);
    expect(model.closeOrder('P')).toEqual(OK);
    expect([coat()[0], notNeeded()]).toEqual([0, []]);
    expect([coat()[4], model.outside.lists().atSupplier.map(({ order }) => order)]).toEqual([1, ['W']]);
  });

  /** HANGER is *when reported* from COATER, which holds so many. */
  const atCoater = (there: number, welded: number) => {
    expect(model.saveWarehouse('COATER')).toEqual(OK);
    holds([['TUBE', 200]]);
    if (there > 0) holds([['HANGER', there]], { to: 'COATER' });
    plan('W', 'FRAME', 20);
    expect(change('W', ({ materials }) => ({ materials: materials.map((one) => (one.item === 'HANGER' ? { ...one, how: 'when reported', warehouse: 'COATER' } : one)) }))).toEqual(OK);
    release('W');
    expect(did('W', WELD, welded)).toEqual(OK);
    coating('P', 20);
  };
  it('EX-05-45 a warehouse at the supplier', () => {
    for (const [there, taken, owed] of [[21, '21', '1'], [20, '20', '2']] as const) {
      beginOutside();
      atCoater(there, 12);
      const drafts = send();
      expect(drafts).toMatchObject([{ pieces: 12, lines: [] }]);
      expect(model.making.postIssue(drafts[0].id)).toEqual(OK);
      expect(receiveWork('P', 10, 1)).toMatchObject({ ok: false, rule: 116, allows: '10' });
      expect(receiveWork('P', 10, 1, { line: { anyway: true } })).toEqual(OK);
      expect(material('HANGER', 'W')).toMatchObject({ taken, owed });
    }
  });

  it('EX-05-46 what does not fit', () => {
    expect(model.saveItem({ code: 'BY WEIGHT', unit: 'kilogram', decimals: 0, kind: 'service' })).toEqual(OK);
    expect(model.saveItem({ code: 'OLD', unit: 'piece', decimals: 0, kind: 'service', active: false })).toEqual(OK);
    for (const service of ['BY WEIGHT', 'OLD']) {
      expect(model.making.saveBill({ id: `with ${service}`, item: 'FRAME', makes: 1, lines: FRAME_LINES, operations: FRAME_STEPS.map((one) => (one.number === COAT ? { ...one, service } : one)) })).toEqual(OK);
      expect(model.making.activate(`with ${service}`)).toEqual(refusedBy(271));
    }
    expect(model.making.saveWorkCenter({ code: 'NOBODY' })).toEqual(OK);
    plan('W', 'FRAME', 20);
    expect(setOperation('W', COAT, { workCenter: 'NOBODY' })).toEqual(OK);
    expect(model.making.release('W')).toEqual(refusedBy(271));
    plan('V', 'FRAME', 20);
    buy('P', [workLine(20, 'V')], { partner: OAK });
    expect(model.confirm('P')).toEqual(refusedBy(272));
  });

  it('EX-05-47 another supplier', () => {
    const supplier = () => model.outside.of('W', COAT).supplier;
    usualOrder();
    expect(model.making.saveWorkCenter({ code: 'COATER', supplier: OAK })).toEqual(OK);
    expect(supplier()).toBe(BRIGHT);
    reopen('W');
    expect(setOperation('W', COAT, { supplier: OAK })).toEqual(OK);
    release('W');
    expect(supplier()).toBe(OAK);

    beginOutside();
    usualOrder();
    buy('P', [workLine(20)], { partner: BRIGHT });
    reopen('W');
    expect(setOperation('W', COAT, { supplier: OAK })).toEqual(refusedBy(271));
    expect(model.deleteOrder('P')).toEqual(OK);
    expect(setOperation('W', COAT, { supplier: OAK })).toEqual(OK);
  });

  it('EX-05-48 two operations on one receipt', () => {
    const both = (second: number) => {
      beginOutside();
      usualOrder();
      toMake('V', 20, 'FRAME');
      expect(did('V', WELD, 12)).toEqual(OK);
      bought('P', [workLine(20), workLine(20, 'V')], { partner: BRIGHT });
      expect(model.saveDocument({ id: 'R', kind: 'receipt', partner: BRIGHT, warehouse: 'MAIN', lines: [{ order: 'P', orderLine: 1, quantity: 5 }, { order: 'P', orderLine: 2, quantity: second }] })).toEqual(OK);
      const before = [model.ledger(), model.making.reports()];
      return { answer: model.postDocument('R'), before, after: () => [model.ledger(), model.making.reports()], good: () => [coat('W')[2], coat('V')[2]] };
    };
    const posted = both(4);
    expect([posted.answer, posted.good()]).toEqual([OK, [5, 4]]);
    const refused = both(13);
    expect([refused.answer, refused.good()]).toEqual([refusedBy(115), [0, 0]]);
    expect(refused.after()).toEqual(refused.before);
    expect(delivered()).toEqual([0, 20]);
  });

  it('EX-05-49 who may', () => {
    thereAndBack(false, ['clerk']);
    expect(model.reverseDocument('R', 'back', { by: ['clerk'] })).toEqual(refusedBy('role'));
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q', ['clerk'])).toEqual(refusedBy('role'));
    expect(receiveWork('P', 1, 0, { by: ['shop floor'] })).toEqual(refusedBy('role'));
  });

  it('EX-05-81 owed at the supplier', () => {
    atCoater(30, 20);
    sent(20);
    expect(receiveWork('P', 20, 0, { line: { anyway: true } })).toEqual(OK);
    expect(material('HANGER', 'W')).toMatchObject({ taken: '30', owed: '10' });
    holds([['HANGER', 10]]);
    expect(move('transfer', [['HANGER', 10]], { to: 'COATER' })).toEqual(OK);
    const before = delivered();
    expect(receiveWork('P', 0)).toEqual(OK);
    expect(material('HANGER', 'W')).toMatchObject({ taken: '40', owed: '0' });
    expect(delivered()).toEqual(before);
    expect(receiveWork('P', 0)).toEqual(refusedBy(114));
  });

  it('EX-05-82 a line deleted', () => {
    usualOrder();
    bought('P', [workLine(20), ['BOARD', 5]], { partner: BRIGHT });
    expect(coat()[0]).toBe(20);
    reopenPurchase('P');
    const { lines, partner } = model.order('P');
    expect(model.saveOrder({ id: 'P', kind: 'purchase', partner, lines: [{ line: 2, item: 'BOARD', quantity: lines[1].quantity, warehouse: 'MAIN' }] })).toEqual(OK);
    confirm('P');
    expect(coat()[0]).toBe(0);
    expect(orderOutside('W', COAT, 'Q')).toEqual([[BRIGHT, ['COATING', 20, '6', null]]]);
  });

  it('EX-05-83 back, there and back', () => {
    usualOrder();
    coating('P', 20);
    sent(12);
    expect(receiveWork('P', 5, 0, { id: 'first' })).toEqual(OK);
    returned(7);
    expect(coat()[1]).toBe(5);
    expect(receiveWork('P', 3)).toEqual(OK);
    expect(coat()[1]).toBe(8);
    expect(takeBack('first')).toEqual(OK);
    expect([coat()[1], coat()[2], coat()[4]]).toEqual([5, 3, 2]);
    expect(send()).toMatchObject([{ pieces: 7 }]);
  });

  /** Closes Bright Coating's order after 5, and gives *Coat* to Oak Works. `back`: the others are brought back before. */
  const secondSupplier = (back: boolean) => {
    beginOutside();
    usualOrder();
    coating('P', 20);
    sent(12);
    expect(receiveWork('P', 5)).toEqual(OK);
    if (back) returned(7);
    expect(model.closeOrder('P')).toEqual(OK);
    reopen('W');
    return setOperation('W', COAT, { supplier: OAK });
  };
  it('EX-05-84 a second supplier', () => {
    expect(secondSupplier(true)).toEqual(OK);
    release('W');
    expect(orderOutside('W', COAT, 'Q')).toEqual([[OAK, ['COATING', 15, null, null]]]);
    expect(secondSupplier(false)).toEqual(refusedBy(271));
  });

  it('EX-05-85 in the house this once', () => {
    holds([['TUBE', 200], ['HANGER', 50]]);
    plan('W', 'FRAME', 20);
    expect(setOperation('W', COAT, { service: undefined })).toEqual(OK);
    release('W');
    expect(did('W', WELD, 12)).toEqual(OK);
    expect(model.making.report({ order: 'W', operation: COAT, good: 12 }, 'Ann', 'S')).toMatchObject(OK);
    plan('V', 'FRAME', 20);
    expect(step(COAT, 'V').service).toBe('COATING');
  });

  it('EX-05-86 booked early', () => {
    holds([['TUBE', 200], ['HANGER', 50]]);
    plan('W', 'FRAME', 20);
    coating('P', 20);
    expect([coat()[0], notNeeded()]).toEqual([20, []]);
    expect(receiveWork('P', 1)).toMatchObject({ ok: false, says: expect.stringContaining('W is') });
  });

  it('EX-05-87 an operation put in between', () => {
    usualOrder();
    sent(12);
    reopen('W');
    expect(change('W', ({ operations }) => ({ operations: [...operations, { number: 15, name: 'Clean', reported: true }] }))).toEqual(OK);
    expect(model.making.release('W')).toEqual(refusedBy(274));
  });

  it('EX-05-88 only scrap, and a batch of its own', () => {
    usualOrder();
    coating('P', 20);
    expect(receiveWork('P', 0, 1)).toEqual(OK);
    expect([coat()[3], ...delivered()]).toEqual([1, 0, 20]);
    expect(receiveWork('P', 1, 0, { line: { batch: 'D-7' } })).toMatchObject({ ok: false });
    drawers();
    expect(receiveWork('P-1', 10, 0, { line: { batch: 'D-7' } })).toEqual(OK);
    expect(model.onHand('DRAWER', 'MAIN', 'D-7')).toBe('10');
  });

  it('EX-05-89 less to make', () => {
    usualOrder();
    coating('P', 20);
    reopen('W');
    expect(change('W', () => ({ quantity: 15 }))).toEqual(OK);
    release('W');
    expect([coat()[6], coat()[0], notNeeded()]).toEqual([15, 20, [['W', COAT, 5]]]);
  });

  it('EX-05-90 the other way round', () => {
    thereAndBack();
    expect(did('W', PACK, 10, 0, { id: 'packed' })).toEqual(OK);
    expect(takeBack('R')).toEqual(refusedBy(115));
    expect(undo('packed')).toEqual(OK);
    expect(takeBack('R')).toEqual(OK);
  });

  it('EX-05-91 a return that is taken back', () => {
    usualOrder();
    sent(12);
    returned(7, 'back');
    sent(7);
    expect(undo('back')).toEqual(refusedBy(274));
  });

  it('EX-05-92 nothing but scrap', () => {
    usualOrder();
    coating('P', 20);
    sent(12);
    expect(receiveWork('P', 0, 1, { id: 'R' })).toEqual(OK);
    expect(model.cancel('P')).toEqual(refusedBy(278));
    expect(takeBack('R')).toEqual(OK);
    expect(model.cancel('P')).toEqual(OK);
  });

  it('EX-05-93 goods that the report takes', () => {
    atCoater(0, 12);
    sent(12);
    bought('H', [['HANGER', 40, { warehouse: 'COATER' }]], { partner: BRIGHT });
    const lines = [{ order: 'P', orderLine: 1, quantity: 10 }, { order: 'H', orderLine: 1, quantity: 40 }];
    expect(model.saveDocument({ id: 'R', kind: 'receipt', partner: BRIGHT, warehouse: 'COATER', lines })).toEqual(OK);
    expect(model.postDocument('R')).toEqual(OK);
    expect([onHand('HANGER', 'COATER'), coat()[2]]).toEqual(['20', 10]);
    expect(takeBack('R')).toEqual(OK);
    expect([onHand('HANGER', 'COATER'), coat()[2]]).toEqual(['0', 0]);
  });

  it('EX-05-95 a report of another operation', () => {
    thereAndBack();
    expect(did('W', PACK, 9, 1)).toEqual(OK);
    expect(coat()).toEqual([10, 12, 10, 1, 1, 1, 11]);
    expect(model.outside.of('W', COAT)).toMatchObject({ toSend: '0', notNeeded: '0' });
    // It needs 44: the 40 that are out, and 4.
    expect(material('HANGER', 'W')).toMatchObject({ issued: '40', stillNeeded: '4' });
    expect(model.outside.lists().toSend.map(({ operation }) => operation)).toEqual([COAT]);
    const before = model.order('P');
    expect(orderOutside('W', COAT, 'Q')).toEqual([[BRIGHT, ['COATING', 1, '6', null]]]);
    expect(model.order('P')).toEqual(before);
  });

  it('EX-05-96 not needed, in every state', () => {
    usualOrder();
    coating('P', 20);
    const setTo = (quantity: number) => expect(change('W', () => ({ quantity }))).toEqual(OK);
    reopen('W');
    setTo(15);
    expect([model.making.order('W').toMake, notNeeded(), model.outside.lists().toSend]).toEqual(['20', [], []]);
    release('W');
    expect(notNeeded()).toEqual([['W', COAT, 5]]);
    // b. In c, EX-05-44 is closed.
    beginOutside();
    plan('W', 'FRAME', 20);
    coating('P', 20);
    expect(notNeeded()).toEqual([]);
    setTo(15);
    expect(notNeeded()).toEqual([['W', COAT, 5]]);
    setTo(25);
    expect(notNeeded()).toEqual([]);
  });

  it('EX-05-97 a closed order opened again', () => {
    usualOrder();
    coating('P', 20);
    sent(12);
    expect(receiveWork('P', 5)).toEqual(OK);
    /** Open on the line, on order, left to do, to order, at the supplier. */
    const shown = () => {
      const [onOrder, , , , atSupplier, , leftToDo] = coat();
      return [delivered()[1], onOrder, leftToDo, Math.max(0, leftToDo - onOrder), atSupplier];
    };
    const [opened, closed] = [[15, 15, 15, 0, 7], [0, 0, 15, 15, 7]];
    expect(shown()).toEqual(opened);
    expect(model.closeOrder('P')).toEqual(OK);
    expect(shown()).toEqual(closed);
    reopenPurchase('P');
    expect(shown()).toEqual(opened);
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toEqual({ ok: true, made: [], drafts: ['P'] });
    expect(model.closeOrder('P')).toEqual(OK);
    expect(shown()).toEqual(closed);

    expect(secondSupplier(true)).toEqual(OK);
    release('W');
    expect(orderOutside('W', COAT, 'Q')).toEqual([[OAK, ['COATING', 15, null, null]]]);
    confirm('Q-1');
    reopenPurchase('P');
    expect([coat()[0], coat()[6], notNeeded()]).toEqual([30, 15, [['W', COAT, 15]]]);
    expect(model.confirm('P')).toEqual(refusedBy(272));
    expect(setLine('P', 1, { quantity: 5, operation: { order: 'W', number: COAT } })).toEqual(OK);
    confirm('P');
    expect([coat()[0], notNeeded()]).toEqual([15, []]);
  });

  it('EX-05-98 another work center', () => {
    expect(model.making.saveWorkCenter({ code: 'GALVANISING' })).toEqual(OK);
    plan('W', 'FRAME', 20);
    const supplier = () => model.outside.of('W', COAT).supplier;
    const set = (patch: Partial<Operation>) => {
      expect(setOperation('W', COAT, patch)).toEqual(OK);
      return supplier();
    };
    expect(set({ supplier: OAK })).toBe(OAK);
    expect(set({ workCenter: 'GALVANISING' })).toBe(null);
    expect(model.making.release('W')).toEqual(refusedBy(271));
    expect(set({ supplier: OAK })).toBe(OAK);
    expect(set({ workCenter: 'COATER' })).toBe(BRIGHT);
    expect(set({ workCenter: 'GALVANISING', supplier: OAK })).toBe(OAK);
  });

  it('EX-05-99 held by a reopened purchase order', () => {
    usualOrder();
    coating('P', 12);
    sent(12);
    expect(receiveWork('P', 12)).toEqual(OK);
    expect(delivered()[1]).toBe(0);
    expect(coat()).toEqual([0, 12, 12, 0, 0, 0, 8]);
    reopenPurchase('P');
    reopen('W');
    expect(setOperation('W', COAT, { supplier: OAK })).toMatchObject({ ok: false, rule: 271, says: expect.stringContaining('P') });
    confirm('P');
    expect(setOperation('W', COAT, { supplier: OAK })).toEqual(OK);
    release('W');
    expect(orderOutside('W', COAT, 'Q')).toEqual([[OAK, ['COATING', 8, null, null]]]);
  });

  it('EX-05-100 a service that is named', () => {
    const coatingItem = model.item('COATING');
    for (const patch of [{ unit: 'kilogram' }, { decimals: 2 }, { kind: 'stock' }] as const) expect(model.saveItem({ ...coatingItem, ...patch })).toEqual(refusedBy(50));
    expect(model.saveItem({ code: 'POLISHING', unit: 'piece', decimals: 0, kind: 'service' })).toEqual(OK);
    const steps = FRAME_STEPS.map((one) => (one.number === COAT ? { ...one, service: 'POLISHING' } : one));
    expect(model.making.saveBill({ id: 'FRAME 2', item: 'FRAME', makes: 1, lines: FRAME_LINES, operations: steps })).toEqual(OK);
    expect(model.saveItem({ code: 'POLISHING', unit: 'kilogram', decimals: 0, kind: 'service' })).toEqual(OK);
    expect(model.making.activate('FRAME 2')).toEqual(refusedBy(271));
  });

  it('EX-05-101 named afterwards', () => {
    const inHouse = FRAME_STEPS.map((one) => (one.number === COAT ? { number: COAT, name: 'Coat', reported: true } : one));
    const named = (name = 'Coat') => FRAME_STEPS.map((one) => (one.number === COAT ? { ...one, name } : one));
    const save = (operations: Operation[], hanger?: 'when reported') => {
      const bill = model.making.bills().includes('NEW') ? model.making.bill('NEW').lines.map(({ line, item, quantity, operation, how }) => ({ line, item, quantity, operation: operation ?? undefined, how })) : FRAME_LINES;
      const lines = bill.map((one, index) => ({ ...one, line: index + 1, ...(one.item === 'HANGER' && hanger ? { how: hanger } : {}) }));
      expect(model.making.saveBill({ id: 'NEW', item: 'FRAME', makes: 1, lines, operations: operations.map((one, index) => ({ ...one, line: index + 1 })) })).toEqual(OK);
      return model.making.bill('NEW').lines.map(({ item, how }) => [item, how]);
    };
    const [taken, handed] = ['when reported', 'by hand'].map((how) => [['TUBE', 'when reported'], ['HANGER', how]]);
    expect(save(inHouse)).toEqual(taken);
    expect(save(named())).toEqual(handed);
    expect(save(named(), 'when reported')).toEqual(taken);
    expect(save(named('Coat it'))).toEqual(taken);
    expect(model.making.activate('NEW')).toEqual(OK);
    plan('V', 'FRAME', 20);
    expect(material('HANGER', 'V').how).toBe('when reported');

    beginOutside();
    holds([['TUBE', 200], ['HANGER', 50]]);
    recipe('FRAME 2', 'FRAME', FRAME_LINES, { operations: inHouse });
    toMake('W', 20, 'FRAME');
    expect(did('W', WELD, 12)).toEqual(OK);
    expect(did('W', COAT, 5)).toEqual(OK);
    expect(material('HANGER', 'W').taken).toBe('10');
    reopen('W');
    expect(setOperation('W', COAT, { service: 'COATING', workCenter: 'COATER' })).toEqual(OK);
    expect(material('HANGER', 'W').how).toBe('when reported');
    release('W');
    expect([coat()[1], coat()[4], model.outside.of('W', COAT).toSend]).toEqual([5, 0, '7']);
  });

  it('EX-05-102 Issue, and Send', () => {
    usualOrder(0);
    reopen('W');
    expect(change('W', ({ materials }) => ({ materials: [...materials, { item: 'BOARD', quantity: 1, how: 'by hand', operation: PACK }] }))).toEqual(OK);
    release('W');
    expect(did('W', WELD, 12)).toEqual(OK);
    holds([['BOARD', 30]]);
    const pressed = (order: string) => {
      const answer = model.making.proposeIssue(order, `issue of ${order}`);
      return [answer, model.making.issues().filter((id) => id.startsWith(`issue of ${order}`)).map((id) => model.making.issue(id).lines.map(({ item, quantity }) => [item, quantity]))];
    };
    expect(pressed('W')).toEqual([{ ok: true, made: ['issue of W-1'], send: [COAT] }, [[['BOARD', '20']]]]);
    expect(send()).toMatchObject([{ pieces: 12, lines: [['HANGER', 40]] }]);

    beginOutside();
    holds([['BOARD', 30]]);
    toMake('D', 10, 'DRAWER', { due: T(9) });
    expect(pressed('D')).toEqual([{ ok: true, made: [], send: [10] }, []]);
    expect(send('D', 10)).toMatchObject([{ pieces: 0, lines: [['BOARD', 10]] }]);
  });

  it('EX-05-103 a copy', () => {
    usualOrder();
    bought('P', [workLine(20), ['HANGER', 100, { price: 0.4 }]], { partner: BRIGHT });
    expect(model.copyOrder('P', 'Q')).toEqual({ ok: true, leftOutLines: 1 });
    expect([model.order('Q').status, model.order('Q').lines.map(({ item, quantity, price, operation }) => [item, quantity, price, operation])]).toEqual(['draft', [['HANGER', '100', '0.4', undefined]]]);
    expect(coat()[0]).toBe(20);
    coating('only work', 1);
    expect(model.copyOrder('only work', 'R')).toMatchObject({ ok: false, rule: 272, says: expect.stringContaining('Order Outside Work') });
    expect(model.orders()).not.toContain('R');
  });

  it('EX-05-104 expected on', () => {
    usualOrder();
    const shown = () => [model.outside.of('W', COAT).onOrder, model.outside.of('W', COAT).expectedOn];
    coating('first', 12, { due: T(5) });
    coating('second', 8, { due: T(9) });
    expect(shown()).toEqual(['20', T(5)]);
    expect(receiveWork('first', 12)).toEqual(OK);
    expect(shown()).toEqual(['8', T(9)]);
    expect(model.changeDates('second', [1], T(3))).toEqual(OK);
    expect(shown()).toEqual(['8', T(3)]);
    expect(model.closeOrder('second')).toEqual(OK);
    expect(shown()).toEqual(['0', null]);
  });

  it.each([['EX-05-118 half a piece of outside work', 0], ['EX-05-119 a service with more decimals than its product', 1]])('%s', (_, decimals) => {
    beginOutside(undefined, decimals);
    usualOrder();
    buy('P', [workLine(2.5)], { partner: BRIGHT });
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toEqual({ ok: true, made: ['Q-1'], ...(decimals === 0 ? { partly: ['P'] } : {}) });
    expect(model.order('Q-1').lines).toMatchObject([{ item: 'COATING', quantity: '18' }]);
    if (decimals > 0) return;
    expect(model.confirm('P')).toEqual(refusedBy(2));
    expect(setLine('P', 1, { quantity: 2, operation: { order: 'W', number: COAT } })).toEqual(OK);
    for (const id of ['P', 'Q-1']) confirm(id);
    expect([coat()[0], coat()[6], notNeeded()]).toEqual([20, 20, []]);
    expect(orderOutside('W', COAT, 'none')).toEqual([]);
  });

  it('EX-05-127 half a piece is not confirmed', () => {
    beginOutside(undefined, 1);
    usualOrder();
    buy('P', [workLine(2.5)], { partner: BRIGHT });
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toMatchObject({ ok: true, made: ['Q-1'] });
    expect(model.confirm('P')).toEqual(refusedBy(272));
    expect(setLine('P', 1, { quantity: 2, operation: { order: 'W', number: COAT } })).toEqual(OK);
    for (const id of ['P', 'Q-1']) confirm(id);
    expect([coat()[0], coat()[6], notNeeded()]).toEqual([20, 20, []]);
    expect(orderOutside('W', COAT, 'none')).toEqual([]);
  });

  it('EX-05-128 one more from the first supplier', () => {
    model.saveItem({ ...model.item('COATING'), mayExceed: 20 });
    usualOrder();
    coating('P', 10);
    sent(10);
    expect(receiveWork('P', 10)).toEqual(OK);
    reopen('W');
    expect(setOperation('W', COAT, { service: undefined })).toEqual(OK);
    release('W');
    expect(did('W', WELD, 8)).toEqual(OK);
    expect(receiveWork('P', 1)).toEqual(OK);
    expect([model.order('P').lines[0].ordered, model.order('P').lines[0].delivered]).toEqual(['10', '11']);
    expect(did('W', COAT, 9)).toEqual(OK);
    expect(model.making.order('W').operations.find(({ number }) => number === COAT)!.good).toBe('20');
  });

  it('EX-05-105 who reads the supplier', () => {
    // The model has no rights on suppliers. What a print shows is on the issue.
    expect(model.saveSupplier({ code: BRIGHT, name: 'Bright Coating', address: 'Mill Lane 4' })).toEqual(OK);
    usualOrder();
    coating('P', 20);
    const texts = () => model.outside.of('W', COAT).supplierName;
    expect(may(['shop floor'], 'read a purchase order')).toBe(false);
    expect(texts()).toBe('Bright Coating');
    expect(model.making.send('W', COAT, 'S', ['fetches materials'])).toMatchObject({ ok: true, made: ['S-1'] });
    expect(model.making.postIssue('S-1', ['fetches materials'])).toEqual(OK);
    // P is the first order that is entered.
    const to = { supplier: 'Bright Coating', address: 'Mill Lane 4', orders: [1] };
    expect(model.making.issue('S-1').sentTo).toEqual(to);
    expect(model.saveSupplier({ code: BRIGHT, name: 'Brighter Coating', address: 'Mill Lane 4' })).toEqual(OK);
    expect([model.making.issue('S-1').sentTo, texts()]).toEqual([to, 'Bright Coating']);
    reopen('W');
    expect(change('W', () => ({ quantity: 21 }))).toEqual(OK);
    expect(texts()).toBe('Bright Coating');
    release('W');
    expect([model.making.issue('S-1').sentTo, texts()]).toEqual([to, 'Brighter Coating']);
  });
});
