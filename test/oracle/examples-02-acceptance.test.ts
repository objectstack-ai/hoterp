import { beforeEach, describe, expect, it } from 'vitest';
import {
  begin, bought, buy, change, confirm, deliver, draftOf, free, holds, issue, line, model, move, OK, onHand, orderLines, receive, refusedBy,
  reopen, REPLACED, reserved, runsLow, sell, sendBack, setLine, sold, T, takeBack, type Goods, type Rest,
} from './bench';
import type { Item } from './model';

// The model against the examples of docs/stages/02/examples.md that came from the acceptance of sales and purchasing, 123 to 134. Of these it
// holds the quantities, prices, amounts and refusals. *Progress* and what is printed (122 too) are the app's own. Each number below is the example's.

beforeEach(begin);

/** Saves an item that is not among those of the bench. */
const item = (code: string, unit: string, decimals: number, more: Partial<Item> = {}) => expect(model.saveItem({ code, unit, decimals, ...more })).toEqual(OK);
const unit = (code: string, name: string, base: string | number) => expect(model.saveUnit(code, name, base)).toEqual(OK);
const unpriced = { price: undefined };
const total = (id: string) => model.order(id).total;
/** The lines of the first draft that *Deliver* or *Receive* on the order makes. */
const proposed = (press: 'deliver' | 'receive', what: Parameters<typeof model.deliver>[0], as: string) => {
  expect(model[press](what, as)).toMatchObject({ ok: true, made: [`${as}-1`] });
  return draftOf(`${as}-1`).lines;
};
/** These names and no others, in any order: the design does not say one. */
const justThese = (...names: string[]) => expect.toSatisfy((found: string[]) => [...found].sort().join() === names.sort().join());
const post = (id: string) => expect(model.postDocument(id)).toEqual(OK);

