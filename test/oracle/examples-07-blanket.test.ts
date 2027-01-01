import { beforeEach, describe, expect, it } from 'vitest';
import {
  begin, bought, buy, change, confirm, deliver, holds, line, model, next, OK, onDay, onHand, receive, refusedBy, reopen, SCREW_IN_MAIN, sell, sendBack, setLine, T, takeBack, using, start,
  type Goods, type Rest,
} from './bench';
import { allowedOutcomes } from './orders';
import type { BlanketLine, BlanketOrder, OrderLine } from './model';
import type { PermissionSet } from './roles';

// The model against EX-07-21 to 60, 181 to 184, 186 and 187 of docs/stages/07/examples.md, part 7B. Each number below is the example's.

/** A blanket order with NORTH, or with a supplier when `kind` says so, that is confirmed. */
type Agreed = [item: string, quantity: number, price: number | string, more?: Partial<BlanketLine>];
const draftBlanket = (id: string, lines: Agreed[], rest: Partial<BlanketOrder> = {}) => expect(model.blanket.save({
  id, kind: 'sales', partner: rest.kind === 'purchase' ? 'MILL' : 'NORTH', from: T(-30), through: T(300), warehouse: 'MAIN', ...rest,
  lines: lines.map(([item, quantity, price, more]) => ({ item, quantity, price, ...more })),
})).toEqual(OK);
const agree = (...blanket: Parameters<typeof draftBlanket>) => {
  draftBlanket(...blanket);
  expect(model.blanket.confirm(blanket[0])).toEqual(OK);
};
/** The line of BA, 100 DESK at 90.00 unless it is said. */
const ba = (rest: Partial<BlanketOrder> = {}, quantity = 100) => agree('BA', [['DESK', quantity, 90]], rest);
const BA = { order: 'BA', line: 1 };
const shown = (id = 'BA', number = 1) => model.blanket.order(id)!.lines.find((one) => one.line === number)!;
/** Taken and left. */
const stands = (id = 'BA', number = 1) => [shown(id, number).taken, shown(id, number).left];
/** Changes a blanket order that is reopened. */
const edit = (id: string, patch: Partial<BlanketOrder>, first: Partial<BlanketLine> = {}) => {
  const { kind, partner, lines } = model.blanket.order(id)!;
  return model.blanket.save({ id, kind, partner, ...patch, lines: lines.map(({ line, item, quantity, unit }, index) => ({ line, item, quantity, unit, ...(index === 0 ? first : {}) })) });
};
const reopenBlanket = (id = 'BA') => expect(model.blanket.reopen(id)).toEqual(OK);

/** Lines without a price of their own, as somebody types them. */
const typed = (lines: Goods[]): Goods[] => lines.map(([item, quantity, more]) => [item, quantity, { price: undefined, ...more }]);
const drafts = (id: string, lines: Goods[], rest?: Rest) => sell(id, typed(lines), rest);
const orders = (...order: Parameters<typeof drafts>) => {
  drafts(...order);
  confirm(order[0]);
};
const draftsPurchase = (id: string, lines: Goods[], rest?: Rest) => buy(id, typed(lines), rest);
const buys = (...order: Parameters<typeof draftsPurchase>) => {
  draftsPurchase(...order);
  confirm(order[0]);
};
/** Price and discount of a line, and the blanket order that it names. */
const priced = (order: string, number = 1) => {
  const { price, discount, blanket } = line(order, number);
  return [price, discount, blanket?.order ?? null];
};
const amountOf = (order: string, number = 1) => line(order, number).amount;
/** Saves again as it is, with another quantity on the first line, and confirms. */
const setTo = (order: string, quantity: number) => {
  expect(setLine(order, 1, { quantity })).toEqual(OK);
  return model.confirm(order);
};
const notEnough = (left: string, more: string, agreed = '100') => expect.objectContaining({ ok: false, rule: 326, blanket: expect.objectContaining({ agreed, left, more }) });
const choose = (order: string, ref = BA, number = 1) => expect(setLine(order, number, { blanket: ref })).toEqual(OK);
const price = (item: string, price: number | string, rest: { unit?: string; customer?: string } = {}) =>
  expect(model.addSalesPrice({ item, price, unit: 'piece', currency: 'USD', from: T(-900), ...rest })).toEqual(OK);
const billIt = (order: string, quantity: number) => {
  const id = `bill ${next()}`;
  expect(model.money.saveBill({ id, kind: 'bill', side: 'sales', partner: 'NORTH', lines: [{ goods: { order, line: 1 }, quantity }] })).toEqual(OK);
  expect(model.money.postBill(id)).toEqual(OK);
  return id;
};
/** More than BA has is taken by an order that is there before: so much of BA is left. */
const withLeft = (left: number) => {
  ba();
  orders('BEFORE', [['DESK', 100 - left]]);
};
const with10MoreAllowed = () => expect(model.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, mayBeDeliveredAbove: 10 })).toEqual(OK);

beforeEach(() => {
  begin();
  model.money.install();
  price('DESK', 120);
  onDay(-40, () => holds([['DESK', 1000], ['SCREW', 100_000]]));
});