describe('from the acceptance of sales and purchasing', () => {
  it('EX-02-123 three deliveries in two units', () => {
    item('TILE', 'piece', 0);
    unit('TILE', 'box', 24);
    item('WIRE', 'metre', 2);
    unit('WIRE', 'roll', '30.48');
    holds([['TILE', 100], ['WIRE', 106.68]]);
    sell('A', [['TILE', 7, { unit: 'box', price: '13.37', discount: '3.5' }], ['WIRE', '3.5', { unit: 'roll', price: '41.255' }]]);
    expect([line('A').amount, line('A', 2).amount, total('A')]).toEqual(['90.31', '144.39', '234.7']);
    confirm('A');
    expect(line('A')).toMatchObject({ ordered: '168', reserved: '100' });
    expect(line('A', 2)).toMatchObject({ ordered: '106.68', reserved: '106.68' });

    expect(proposed('deliver', 'A', 'D')).toEqual([['A', 1, '100', 'piece'], ['A', 2, '3.5', 'roll']]);
    expect(model.deliver('A', 'X')).toEqual({ ok: true, made: [], drafts: ['D-1'] });
    const [first, second] = model.document('D-1').lines;
    expect(model.saveDocument({
      id: 'D-1', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN',
      lines: [{ line: first.line, order: 'A', orderLine: 1, quantity: 4, unit: 'box' }, { line: second.line, order: 'A', orderLine: 2, quantity: '1.25', unit: 'roll' }],
    })).toEqual(OK);
    post('D-1');
    expect(line('A')).toMatchObject({ delivered: '96', open: '72', reserved: '4' });
    expect(line('A', 2)).toMatchObject({ delivered: '38.1', open: '68.58', reserved: '68.58' });
    expect([onHand('TILE'), onHand('WIRE')]).toEqual(['4', '68.58']);

    holds([['TILE', 120]]);
    model.shareOut();
    expect([line('A').reserved, free('TILE'), line('A', 2).reserved]).toEqual(['72', '52', '68.58']);
    expect(proposed('deliver', 'A', 'E')).toEqual([['A', 1, '3', 'box'], ['A', 2, '2.25', 'roll']]);
    post('E-1');
    expect(line('A')).toMatchObject({ delivered: '168', open: '0' });
    expect(line('A', 2)).toMatchObject({ delivered: '106.68', open: '0' });
    expect([onHand('TILE'), onHand('WIRE')]).toEqual(['52', '0']);
  });

  it('EX-02-124 who gets what became free', () => {
    item('LAMP', 'piece', 0);
    holds([['LAMP', 23]]);
    sold('S1', [['LAMP', 15]]);
    sold('S2', [['LAMP', 14, { due: T(27) }]]);
    sold('S3', [['LAMP', 9, { due: T(19) }]]);
    const share = (...orders: string[]) => [...reserved(...orders), free('LAMP')];
    expect(share('S1', 'S2', 'S3')).toEqual(['15', '8', '0', '0']);
    const answer = issue([['LAMP', 1]], 'own use');
    expect(answer).toEqual(refusedBy(42));
    expect(answer).toMatchObject({ reservedFor: justThese('S1', 'S2') });
    reopen('S1');
    expect(setLine('S1', 1, { quantity: 11 })).toEqual(OK);
    confirm('S1');
    expect(model.order('S1').revision).toBe(2);
    expect(share('S1', 'S2', 'S3')).toEqual(['11', '8', '0', '4']);
    model.shareOut();
    expect(share('S1', 'S2', 'S3')).toEqual(['11', '8', '4', '0']);
    holds([['LAMP', 6]]);
    model.shareOut();
    expect(share('S1', 'S2', 'S3')).toEqual(['11', '9', '9', '0']);
    expect(model.closeOrder('S2')).toEqual(OK);
    expect(share('S1', 'S2', 'S3')).toEqual(['11', '0', '9', '9']);
    sold('S4', [['LAMP', 5]], { reserve: 'by hand' });
    model.shareOut();
    expect(share('S1', 'S2', 'S3', 'S4')).toEqual(['11', '0', '9', '0', '9']);
    expect(model.reserve('S4')).toEqual(OK);
    expect(share('S1', 'S2', 'S3', 'S4')).toEqual(['11', '0', '9', '5', '4']);
    expect(model.order('S4').reserve).toBe('when confirmed');
    expect(issue([['LAMP', 7]], 'scrap')).toEqual(OK);
    expect(share('S1', 'S2', 'S3', 'S4')).toEqual(['11', '0', '9', '5', '-3']);
    expect(model.reservedBeyond()).toEqual([{ item: 'LAMP', warehouse: 'MAIN', usable: '22', reserved: '25', orders: ['S3', 'S1', 'S4'] }]);
    expect(model.release('S4')).toEqual(OK);
    expect([free('LAMP'), model.order('S4').reserve]).toEqual(['2', 'by hand']);
    expect(model.reserve('S4')).toEqual(OK);
    expect(line('S4')).toMatchObject({ reserved: '2', open: '5' });
    expect(model.reservedBeyond()).toEqual([]);
  });

  it('EX-02-125 a confirmed order changed twice, and a unit that now holds less', () => {
    item('BOLT', 'piece', 0);
    unit('BOLT', 'pack', 12);
    expect(model.addSalesPrice({ item: 'BOLT', unit: 'piece', currency: 'USD', from: T(-30), price: '0.55' })).toEqual(OK);
    holds([['BOLT', 100]]);
    sold('A', [['BOLT', 5, { unit: 'pack', price: '6.35', discount: '12.5' }]]);
    expect(line('A')).toMatchObject({ amount: '27.78', ordered: '60', reserved: '60' });
    expect(deliver([['A', 1, 2, { unit: 'pack' }]])).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '24', reserved: '36' });
    expect(onHand('BOLT')).toBe('76');

    reopen('A');
    unit('BOLT', 'pack', 10);
    expect(change('A', ([first]) => [{ ...first, quantity: 4 }, ...orderLines([['BOLT', 3, { unit: 'pack', ...unpriced }]])])).toEqual(OK);
    confirm('A');
    expect(line('A')).toMatchObject({ ordered: '48', open: '24', reserved: '24', amount: '22.23' });
    expect(line('A', 2)).toMatchObject({ price: '5.5', ordered: '30', amount: '16.5' });
    expect(model.order('A')).toMatchObject({ total: '38.73', revision: 2 });
    expect(proposed('deliver', 'A', 'D')).toEqual([['A', 1, '24', 'piece'], ['A', 2, '3', 'pack']]);
    expect(model.deleteDocument('D-1')).toEqual(OK);

    reopen('A');
    expect(setLine('A', 1, { quantity: 1 })).toEqual(OK);
    expect(model.confirm('A')).toEqual(refusedBy(31));
    expect(model.order('A')).toMatchObject({ status: 'draft', revision: 2 });
    expect(setLine('A', 1, { unit: 'piece' })).toEqual(OK);
    expect(line('A').price).toBe('0.55');
    expect(setLine('A', 1, { unit: 'pack', quantity: 2 })).toEqual(OK);
    expect(line('A').price).toBe('5.5');
    expect(model.confirm('A')).toEqual(refusedBy(31));
    expect(setLine('A', 1, { quantity: 3 })).toEqual(OK);
    confirm('A');
    expect(line('A')).toMatchObject({ ordered: '30', open: '6', reserved: '6', amount: '14.44' });
    expect(model.order('A')).toMatchObject({ total: '30.94', revision: 3 });
    expect(proposed('deliver', 'A', 'E')).toEqual([['A', 1, '0.6', 'pack'], ['A', 2, '3', 'pack']]);
    post('E-1');
    expect([onHand('BOLT'), line('A').reserved, line('A', 2).reserved, line('A').open, line('A', 2).open]).toEqual(['40', '0', '0', '0', '0']);
  });

  it('EX-02-126 more than ordered, within a percentage that changes', () => {
    const mayExceed = (percent: string | number) => item('CABLE', 'metre', 1, { mayExceed: percent });
    mayExceed('7.5');
    bought('P', [['CABLE', '87.3', { price: '1.2345' }]]);
    expect(line('P').amount).toBe('107.77');
    expect(receive([['P', 1, 50]], { id: 'R1' })).toEqual(OK);
    expect(proposed('receive', 'P', 'D')).toEqual([['P', 1, '37.3', 'metre']]);
    const postWith = (id: string, quantity: string) => {
      expect(model.saveDocument({ id, kind: 'receipt', partner: 'MILL', warehouse: 'MAIN', lines: [{ line: 1, order: 'P', orderLine: 1, quantity }] })).toEqual(OK);
      return model.postDocument(id);
    };
    expect(postWith('D-1', '43.9')).toEqual(refusedBy(35));
    expect(postWith('D-1', '43.8')).toEqual(OK);
    expect(line('P')).toMatchObject({ delivered: '93.8', open: '0' });

    expect(sendBack('R1', [[1, 10, REPLACED]], { id: 'B' })).toEqual(OK);
    expect(line('P')).toMatchObject({ returned: '10', toBeReplaced: '10', open: '3.5' });
    expect(onHand('CABLE')).toBe('83.8');
    mayExceed(2);
    expect(line('P')).toMatchObject({ delivered: '93.8', open: '3.5' });
    expect(takeBack('B')).toEqual(refusedBy(35));
    expect(proposed('receive', 'P', 'E')).toEqual([['P', 1, '3.5', 'metre']]);
    expect(postWith('E-1', '5.3')).toEqual(refusedBy(35));
    expect(postWith('E-1', '5.2')).toEqual(OK);
    expect(line('P')).toMatchObject({ delivered: '99', toBeReplaced: '10', open: '0' });
    expect(onHand('CABLE')).toBe('89');
    mayExceed('7.5');
    expect(takeBack('B')).toEqual(refusedBy(35));
  });

  it('EX-02-127 a return, partly with a replacement', () => {
    item('CHAIR', 'piece', 0);
    model.saveWarehouse('RETURNS');
    holds([['CHAIR', 12]]);
    sold('A', [['CHAIR', 20]]);
    const stands = () => {
      const { delivered, returned, toBeReplaced, open, reserved: kept } = line('A');
      return [delivered, returned, toBeReplaced, open, kept, onHand('CHAIR'), onHand('CHAIR', 'RETURNS')].map(Number);
    };
    expect(stands()).toEqual([0, 0, 0, 20, 12, 12, 0]);
    expect(deliver([['A', 1, 12]], { id: 'D' })).toEqual(OK);
    expect(stands()).toEqual([12, 0, 0, 8, 0, 0, 0]);
    expect(sendBack('D', [[1, 3, REPLACED], [1, 2]], { id: 'B', warehouse: 'RETURNS' })).toEqual(OK);
    expect(stands()).toEqual([12, 5, 3, 11, 0, 0, 5]);
    expect(sendBack('D', [[1, 8]], { id: 'C' })).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 7, { line: 1 }]], { id: 'C' })).toEqual(OK);
    expect(takeBack('C')).toEqual(OK);
    expect(stands()).toEqual([12, 5, 3, 11, 0, 0, 5]);
    expect(takeBack('D')).toEqual(refusedBy(40));
    holds([['CHAIR', 30]]);
    model.shareOut();
    expect(stands()).toEqual([12, 5, 3, 11, 11, 30, 5]);
    expect(proposed('deliver', 'A', 'E')).toEqual([['A', 1, '11', 'piece']]);
    expect(model.deleteDocument('E-1')).toEqual(OK);
    expect(deliver([['A', 1, 9]], { id: 'F' })).toEqual(OK);
    expect(stands()).toEqual([21, 5, 3, 2, 2, 21, 5]);
    expect(takeBack('B')).toEqual(refusedBy(35));
    expect(deliver([['A', 1, 2]])).toEqual(OK);
    expect(stands()).toEqual([23, 5, 3, 0, 0, 19, 5]);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(sendBack('F', [[1, 1, REPLACED]], { warehouse: 'RETURNS' })).toEqual(refusedBy(38));
    expect(sendBack('F', [[1, 1]], { warehouse: 'RETURNS' })).toEqual(OK);
    expect(stands()).toEqual([23, 6, 3, 0, 0, 19, 6]);
  });

  describe('EX-02-128 whose price, from which day, in which unit and currency', () => {
    beforeEach(() => {
      item('PAINT', 'litre', 3);
      unit('PAINT', 'can', '2.5');
      for (const code of ['ACME', 'BETA']) model.saveCustomer({ code });
      for (const [customer, of, from, price] of [
        [undefined, 'litre', '2026-01-01', '7.12345'], [undefined, 'can', '2026-06-01', '17.5'],
        ['ACME', 'litre', '2026-03-01', '6.54321'], ['ACME', 'litre', '2026-12-01', '6.8'],
      ] as const) expect(model.addSalesPrice({ item: 'PAINT', unit: of, currency: 'USD', customer, from, price })).toEqual(OK);
    });
    const orderOf = (lines: Goods[], rest: Rest) => {
      sell('A', lines, rest);
      return line('A');
    };

    it.each([
      ['ACME', '2026-12-20', 3, 'can', {}, '17', '51'],
      ['ACME', '2026-07-01', 3, 'can', {}, '16.35803', '49.07'],
      ['ACME', '2026-02-15', 3, 'can', {}, '17.80863', '53.43'],
      ['BETA', '2026-12-20', 3, 'can', {}, '17.5', '52.5'],
      ['BETA', '2026-12-20', '4.5', 'litre', {}, '7.12345', '32.06'],
      ['BETA', '2026-05-01', 4, 'can', { discount: '12.25' }, '17.80863', '62.51'],
    ])('%s on %s: %s %s', (partner, date, quantity, of, more, price, amount) => {
      expect(orderOf([['PAINT', quantity, { unit: of, ...unpriced, ...more }]], { partner, date })).toMatchObject({ price, amount });
    });

    it('no price in EUR', () => {
      expect(orderOf([['PAINT', 1, { unit: 'can', ...unpriced }]], { partner: 'BETA', date: '2026-12-20', currency: 'EUR' })).toMatchObject({ price: null, amount: null });
      expect(model.confirm('A')).toEqual(refusedBy(28));
    });

    it.each([
      ['JPY', [['PAINT', 3, { unit: 'can', price: '1234.5', discount: 1 }], ['PAINT', 1, { unit: 'can', price: '0.5' }]], ['3666', '1'], '3667'],
      ['KWD', [['PAINT', 2, { unit: 'can', price: '1.23456' }], ['PAINT', 1, { unit: 'can', price: '0.0005' }]], ['2.469', '0.001'], '2.47'],
    ] as [string, Goods[], string[], string][])('typed prices in %s', (currency, lines, amounts, all) => {
      sell('A', lines, { currency });
      expect(model.order('A').lines.map(({ amount }) => amount)).toEqual(amounts);
      expect(total('A')).toBe(all);
    });

    it('what the suppliers ask', () => {
      model.saveSupplier({ code: 'NORTH' });
      expect(model.saveSupplierItem({ item: 'PAINT', supplier: 'MILL', unit: 'can', currency: 'USD', price: '11.25' })).toEqual(OK);
      expect(model.saveSupplierItem({ item: 'PAINT', supplier: 'NORTH', unit: 'litre', currency: 'USD', price: '4.4444' })).toEqual(OK);
      buy('P', [['PAINT', 2, { unit: 'can', ...unpriced }], ['PAINT', 10, unpriced]]);
      expect(line('P')).toMatchObject({ price: '11.25', amount: '22.5' });
      expect(line('P', 2)).toMatchObject({ price: null, amount: null });
      expect(model.order('P')).toMatchObject({ total: '22.5', withoutPrice: 1 });
      confirm('P');
      buy('Q', [['PAINT', 4, { unit: 'can', ...unpriced }]], { partner: 'NORTH' });
      expect(line('Q')).toMatchObject({ price: '11.111', amount: '44.44' });
    });
  });

  it('EX-02-129 running low with orders counted in', () => {
    // The example's GLUE, which the bench has in kilograms.
    item('PASTE', 'piece', 0, { batches: true, supplier: 'MILL' });
    expect(model.saveBatch({ item: 'PASTE', number: 'OLD', expires: T(30) })).toEqual(OK);
    expect(model.saveBatch({ item: 'PASTE', number: 'NEW' })).toEqual(OK);
    expect(model.saveLevel({ item: 'PASTE', warehouse: 'MAIN', minimum: 40, target: 150 })).toEqual(OK);
    holds([['PASTE', 8, 'OLD'], ['PASTE', 41, 'NEW']]);
    bought('P1', [['PASTE', 50]]);
    expect(receive([['P1', 1, 14, 'NEW']])).toEqual(OK);
    expect(model.saveBatch({ item: 'PASTE', number: 'OLD', expires: T(-1) })).toEqual(OK);
    sold('S', [['PASTE', 71]]);
    buy('P2', [['PASTE', 45]]);
    const low = { projected: '20', low: true, suggested: '130' };
    expect(onHand('PASTE')).toBe('63');
    expect(model.available('PASTE', 'MAIN').usable).toBe('55');
    expect(runsLow()).toEqual(low);

    reopen('P1');
    expect(change('P1', ([first]) => [{ ...first, quantity: 90 }, ...orderLines([['PASTE', 10]])])).toEqual(OK);
    expect(runsLow()).toEqual(low);
    const ticked = [{ item: 'PASTE', warehouse: 'MAIN' }];
    expect(model.orderLow(ticked, 'N')).toEqual({ ok: true, made: ['N-1'], partly: ['P1', 'P2'] });
    expect(model.order('N-1')).toMatchObject({ partner: 'MILL', status: 'draft', lines: [{ item: 'PASTE', quantity: '75' }] });
    expect(model.orderLow(ticked, 'M')).toMatchObject({ ok: true, made: [], drafts: justThese('P1', 'P2', 'N-1') });

    expect(deliver([['S', 1, 20, 'NEW']])).toEqual(OK);
    expect(model.available('PASTE', 'MAIN').usable).toBe('35');
    expect([line('S').open, runsLow().projected]).toEqual(['51', '20']);
    confirm('P1');
    expect([line('P1').open, line('P1', 2).open]).toEqual(['76', '10']);
    expect(runsLow()).toEqual({ projected: '70', low: false, suggested: null });
    expect(model.orderLow(ticked, 'K')).toMatchObject({ ok: true, made: [] });
  });

  it('EX-02-130 batches in a delivery, and who may take the rest', () => {
    item('YEAST', 'kilogram', 3, { batches: true });
    unit('YEAST', 'sack', '12.5');
    model.saveWarehouse('COLD');
    const expiresOn = (number: string, expires?: string) => expect(model.saveBatch({ item: 'YEAST', number, expires })).toEqual(OK);
    expiresOn('B1', T(17));
    expiresOn('B2', T(39));
    expiresOn('B3', T(30));
    expiresOn('B4');
    holds([['YEAST', 8.25, 'B1'], ['YEAST', 20, 'B2'], ['YEAST', 5, 'B3'], ['YEAST', 30, 'B4']], { to: 'COLD' });
    expiresOn('B3', T(-1));
    expect(model.available('YEAST', 'COLD').usable).toBe('58.25');
    sold('X', [['YEAST', 3, { unit: 'sack', warehouse: 'COLD' }]]);
    sold('Y', [['YEAST', 25, { warehouse: 'COLD' }]], { partner: 'SOUTH' });
    expect(reserved('X', 'Y')).toEqual(['37.5', '20.75']);

    expect(proposed('deliver', 'X', 'D')).toEqual([['X', 1, '3', 'sack']]);
    expect(model.fillDelivery('D-1')).toEqual(OK);
    expect(model.document('D-1').lines.map(({ batch, quantity, unit: of }) => [batch, quantity, of]))
      .toEqual([['B1', '8.25', 'kilogram'], ['B2', '20', 'kilogram'], ['B4', '9.25', 'kilogram']]);
    const answer = move('issue', [['YEAST', 1, 'B4']], { reason: 'own use', note: 'As told', from: 'COLD' });
    expect(answer).toEqual(refusedBy(42));
    expect(answer).toMatchObject({ reservedFor: justThese('X', 'Y') });
    expect(move('issue', [['YEAST', 5, 'B3']], { reason: 'scrap', note: 'As told', from: 'COLD' })).toEqual(OK);
    expect(reserved('X', 'Y')).toEqual(['37.5', '20.75']);
    post('D-1');
    expect([line('X').open, onHand('YEAST', 'COLD'), line('Y').reserved]).toEqual(['0', '20.75', '20.75']);

    const sent = model.document('D-1').lines.find(({ batch }) => batch === 'B4')!.line;
    expect(sendBack('D-1', [[sent, 2.5]])).toEqual(OK);
    model.shareOut();
    expect([line('Y').reserved, line('Y').open, onHand('YEAST', 'COLD')]).toEqual(['23.25', '25', '23.25']);
    expect(proposed('deliver', 'Y', 'E')).toEqual([['Y', 1, '23.25', 'kilogram']]);
  });

  it('EX-02-131 goods bought for an order', () => {
    item('DOOR', 'piece', 0);
    sold('S', [['DOOR', 14]], { reserve: 'by hand' });
    bought('P', [['DOOR', 20, { for: { order: 'S', line: 1 } }]]);
    const stands = () => [onHand('DOOR'), line('S').reserved, free('DOOR')].map(Number);
    expect(stands()).toEqual([0, 0, 0]);
    expect(receive([['P', 1, 9]])).toEqual(OK);
    expect(stands()).toEqual([9, 9, 0]);
    expect(receive([['P', 1, 11]], { id: 'R' })).toEqual(OK);
    expect(stands()).toEqual([20, 14, 6]);
    expect(issue([['DOOR', 7]], 'own use')).toEqual(refusedBy(42));
    expect(sendBack('R', [[1, 8, REPLACED]])).toEqual(OK);
    expect(stands()).toEqual([12, 12, 0]);
    expect(receive([['P', 1, 8]])).toEqual(OK);
    expect(stands()).toEqual([20, 14, 6]);
    expect(line('P')).toMatchObject({ delivered: '28', returned: '8', toBeReplaced: '8', open: '0' });
    expect(model.order('S').reserve).toBe('by hand');
  });

  it('EX-02-132 two orders on one delivery, and what a draft already holds', () => {
    item('FRAME', 'piece', 0);
    item('HOURS', 'hour', 2, { kind: 'service' });
    holds([['FRAME', 17]]);
    const byHand = { reserve: 'by hand' } as const;
    sold('P', [['FRAME', 10]]);
    sold('Q', [['FRAME', 12], ['HOURS', '1.75', { warehouse: undefined, price: '48.40' }]], byHand);
    sold('R', [['FRAME', 6]], byHand);
    expect([line('P').reserved, line('Q', 2).amount]).toEqual(['10', '84.7']);
    expect(model.saveDocument({ id: 'D', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [{ order: 'Q', orderLine: 1, quantity: 5 }] })).toEqual(OK);

    const ticked = [{ order: 'P', line: 1 }, { order: 'Q', line: 1 }, { order: 'Q', line: 2 }, { order: 'R', line: 1 }];
    expect(model.deliver(ticked, 'E')).toEqual({ ok: true, made: ['E-1'], drafts: ['D'] });
    expect(draftOf('E-1').lines).toEqual([['P', 1, '10', 'piece'], ['Q', 1, '2', 'piece'], ['Q', 2, '1.75', 'hour']]);
    for (const id of ['D', 'E-1']) post(id);
    expect([onHand('FRAME'), line('Q').open, line('Q', 2).open, line('P').open]).toEqual(['0', '5', '0', '0']);
  });

  it("EX-02-133 a delivery from another warehouse than the order's", () => {
    item('SHELF', 'piece', 0);
    holds([['SHELF', 6]]);
    holds([['SHELF', 5]], { to: 'SHOP' });
    sold('U', [['SHELF', 6]]);
    sold('V', [['SHELF', 2, { warehouse: 'SHOP' }]], { partner: 'SOUTH' });
    expect(reserved('U', 'V')).toEqual(['6', '2']);
    expect(deliver([['U', 1, 4]], { warehouse: 'SHOP' })).toEqual(refusedBy(42));
    expect(deliver([['U', 1, 3]], { warehouse: 'SHOP' })).toEqual(OK);
    expect(onHand('SHELF', 'SHOP')).toBe('2');
    expect(line('U')).toMatchObject({ delivered: '3', open: '3', reserved: '3' });
    expect(free('SHELF')).toBe('3');
  });

  it('EX-02-134 closed, reopened, a line at zero, copied', () => {
    item('STOOL', 'piece', 0);
    item('BENCH', 'piece', 0);
    holds([['STOOL', 20], ['BENCH', 20]]);
    sold('A', [['STOOL', 9, { due: T(5), price: '12.5' }], ['BENCH', 4]]);
    expect(deliver([['A', 1, 5]])).toEqual(OK);
    const stands = () => [line('A').open, line('A', 2).open, ...reserved('A'), line('A', 2).reserved].map(Number);
    expect(stands()).toEqual([4, 4, 4, 4]);
    expect(model.cancel('A')).toEqual(refusedBy(32));
    expect(model.closeOrder('A')).toEqual(OK);
    expect(stands()).toEqual([0, 0, 0, 0]);
    reopen('A');
    expect(stands()).toEqual([4, 4, 0, 0]);
    expect(deliver([['A', 1, 1]])).toEqual(refusedBy(34));
    expect(setLine('A', 2, { quantity: 0 })).toEqual(OK);
    confirm('A');
    expect(model.order('A').revision).toBe(2);
    expect(stands()).toEqual([4, 0, 4, 0]);
    expect(line('A', 2).ordered).toBe('0');

    expect(model.copyOrder('A', 'B')).toEqual(OK);
    expect(model.order('B')).toMatchObject({ status: 'draft', date: T(), revision: 0 });
    expect(model.order('B').lines).toHaveLength(1);
    expect(line('B')).toMatchObject({ item: 'STOOL', quantity: '9', price: '12.5', delivered: '0' });
    expect(line('B').due ?? null).toBeNull();
    expect(deliver([['A', 1, 4]])).toEqual(OK);
    expect(stands()).toEqual([0, 0, 0, 0]);
  });
});