describe('part 7B', () => {
  it('EX-07-21 the whole way', () => {
    ba();
    orders('A', [['DESK', 30]]);
    expect([priced('A'), stands()]).toEqual([['90', '0', 'BA'], ['30', '70']]);
    expect(deliver([['A', 1, 20]])).toEqual(OK);
    billIt('A', 20);
    const came = () => model.blanket.whatCame('BA')[0];
    expect(came()).toMatchObject({ taken: '30', left: '70', delivered: '20', billed: '20' });
    orders('B', [['DESK', 25]]);
    expect(priced('B')).toEqual(['90', '0', 'BA']);
    expect(came()).toMatchObject({ agreed: '100', taken: '55', left: '45', delivered: '20', billed: '20' });
  });

  it('EX-07-22 more than agreed', () => {
    withLeft(45);
    drafts('A', [['DESK', 60]]);
    expect(model.confirm('A')).toEqual(notEnough('45', '60'));
    expect(setLine('A', 1, { quantity: 45 })).toEqual(OK);
    expect(change('A', (lines) => [...lines, { item: 'DESK', quantity: 15, warehouse: 'MAIN' }])).toEqual(OK);
    expect([priced('A'), priced('A', 2)]).toEqual([['90', '0', 'BA'], ['120', '0', null]]);
    confirm('A');
    expect(model.order('A').total).toBe('5850');
    expect(stands()).toEqual(['100', '0']);
  });

  it('EX-07-23 two lines of one order count together', () => {
    withLeft(45);
    drafts('A', [['DESK', 30], ['DESK', 20]]);
    expect([priced('A')[2], priced('A', 2)[2]]).toEqual(['BA', 'BA']);
    expect(model.confirm('A')).toEqual(notEnough('45', '50'));
  });

  it('EX-07-24 an order is changed', () => {
    ba();
    orders('A', [['DESK', 60]]);
    orders('B', [['DESK', 40]]);
    expect(stands()).toEqual(['100', '0']);
    reopen('A');
    expect(setTo('A', 70)).toEqual(notEnough('0', '10'));
    expect(stands()).toEqual(['100', '0']);
    expect(setTo('A', 50)).toEqual(OK);
    expect(stands()).toEqual(['90', '10']);
  });

  it('EX-07-25 closed with a part delivered', () => {
    ba();
    orders('A', [['DESK', 60]]);
    deliver([['A', 1, 20]]);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(stands()).toEqual(['20', '80']);
    orders('B', [['DESK', 75]]);
    expect(stands()).toEqual(['95', '5']);
    reopen('A');
    expect(model.confirm('A')).toEqual(notEnough('5', '40'));
  });

  it('EX-07-26 goods that come back', () => {
    ba();
    orders('A', [['DESK', 60]]);
    const seen = [stands()[0]];
    deliver([['A', 1, 60]], { id: 'D' });
    seen.push(stands()[0]);
    expect(sendBack('D', [[1, 5]])).toEqual(OK);
    seen.push(stands()[0]);
    expect(model.closeOrder('A')).toEqual(OK);
    seen.push(stands()[0]);
    expect(sendBack('D', [[1, 3]])).toEqual(OK);
    expect([...seen, ...stands()]).toEqual(['60', '60', '60', '55', '52', '48']);
  });

  it('EX-07-27 cancelled', () => {
    ba();
    orders('A', [['DESK', 60]]);
    expect(stands()[0]).toBe('60');
    expect(model.cancel('A')).toEqual(OK);
    expect(stands()).toEqual(['0', '100']);
  });

  it('EX-07-28 another unit', () => {
    agree('BM', [['SCREW', 50, 18, { unit: 'box' }]], { kind: 'purchase' });
    expect(shown('BM').agreed).toBe('10000');
    buys('P', [['SCREW', 3000]]);
    buys('Q', [['SCREW', 10, { unit: 'box' }]]);
    expect([priced('P')[0], amountOf('P'), priced('Q')[0], amountOf('Q')]).toEqual(['0.09', '270', '18', '180']);
    expect(stands('BM')).toEqual(['5000', '5000']);
  });

  it('EX-07-29 a price that does not come out', () => {
    agree('BO', [['OIL', 1000, 7.35, { discount: 4 }]], { kind: 'purchase', partner: 'PAINTCO' });
    buys('P', [['OIL', 12, { unit: 'US gallon' }]], { partner: 'PAINTCO' });
    expect([priced('P'), amountOf('P'), stands('BO')]).toEqual([['27.82276', '4', 'BO'], '320.52', ['45.425', '954.575']]);
  });

  it('EX-07-30 a price that is entered', () => {
    ba();
    drafts('A', [['DESK', 10, { price: 85 }]]);
    drafts('B', [['DESK', 10]]);
    expect(setLine('B', 1, { price: 95 })).toEqual(OK);
    expect([priced('A'), priced('B')]).toEqual([['85', '0', 'BA'], ['95', '0', 'BA']]);
    confirm('A');
    confirm('B');
    expect(stands()[0]).toBe('20');
  });

  it('EX-07-31 the agreed price changes', () => {
    ba();
    orders('A', [['DESK', 10]]);
    drafts('B', [['DESK', 5]]);
    reopenBlanket();
    expect(edit('BA', {}, { price: 88 })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    confirm('B');
    orders('C', [['DESK', 7]]);
    expect(['A', 'B', 'C'].map((id) => priced(id)[0])).toEqual(['90', '90', '88']);
    expect([model.blanket.order('BA')!.revision, stands()[0]]).toEqual([2, '22']);
  });

  it('EX-07-32 while it is reopened', () => {
    ba();
    reopenBlanket();
    drafts('A', [['DESK', 10]]);
    expect(priced('A')).toEqual(['120', '0', null]);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    expect(setLine('A', 1, {})).toEqual(OK);
    expect(priced('A')).toEqual(['120', '0', null]);
    choose('A');
    expect(priced('A')).toEqual(['90', '0', 'BA']);
  });

  it('EX-07-33 the first and the last day', () => {
    ba({ through: T(-1) });
    const prices = [-31, -30, -1, 0].map((day) => {
      orders(`A${day}`, [['DESK', 10]], { date: T(day) });
      return priced(`A${day}`)[0];
    });
    expect(prices).toEqual(['120', '90', '90', '120']);
    expect([...stands(), model.blanket.order('BA')!.status]).toEqual(['20', '80', 'confirmed']);
  });

  it('EX-07-34 the order date is moved out of the period', () => {
    ba({ through: T(-1) });
    drafts('A', [['DESK', 10]], { date: T(-1) });
    const { lines } = model.order('A');
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', date: T(), lines: lines.map(({ line, item, quantity, unit }) => ({ line, item, quantity, unit, warehouse: 'MAIN' })) })).toEqual(OK);
    expect(priced('A')).toEqual(['90', '0', 'BA']);
    expect(model.confirm('A')).toMatchObject({ ok: false, rule: 326, says: expect.stringContaining('does not run on') });
    expect(setLine('A', 1, { blanket: null })).toEqual(OK);
    expect(priced('A')).toEqual(['120', '0', null]);
    confirm('A');
  });

  it('EX-07-35 two that fit', () => {
    ba();
    agree('BC', [['DESK', 20, 95]], { through: T(60) });
    orders('A', [['DESK', 15]]);
    drafts('B', [['DESK', 10]]);
    expect([priced('A'), priced('B')]).toEqual([['95', '0', 'BC'], ['95', '0', 'BC']]);
    expect(model.confirm('B')).toEqual(notEnough('5', '10', '20'));
    choose('B');
    expect(priced('B')).toEqual(['90', '0', 'BA']);
    confirm('B');
    expect([stands('BC')[0], stands()[0]]).toEqual(['15', '10']);
  });

  it('EX-07-36 not found', () => {
    ba();
    drafts('A', [['DESK', 1]], { partner: 'SOUTH' });
    drafts('B', [['DESK', 1]], { currency: 'EUR' });
    orders('ALL', [['DESK', 100]]);
    drafts('C', [['DESK', 1]]);
    expect(['A', 'B', 'C'].map((id) => priced(id))).toEqual([['120', '0', null], [null, '0', null], ['120', '0', null]]);
  });

  it('EX-07-37 another customer on the draft', () => {
    ba();
    drafts('A', [['DESK', 10]]);
    expect(priced('A')[2]).toBe('BA');
    const [{ line: number }] = model.order('A').lines;
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'SOUTH', lines: [{ line: number, item: 'DESK', quantity: 10, warehouse: 'MAIN' }] })).toEqual(OK);
    confirm('A');
    expect([priced('A'), stands()[0]]).toEqual([['120', '0', null], '0']);
  });

  it('EX-07-38 Call Off', () => {
    agree('BX', [['DESK', 100, 90], ['ASSEMBLY', 40, 55], ['SCREW', 10, 24, { unit: 'box', discount: 5 }]]);
    orders('A', [['DESK', 100]]);
    drafts('B', [['SCREW', 300]]);
    expect(priced('B')).toEqual(['0.12', '5', 'BX']);
    expect(model.blanket.callOff('BX', 'C')).toEqual({ ...OK, made: ['C-1'], drafts: ['B'], passedBlanketLines: [{ blanket: 'BX', line: 1, item: 'DESK', why: 'nothing left' }] });
    expect(model.order('C-1')).toMatchObject({
      status: 'draft', date: T(), total: '2393.8',
      lines: [{ item: 'ASSEMBLY', quantity: '40', unit: 'hour', price: '55' }, { item: 'SCREW', quantity: '8.5', unit: 'box', price: '24', discount: '5', amount: '193.8' }],
    });
  });

  it('EX-07-39 Call Off with a quantity', () => {
    withLeft(45);
    expect(model.blanket.callOff([BA], 'C', { quantity: 10 })).toEqual({ ...OK, made: ['C-1'] });
    expect(line('C-1').quantity).toBe('10');
    expect(model.blanket.callOff([BA], 'E', { quantity: 40 })).toMatchObject({ ok: false, rule: 328, says: expect.stringContaining('35 DESK are left') });
    expect(model.orders()).not.toContain('E-1');
  });

  it('EX-07-40 lowering what is agreed', () => {
    ba();
    orders('A', [['DESK', 30]]);
    reopenBlanket();
    expect(edit('BA', {}, { quantity: 25 })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toMatchObject({ ok: false, rule: 322, says: expect.stringContaining('30 are taken') });
    expect(edit('BA', {}, { quantity: 30 })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    expect(stands()).toEqual(['30', '0']);
  });

  it('EX-07-41 it is no demand, no supply and no debt', () => {
    begin();
    model.money.install();
    price('DESK', 120);
    holds([['DESK', 60]]);
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 10, target: 20 })).toEqual(OK);
    expect(model.money.setCredit('NORTH', { limit: 5000 })).toEqual(OK);
    ba();
    agree('BM', [['SCREW', 500, 0.05]], { kind: 'purchase' });
    const there = () => {
      model.checkLevels();
      return [model.available('DESK', 'MAIN').projected, model.available('DESK', 'MAIN').reserved, model.levels()[0].low];
    };
    expect([there(), model.money.exposure('NORTH')]).toEqual([['60', '0', false], '0']);
    orders('A', [['DESK', 50]]);
    expect(model.money.exposure('NORTH')).toBe('4500');
    expect(there()).toEqual(['10', '50', false]);
    drafts('B', [['DESK', 6]]);
    expect(model.confirm('B')).toMatchObject({ ok: false, rule: 85, says: expect.stringMatching(/5040.*5000/) });
    expect(stands()[0]).toBe('50');
  });

  it('EX-07-42 Order on what runs low', () => {
    begin();
    expect(model.saveItem({ code: 'SCREW', unit: 'piece', decimals: 0, supplier: 'PAINTCO' })).toEqual(OK);
    expect(model.saveSupplierItem({ item: 'SCREW', supplier: 'PAINTCO', unit: 'piece', currency: 'USD', price: '0.10' })).toEqual(OK);
    expect(model.saveLevel({ item: 'SCREW', warehouse: 'MAIN', minimum: 1000, target: 3000 })).toEqual(OK);
    agree('BM', [['SCREW', 2000, 0.08]], { kind: 'purchase' });
    agree('BP', [['SCREW', 2500, 0.09]], { kind: 'purchase', partner: 'PAINTCO' });
    expect(model.orderLow(SCREW_IN_MAIN, 'P')).toEqual({ ...OK, made: ['P-1'], beyondLeft: [{ order: 'BP', line: 1, item: 'SCREW', left: '2500', by: 'P-1' }] });
    expect(model.order('P-1')).toMatchObject({ partner: 'PAINTCO', lines: [{ quantity: '3000', price: '0.09', blanket: { order: 'BP', line: 1 } }] });
    expect(model.confirm('P-1')).toEqual(notEnough('2500', '3000', '2500'));
    expect(setLine('P-1', 1, { quantity: 2500 })).toEqual(OK);
    expect(change('P-1', (lines) => [...lines, { item: 'SCREW', quantity: 500, warehouse: 'MAIN' }])).toEqual(OK);
    expect(priced('P-1', 2)).toEqual(['0.1', '0', null]);
    confirm('P-1');
  });

  it('EX-07-43 two orders for the last pieces', () => {
    const from = () => {
      const fresh = start();
      using(fresh, () => {
        ba();
        price('DESK', 120);
        orders('BEFORE', [['DESK', 90]]);
        drafts('A', [['DESK', 10]]);
        drafts('B', [['DESK', 10]]);
      });
      return fresh;
    };
    const outcomes = allowedOutcomes(from, [(on) => void on.confirm('A'), (on) => void on.confirm('B')], (on) =>
      [['A', 'B'].map((id) => on.order(id).status).sort(), on.blanket.order('BA')!.lines[0].taken, on.blanket.order('BA')!.lines[0].left]);
    expect(outcomes).toEqual([[['confirmed', 'draft'], '100', '0']]);
  });

  const delivered104 = () => {
    with10MoreAllowed();
    ba();
    orders('A', [['DESK', 100]]);
    expect(deliver([['A', 1, 104]], { id: 'D' })).toEqual(OK);
  };
  it('EX-07-44 delivered above the order', () => {
    delivered104();
    expect(stands()[0]).toBe('100');
    expect(model.closeOrder('A')).toEqual(OK);
    expect(stands()).toEqual(['104', '0']);
  });

  it('EX-07-45 copy', () => {
    ba();
    orders('A', [['DESK', 10, { price: 85 }]]);
    expect(model.copyOrder('A', 'B')).toEqual(OK);
    expect(model.blanket.close('BA')).toEqual(OK);
    expect(model.copyOrder('A', 'C')).toEqual(OK);
    expect([priced('B'), priced('C')]).toEqual([['90', '0', 'BA'], ['120', '0', null]]);
  });

  const seenBy = (id: string, by: PermissionSet[]) => {
    const seen = model.blanket.order(id, by);
    return seen && { prices: seen.lines[0].price !== undefined && seen.total !== undefined, contract: seen.contracts };
  };
  const ALL = { prices: true, contract: ['contract.pdf'] };
  const WITHOUT = { prices: false, contract: undefined };
  it('EX-07-46 who sees what', () => {
    ba();
    expect(model.blanket.addContract('BA', 'contract.pdf', ['sales'])).toEqual(OK);
    for (const by of ['sales', 'accounts'] as const) expect(seenBy('BA', [by])).toEqual(ALL);
    for (const by of ['purchasing', 'clerk', 'manager'] as const) expect(seenBy('BA', [by])).toEqual(WITHOUT);
    expect(seenBy('BA', ['employee'])).toBeNull();
  });

  it('role table: the contract of a purchase blanket order is not for whoever sees the prices only by *Sees Costs*', () => {
    expect(model.blanket.save({ id: 'BP', kind: 'purchase', partner: 'MILL', from: T(), through: T(9), lines: [{ item: 'DESK', quantity: 10, price: 5 }] })).toEqual(OK);
    expect(model.blanket.addContract('BP', 'contract.pdf', ['purchasing'])).toEqual(OK);
    for (const by of ['purchasing', 'manager', 'accounts', 'accounts manager'] as const) expect(seenBy('BP', [by])).toEqual(ALL);
    for (const more of ['sees costs', 'approver'] as const) expect(seenBy('BP', ['clerk', more])).toEqual({ prices: true, contract: undefined });
    expect(seenBy('BP', ['clerk'])).toEqual(WITHOUT);
  });

  it('EX-07-47 closed after goods came back, and confirmed again', () => {
    ba();
    orders('A', [['DESK', 60]]);
    deliver([['A', 1, 60]], { id: 'D' });
    sendBack('D', [[1, 5]]);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(stands()[0]).toBe('55');
    orders('B', [['DESK', 45]]);
    expect(stands()).toEqual(['100', '0']);
    reopen('A');
    expect(setLine('A', 1, { price: 89 })).toEqual(OK);
    confirm('A');
    expect([line('A').takes, ...stands()]).toEqual(['55', '100', '0']);
  });

  it('EX-07-48 a line that takes something is deleted', () => {
    ba();
    orders('A', [['DESK', 60], ['ASSEMBLY', 1, { price: 55 }]]);
    reopen('A');
    const withoutDesk = () => change('A', (lines) => lines.filter(({ item }) => item !== 'DESK'));
    expect(withoutDesk()).toEqual(refusedBy(325));
    expect(stands()[0]).toBe('60');
    expect(setTo('A', 0)).toEqual(OK);
    expect(stands()[0]).toBe('0');
    reopen('A');
    expect(withoutDesk()).toEqual(OK);
  });

  it('EX-07-49 more taken than agreed, and the period moved', () => {
    delivered104();
    expect(model.closeOrder('A')).toEqual(OK);
    reopenBlanket();
    expect(edit('BA', { through: T(330) })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    expect([shown().agreed, ...stands()]).toEqual(['100', '104', '0']);
    reopenBlanket();
    expect(edit('BA', {}, { quantity: 102 })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    expect(stands()).toEqual(['104', '0']);
    reopenBlanket();
    expect(edit('BA', {}, { quantity: 101 })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(refusedBy(322));
  });

  it('EX-07-50 closed while orders name it', () => {
    ba();
    orders('A', [['DESK', 30]]);
    drafts('B', [['DESK', 10]]);
    expect(model.blanket.close('BA')).toEqual(OK);
    reopen('A');
    expect(setTo('A', 20)).toEqual(OK);
    expect(stands()[0]).toBe('20');
    expect(model.confirm('B')).toMatchObject({ ok: false, rule: 326, says: expect.stringContaining('closed') });
    reopenBlanket();
    expect(stands()[0]).toBe('20');
    expect(model.blanket.cancel('BA')).toMatchObject({ ok: false, rule: 322, says: expect.stringContaining('taken') });
  });

  const boxesAt18 = () => agree('BM', [['SCREW', 50, 18, { unit: 'box', discount: 10 }]], { kind: 'purchase' });
  it('EX-07-51 another unit and another item on the line', () => {
    boxesAt18();
    expect(model.saveSupplierItem({ item: 'DESK', supplier: 'MILL', unit: 'piece', currency: 'USD', price: 70 })).toEqual(OK);
    draftsPurchase('P', [['SCREW', 2, { unit: 'box' }]]);
    const seen = [priced('P')];
    expect(setLine('P', 1, { unit: 'piece' })).toEqual(OK);
    seen.push(priced('P'));
    expect(setLine('P', 1, { item: 'DESK' })).toEqual(OK);
    expect([...seen, priced('P')]).toEqual([['18', '10', 'BM'], ['0.09', '10', 'BM'], ['70', '0', null]]);
  });

  it('EX-07-52 and 57 a price entered beside an agreed discount, and the discount changed alone', () => {
    boxesAt18();
    draftsPurchase('P', [['SCREW', 2, { unit: 'box', price: 17 }], ['SCREW', 2, { unit: 'box', discount: 20 }]]);
    expect([priced('P'), amountOf('P'), priced('P', 2), amountOf('P', 2)]).toEqual([['17', '0', 'BM'], '34', ['18', '10', 'BM'], '32.4']);
    expect(setLine('P', 2, { discount: 12 })).toEqual(OK);
    expect([priced('P', 2), amountOf('P', 2)]).toEqual([['18', '12', 'BM'], '31.68']);
  });

  const givenLater = () => {
    orders('A', [['DESK', 30]]);
    expect(deliver([['A', 1, 10]])).toEqual(OK);
    ba({ from: T() });
    reopen('A');
    choose('A');
  };
  it('EX-07-53 given a blanket order later', () => {
    givenLater();
    confirm('A');
    expect([priced('A')[0], amountOf('A'), ...stands()]).toEqual(['90', '2700', '30', '70']);
  });

  it('EX-07-54 who sees a purchase contract', () => {
    agree('BM', [['SCREW', 500, 0.05]], { kind: 'purchase' });
    expect(model.blanket.addContract('BM', 'contract.pdf', ['purchasing'])).toEqual(OK);
    for (const by of ['purchasing', 'manager', 'accounts'] as const) expect(seenBy('BM', [by])).toEqual(ALL);
    for (const by of ['sales', 'clerk'] as const) expect(seenBy('BM', [by])).toEqual(WITHOUT);
  });

  it('EX-07-55 a return after closing is reversed', () => {
    ba();
    orders('A', [['DESK', 100]]);
    deliver([['A', 1, 100]], { id: 'D' });
    expect(model.closeOrder('A')).toEqual(OK);
    const seen = [stands()[0]];
    sendBack('D', [[1, 10]], { id: 'R' });
    seen.push(stands()[0]);
    orders('B', [['DESK', 10]]);
    seen.push(stands()[0]);
    expect(takeBack('R')).toEqual(OK);
    expect([...seen, ...stands()]).toEqual(['100', '90', '100', '110', '0']);
  });

  it('EX-07-56 a customer on hold', () => {
    expect(model.money.setCredit('NORTH', { onHold: true })).toEqual(OK);
    ba();
    expect(model.blanket.callOff([BA], 'C', { quantity: 10 })).toEqual({ ...OK, made: ['C-1'] });
    expect(model.confirm('C-1')).toEqual(refusedBy(85));
    expect(stands()[0]).toBe('0');
  });

  it('EX-07-58 everything comes back', () => {
    delivered104();
    expect(sendBack('D', [[1, 104]])).toEqual(OK);
    expect(stands()[0]).toBe('100');
    reopen('A');
    confirm('A');
    expect(stands()).toEqual(['0', '100']);
  });

  it('EX-07-59 an order is closed while its blanket order is reopened', () => {
    delivered104();
    reopenBlanket();
    expect(model.closeOrder('A')).toEqual(OK);
    expect(stands()[0]).toBe('104');
    expect(model.blanket.confirm('BA')).toEqual(OK);
    expect([shown().agreed, ...stands()]).toEqual(['100', '104', '0']);
  });

  it('EX-07-60 given a blanket order, and closed without Confirm', () => {
    givenLater();
    expect(model.closeOrder('A')).toEqual(OK);
    expect(stands()).toEqual(['0', '100']);
    const bill = billIt('A', 10);
    const priceOnBill = () => model.money.showBill(bill).lines[0].price;
    expect(priceOnBill()).toBe('120');
    reopen('A');
    confirm('A');
    expect([priced('A')[0], ...stands(), priceOnBill()]).toEqual(['90', '30', '70', '120']);
  });

  it('EX-07-181 a return is reversed on a confirmed order', () => {
    ba();
    orders('A', [['DESK', 100]]);
    deliver([['A', 1, 100]], { id: 'D' });
    const seen = [stands()[0]];
    sendBack('D', [[1, 20]], { id: 'R' });
    reopen('A');
    confirm('A');
    seen.push(stands()[0]);
    orders('B', [['DESK', 20]]);
    seen.push(stands()[0]);
    expect(takeBack('R')).toEqual(OK);
    expect([...seen, ...stands()]).toEqual(['100', '80', '100', '120', '0']);
    reopen('A');
    confirm('A');
    expect([line('A').takes, ...stands()]).toEqual(['100', '120', '0']);
  });

  it('EX-07-182 a wrong link is taken back', () => {
    orders('A', [['DESK', 30]]);
    deliver([['A', 1, 12]]);
    ba();
    reopen('A');
    choose('A');
    expect(setLine('A', 1, { blanket: null })).toEqual(OK);
    confirm('A');
    expect([priced('A'), ...stands()]).toEqual([['120', '0', null], '0', '100']);
  });

  it('EX-07-183 a draft is given to the customer with the contract', () => {
    ba();
    drafts('A', [['DESK', 10, { price: 110 }]], { partner: 'SOUTH' });
    expect(priced('A')).toEqual(['110', '0', null]);
    const lines: OrderLine[] = [{ line: 1, item: 'DESK', quantity: 10, warehouse: 'MAIN' }];
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', lines })).toEqual(OK);
    confirm('A');
    expect([priced('A'), ...stands()]).toEqual([['90', '0', 'BA'], '10', '90']);
  });

  it('EX-07-184 a discount that a person enters stays', () => {
    model.saveCustomer({ code: 'SOUTH' });
    agree('BA', [['DESK', 100, 90, { discount: 10 }]]);
    const again = (id: string, partner: string, patch: Partial<OrderLine>) => {
      const { item, quantity, unit } = line(id);
      expect(model.saveOrder({ id, kind: 'sales', partner, lines: [{ line: 1, item, quantity, unit, warehouse: 'MAIN', ...patch }] })).toEqual(OK);
    };
    for (const id of ['A', 'B', 'C']) drafts(id, [['DESK', 10]]);
    expect(priced('A')).toEqual(['90', '10', 'BA']);
    again('A', 'SOUTH', { discount: 5 });
    again('B', 'NORTH', { blanket: null, price: 77 });
    // Neither depends on the other: both are entered.
    again('C', 'NORTH', { blanket: null, price: 77, discount: 5 });
    expect(['A', 'B', 'C'].map((id) => priced(id))).toEqual([['120', '5', null], ['77', '0', null], ['77', '5', null]]);
  });

  it.each([['changes a line and brings another', [1, 2], ['90', '0', 'BA']], ['brings another line and changes one', [2, 1], ['90', '0', 'BA']], ['brings another line only', [2], ['120', '0', null]]])(
    'EX-07-186 one import %s', (_, rows, expected) => {
      ba();
      drafts('A', [['DESK', 100]]);
      const given: Record<number, OrderLine> = {
        1: rows.includes(1) ? { line: 1, item: 'SCREW', quantity: 100, price: 1, warehouse: 'MAIN' } : { line: 1, item: 'DESK', quantity: 100, warehouse: 'MAIN' },
        2: { item: 'DESK', quantity: 5, warehouse: 'MAIN' },
      };
      expect(model.importOrder({ id: 'A', kind: 'sales', partner: 'NORTH', lines: rows.includes(1) ? rows.map((row) => given[row]) : [given[1], given[2]] })).toEqual(OK);
      expect(priced('A', 2)).toEqual(expected);
    });

  it('EX-07-188 one import, more than 200 rows', () => {
    ba();
    drafts('A', [['DESK', 100]]);
    // What is saved together: the first 200 rows of the file, and then row 201.
    const others: OrderLine[] = Array.from({ length: 199 }, (_, index) => ({ line: index + 3, item: 'SCREW', quantity: 1, price: 1, warehouse: 'MAIN' }));
    const brought: OrderLine = { line: 2, item: 'DESK', quantity: 5, warehouse: 'MAIN' };
    const imports = (first: OrderLine) => expect(model.importOrder({ id: 'A', kind: 'sales', partner: 'NORTH', lines: [first, brought, ...others] })).toEqual(OK);
    imports({ line: 1, item: 'DESK', quantity: 100, warehouse: 'MAIN' });
    imports({ line: 1, item: 'SCREW', quantity: 100, price: 1, warehouse: 'MAIN' });
    expect(priced('A', 2)).toEqual(['120', '0', null]);
  });

  it('EX-07-187 a return is reversed after the blanket order was cancelled', () => {
    ba();
    orders('A', [['DESK', 10]]);
    deliver([['A', 1, 10]], { id: 'D' });
    expect(model.closeOrder('A')).toEqual(OK);
    expect(sendBack('D', [[1, 10]], { id: 'R' })).toEqual(OK);
    expect(shown('BA')).toMatchObject({ taken: '0' });
    expect(model.blanket.cancel('BA')).toEqual(OK);
    expect(takeBack('R')).toEqual(OK);
    expect(shown('BA')).toMatchObject({ taken: '10' });
    expect(model.blanket.order('BA')!.status).toBe('cancelled');
  });
});

describe('points of rules 321 to 329 that no example reaches', () => {
  it('rule 321: what Confirm asks of a blanket order', () => {
    const refused = (lines: Agreed[], rest?: Partial<BlanketOrder>) => {
      const id = `X${next()}`;
      draftBlanket(id, lines, rest);
      return expect(model.blanket.confirm(id));
    };
    refused([]).toEqual(refusedBy(321));
    refused([['DESK', 0, 1]]).toEqual(refusedBy(321));
    refused([['DESK', 1, 1], ['DESK', 2, 1]]).toEqual(refusedBy(321));
    refused([['DESK', 1, 1, { price: undefined }]]).toEqual(refusedBy(321));
    refused([['DESK', 1, 1]], { from: undefined }).toEqual(refusedBy(321));
    refused([['DESK', 1, 1]], { from: T(3), through: T(2) }).toEqual(refusedBy(321));
    refused([['DESK', 1.5, 1]]).toEqual(refusedBy(2));
    refused([['DESK', 1, 0]], { from: T(-9), through: T(-9) }).toEqual(OK);
  });

  it('rule 322: an inactive customer or item is asked about once, and a new line then', () => {
    ba();
    expect(model.saveCustomer({ code: 'NORTH', active: false })).toEqual(OK);
    expect(model.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, active: false })).toEqual(OK);
    reopenBlanket();
    expect(model.blanket.confirm('BA')).toEqual(OK);
    reopenBlanket();
    expect(model.blanket.save({ id: 'BA', kind: 'sales', partner: 'NORTH', lines: [{ line: 1, item: 'DESK', quantity: 0 }, { item: 'DESK', quantity: 5, price: 80 }] })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toMatchObject({ ok: false, rule: 321, says: expect.stringContaining('inactive') });
  });

  it('rule 322: what stays once it has been confirmed, and which line goes', () => {
    agree('BA', [['DESK', 100, 90], ['SCREW', 5, 24, { unit: 'box' }]]);
    expect(edit('BA', {})).toEqual(refusedBy(322));
    drafts('A', [['DESK', 10]]);
    reopenBlanket();
    expect(edit('BA', { partner: 'SOUTH' })).toEqual(refusedBy(322));
    expect(edit('BA', { currency: 'EUR' })).toEqual(refusedBy(322));
    expect(edit('BA', {}, { item: 'OIL', unit: 'litre' })).toEqual(refusedBy(322));
    const only = (number: number) => model.blanket.save({ id: 'BA', kind: 'sales', partner: 'NORTH', lines: model.blanket.order('BA')!.lines.filter(({ line }) => line === number).map(({ line, item, quantity, unit }) => ({ line, item, quantity, unit })) });
    expect(only(2)).toMatchObject({ ok: false, rule: 322, says: expect.stringContaining('A names line 1') });
    expect(only(1)).toEqual(OK);
    // Set to 0, because nothing is taken of it.
    expect(edit('BA', {}, { quantity: 0 })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    expect(stands()).toEqual(['0', '0']);
    expect(model.blanket.delete('BA')).toEqual(refusedBy(322));
    expect(model.blanket.cancel('BA')).toEqual(OK);
    expect(model.blanket.reopen('BA')).toEqual(refusedBy(322));
  });

  it('rule 324: a person chooses only what was confirmed at some time and fits, and never another one after Confirm', () => {
    ba();
    draftBlanket('BD', [['DESK', 10, 80]]);
    agree('BS', [['DESK', 10, 80]], { partner: 'SOUTH' });
    agree('BE', [['DESK', 10, 80]], { currency: 'EUR' });
    agree('BC', [['DESK', 10, 80]], { from: T(20) });
    drafts('A', [['DESK', 10]]);
    for (const order of ['BD', 'BS', 'BE']) expect(setLine('A', 1, { blanket: { order, line: 1 } })).toEqual(refusedBy(324));
    // It does not run on the order date: the price that is there stays, and Confirm refuses.
    choose('A', { order: 'BC', line: 1 });
    expect(priced('A')).toEqual(['90', '0', 'BC']);
    expect(model.confirm('A')).toEqual(refusedBy(326));
    choose('A');
    confirm('A');
    reopen('A');
    expect(setLine('A', 1, { blanket: null })).toEqual(refusedBy(324));
    expect(setLine('A', 1, { blanket: { order: 'BC', line: 1 } })).toEqual(refusedBy(324));
    confirm('A');
  });

  it('rule 324: of two that end on one day the lower number, and the lines of an import do not count each other', () => {
    ba();
    agree('BC', [['DESK', 50, 95]]);
    const lines: OrderLine[] = [{ item: 'DESK', quantity: 100, warehouse: 'MAIN' }, { item: 'DESK', quantity: 50, warehouse: 'MAIN' }];
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', lines })).toEqual(OK);
    expect(model.importOrder({ id: 'B', kind: 'sales', partner: 'NORTH', lines })).toEqual(OK);
    expect(['A', 'B'].map((id) => [priced(id)[2], priced(id, 2)[2]])).toEqual([['BA', 'BC'], ['BA', 'BA']]);
    expect(model.confirm('B')).toEqual(notEnough('100', '150'));
  });

  it('rule 327: on a day on which it does not run, rule 28 gives the price', () => {
    price('SCREW', '0.2');
    agree('BN', [['SCREW', 10, 24, { unit: 'box', discount: 5 }]]);
    drafts('A', [['SCREW', 200]]);
    expect(priced('A')).toEqual(['0.12', '5', 'BN']);
    expect(model.blanket.close('BN')).toEqual(OK);
    expect(setLine('A', 1, { quantity: 400 })).toEqual(OK);
    expect(priced('A')).toEqual(['0.12', '5', 'BN']);
    expect(setLine('A', 1, { quantity: 1, unit: 'box' })).toEqual(OK);
    expect(priced('A')).toEqual(['40', '0', 'BN']);
    expect(setLine('A', 1, { price: null, discount: 3 })).toEqual(OK);
    expect(priced('A')).toEqual(['40', '3', 'BN']);
  });

  it('rule 327: the unit that the line of the order holds counts, also under the same name', () => {
    agree('BN', [['SCREW', 10, 24, { unit: 'box' }]]);
    model.saveUnit('SCREW', 'box', 100);
    orders('A', [['SCREW', 2, { unit: 'box' }]]);
    expect([priced('A')[0], shown('BN').agreed, ...stands('BN')]).toEqual(['12', '2000', '200', '1800']);
  });

  it('rule 328: what Call Off passes over, and a second press', () => {
    ba();
    agree('BF', [['DESK', 5, 80]], { from: T(5) });
    agree('BS', [['DESK', 5, 80]], { partner: 'SOUTH' });
    draftBlanket('BD', [['DESK', 5, 80]]);
    model.saveCustomer({ code: 'SOUTH', active: false });
    const all = ['BA', 'BF', 'BS', 'BD'];
    const passedBlankets = [{ blanket: 'BF', why: 'does not run today' }, { blanket: 'BS', why: 'inactive' }, { blanket: 'BD', why: 'not confirmed' }];
    expect(model.blanket.callOff(all, 'C')).toEqual({ ...OK, made: ['C-1'], passedBlankets });
    expect(line('C-1')).toMatchObject({ quantity: '100', warehouse: 'MAIN' });
    expect(model.blanket.callOff(all, 'E')).toEqual({ ...OK, made: [], drafts: ['C-1'], passedBlankets, passedBlanketLines: [{ blanket: 'BA', line: 1, item: 'DESK', why: 'nothing left' }] });
    expect(model.blanket.callOff('BA', 'E', { by: ['purchasing'] })).toEqual(refusedBy('role'));
  });

  it.each([[100, true], [300, true], [200, false]])('rule 328: a quantity is typed in the agreed unit, and a box holds %i by now', (holds, isChanged) => {
    agree('BN', [['SCREW', 10, 24, { unit: 'box' }]]);
    model.saveUnit('SCREW', 'box', holds);
    expect(model.blanket.callOff([{ order: 'BN', line: 1 }], 'C', { quantity: 10 })).toEqual({ ...OK, made: ['C-1'] });
    expect(line('C-1')).toMatchObject(isChanged ? { quantity: '2000', unit: 'piece', price: '0.12' } : { quantity: '10', unit: 'box', price: '24' });
    confirm('C-1');
    expect(stands('BN')).toEqual(['2000', '0']);
  });

  it('rule 324: an import that changes a line and brings another', () => {
    ba();
    drafts('A', [['DESK', 10]]);
    const lines: OrderLine[] = [{ line: 1, item: 'DESK', quantity: 100, warehouse: 'MAIN' }, { item: 'DESK', quantity: 5, warehouse: 'MAIN' }];
    expect(model.importOrder({ id: 'A', kind: 'sales', partner: 'NORTH', lines })).toEqual(OK);
    // Line 1 is as it is after the change and asks for all, so the new one finds nothing left.
    expect(priced('A', 2)).toEqual(['120', '0', null]);
    expect(model.confirm('A')).toEqual(OK);
  });

  it('rule 324: a confirmed line of the same order does not count when a new one looks', () => {
    ba();
    orders('A', [['DESK', 60]]);
    reopen('A');
    expect(change('A', (lines) => [...lines, { item: 'DESK', quantity: 5, warehouse: 'MAIN' }])).toEqual(OK);
    expect(priced('A', 2)).toEqual(['90', '0', 'BA']);
    // Rule 328: the 60 are taken already, and only the 5 are asked for.
    expect(model.blanket.callOff('BA', 'C')).toEqual({ ...OK, made: ['C-1'], drafts: ['A'] });
    expect(line('C-1').quantity).toBe('35');
  });

  it('What Has Come of It counts only lines that were confirmed for the blanket order', () => {
    orders('A', [['DESK', 10]]);
    ba();
    expect(deliver([['A', 1, 10]])).toEqual(OK);
    billIt('A', 10);
    reopen('A');
    choose('A');
    expect(model.blanket.whatCame('BA')[0]).toMatchObject({ taken: '0', delivered: '0', billed: '0' });
    confirm('A');
    expect(model.blanket.whatCame('BA')[0]).toMatchObject({ taken: '10', delivered: '10', billed: '10' });
  });

  it('rule 328: beside a draft for a part of a piece Call Off rounds down', () => {
    ba();
    drafts('A', [['DESK', 2.5]]);
    expect(model.blanket.callOff('BA', 'C')).toMatchObject({ ok: true, made: ['C-1'] });
    expect(line('C-1').quantity).toBe('97');
  });

  it('rule 328: an inactive item is not on the draft, and an inactive warehouse leaves the blanket order alone', () => {
    agree('BA', [['DESK', 100, 90], ['SCREW', 50, 1]]);
    expect(model.saveItem({ code: 'SCREW', unit: 'piece', decimals: 0, active: false })).toEqual(OK);
    expect(model.blanket.callOff('BA', 'C')).toEqual({ ...OK, made: ['C-1'], passedBlanketLines: [{ blanket: 'BA', line: 2, item: 'SCREW', why: 'inactive' }] });
    expect(model.order('C-1').lines.map(({ item }) => item)).toEqual(['DESK']);
    agree('BC', [['OIL', 10, 2]], { warehouse: 'SHOP' });
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    expect(model.blanket.callOff('BC', 'E')).toEqual({ ...OK, made: [], passedBlankets: [{ blanket: 'BC', why: 'inactive' }] });
  });

  it('rule 328: who may not write one of the ticked ones makes nothing', () => {
    ba();
    agree('BM', [['DESK', 100, 50]], { kind: 'purchase' });
    expect(model.blanket.callOff(['BA', 'BM'], 'C', { by: ['sales'] })).toEqual(refusedBy('role'));
    expect(model.orders()).toEqual([]);
  });

  it('rule 325: a replacement, and a return and a receipt that are reversed after closing', () => {
    agree('BM', [['DESK', 100, 50]], { kind: 'purchase' });
    buys('P', [['DESK', 60]]);
    expect(receive([['P', 1, 60]], { id: 'D' })).toEqual(OK);
    expect(sendBack('D', [[1, 10, { replacement: true }]], { id: 'R' })).toEqual(OK);
    reopen('P');
    confirm('P');
    // What is to be replaced came back, and not for good.
    expect(stands('BM')[0]).toBe('60');
    expect(model.closeOrder('P')).toEqual(OK);
    expect(stands('BM')[0]).toBe('50');
    expect(takeBack('R')).toEqual(OK);
    expect(takeBack('D')).toEqual(OK);
    expect(stands('BM')).toEqual(['0', '100']);
    expect(onHand()).toBe('1000');
  });

  it('rule 50: what a blanket order names keeps its unit', () => {
    ba();
    draftBlanket('BN', [['OIL', 5, 2]]);
    expect(model.saveItem({ code: 'OIL', unit: 'litre', decimals: 1 })).toEqual(refusedBy(50));
  });

  it('orders without a blanket order are as before', () => {
    bought('P', [['DESK', 5]]);
    expect(line('P')).not.toHaveProperty('blanket');
  });
});
