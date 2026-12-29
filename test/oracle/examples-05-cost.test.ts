/** The worked examples of docs/stages/05/examples.md about what outside work costs, on the model with costs. */
import { beforeEach, describe, expect, it } from 'vitest';
import { change, confirm, model, OK, onDay, reopen, setLine, T } from './bench';
import { begin, billed, credited, ordered, received } from './cost-bench';
import { did, plan, release } from './making-bench';
import { taxRate } from './money-bench';
import { beginOutside, BRIGHT, coating, PACK, pieces, receiveWork, WELD } from './outside-bench';

const run = () => model.costs.run();
const beginAll = () => beginOutside(() => begin(true, { outsideWorkCosts: true }));
/** Work centers have no rate. */
const withoutWork = ({ work, ...rest }: Record<'material' | 'work' | 'outside' | 'together', string>) => {
  expect(work).toBe('0');
  return rest;
};
const { cost, expected, notBilled, production, worth } = {
  cost: (day?: string) => withoutWork(model.costs.making.cost('W', day)),
  expected: () => model.costs.making.expected('W'),
  notBilled: (day?: string) => model.costs.outside.notBilled(day),
  production: (day?: string) => model.costs.outside.production(day),
  worth: (report = 'packed', day?: string) => withoutWork(model.costs.making.report(report, day)),
};
const released = () => {
  received('stock', [['TUBE', 200, 2], ['HANGER', 50, 0.5]]);
  plan('W', 'FRAME', 20);
  release('W');
};
/** Everything of the order: 20 welded, sent with their 40 HANGER, coated and received as `R`. */
const coated = () => {
  expect(did('W', WELD, 20)).toEqual(OK);
  expect(pieces('issue', 20, [['HANGER', 40]])).toEqual(OK);
  expect(receiveWork('P', 20, 0, { id: 'R' })).toEqual(OK);
};
const packed = (count: number, id = 'packed') => expect(did('W', PACK, count, 0, { id })).toEqual(OK);
const finished = () => expect(model.making.finish('W')).toMatchObject(OK);
const billAt = (amount: number, rest = {}) => billed('bill', [{ goods: ordered('P'), quantity: 20, amount }], { partner: BRIGHT, ...rest });
/** Of the 20 that were made. */
const apiece = () => Number(worth().together) / 20;
/** EX-05-51 up to the bill. */
const made = () => {
  released();
  coating('P', 20);
  coated();
  packed(20);
  finished();
  run();
};

beforeEach(beginAll);

describe('what outside work costs', () => {
  it('EX-05-51 expected, then billed', () => {
    made();
    expect(cost()).toEqual({ material: '140', outside: '120', together: '260' });
    expect(worth()).toEqual({ material: '140', outside: '120', together: '260' });
    expect(apiece()).toBe(13);
    expect(notBilled()).toBe('120');
    billAt(126);
    run();
    expect(worth()).toEqual({ material: '140', outside: '126', together: '266' });
    expect(apiece()).toBe(13.3);
    expect(notBilled()).toBe('0');
  });

  it('EX-05-52 scrap', () => {
    for (const paysScrap of [false, true]) {
      beginAll();
      released();
      coating('P', 20, { paysScrap });
      expect(did('W', WELD, 12)).toEqual(OK);
      expect(receiveWork('P', 10, 1)).toEqual(OK);
      expect(cost().outside).toBe(paysScrap ? '66' : '60');
    }
  });

  it('EX-05-53 before the order is finished', () => {
    released();
    run();
    coating('P', 20);
    run();
    coated();
    packed(4);
    run();
    expect(worth()).toEqual({ material: '28', outside: '24', together: '52' });
  });

  const withoutPrice = () => {
    model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, unit: 'piece', currency: 'USD' });
    released();
    run();
    expect(expected()).toMatchObject({ material: '140', outside: '0', withoutPrice: [20] });
  };
  it('EX-05-134 no price', () => {
    withoutPrice();
    // Nothing is packed before it was received for a confirmed purchase order: that one has no price.
    coating('P', 20, { price: undefined });
    coated();
    packed(4);
    run();
    expect(worth()).toEqual({ material: '28', outside: '0', together: '28' });
    expect(expected()).toMatchObject({ outside: '0', withoutPrice: [20] });
    reopen('P');
    expect(setLine('P', 1, { price: 6, operation: { order: 'W', number: 20 }, warehouse: undefined })).toEqual(OK);
    confirm('P');
    run();
    expect(expected()).toMatchObject({ outside: '120', withoutPrice: [] });
    expect(worth().together).toBe('28');
    packed(16, 'the rest');
    finished();
    run();
    expect([worth().together, worth('the rest').together]).toEqual(['52', '208']);
    expect(cost()).toEqual({ material: '140', outside: '120', together: '260' });
    expect(notBilled()).toBe('120');
    billAt(126);
    run();
    expect([worth().together, worth('the rest').together, notBilled()]).toEqual(['53.2', '212.8', '0']);
  });

  it('292: a Confirm and a report that one run meets: first the amount, then the report', () => {
    withoutPrice();
    coating('P', 20, { price: 6 });
    coated();
    packed(4);
    run();
    expect(worth()).toEqual({ material: '28', outside: '24', together: '52' });
  });

  it('EX-05-55 the account of production', () => {
    for (const nextMonth of [false, true]) {
      beginAll();
      made();
      const end = T();
      const billDay = nextMonth ? T(40) : end;
      onDay(nextMonth ? 40 : 0, () => {
        billAt(120, { date: billDay });
        run();
      });
      expect(production(end)).toEqual(nextMonth
        ? { billed: '0', used: '140', made: '-260', notBilled: '120', left: '0' }
        : { billed: '120', used: '140', made: '-260', notBilled: '0', left: '0' });
      expect(production(billDay)).toMatchObject({ billed: '120', notBilled: '0', left: '0' });
    }
  });

  it('EX-05-56 a credit', () => {
    made();
    billAt(126);
    credited('credit', [{ bill: 'bill', amount: 10 }], { partner: BRIGHT });
    run();
    expect(cost().outside).toBe('116');
    expect(worth()).toEqual({ material: '140', outside: '116', together: '256' });
    expect(apiece()).toBe(12.8);
  });

  it('EX-05-57 a tax that counts as cost', () => {
    const rate = taxRate(10, true);
    released();
    coating('P', 20, { taxRate: rate });
    run();
    coated();
    packed(4);
    run();
    expect(worth()).toEqual({ material: '28', outside: '26.4', together: '54.4' });
  });

  it('EX-05-58 the price comes later', () => {
    withoutPrice();
    coating('P', 20, { price: 6 });
    run();
    coated();
    packed(4);
    run();
    expect(worth().together).toBe('52');
  });

  it('EX-05-59 a price that was wrong', () => {
    for (const deleted of [false, true]) {
      beginAll();
      released();
      run();
      coating('P', 20);
      run();
      coated();
      coating('wrong', 20, { price: 600 });
      run();
      expect(expected()!.outside).toBe('12000');
      if (!deleted) expect(model.cancel('wrong')).toEqual(OK);
      else {
        expect(model.reopen('wrong')).toEqual(OK);
        expect(change('wrong', () => [{ item: 'TUBE', quantity: 1, warehouse: 'MAIN' }])).toEqual(OK);
      }
      run();
      packed(4);
      run();
      expect(worth()).toEqual({ material: '28', outside: '24', together: '52' });
    }
    // Reported before it is cancelled.
    beginAll();
    released();
    coating('P', 20);
    coated();
    coating('wrong', 20, { price: 600 });
    run();
    packed(4);
    run();
    expect(worth().together).toBe('2428');
    expect(model.cancel('wrong')).toEqual(OK);
    run();
    expect(worth().together).toBe('2428');
    packed(16, 'the rest');
    finished();
    run();
    expect([worth().together, worth('the rest').together]).toEqual(['52', '208']);
  });

  it('EX-05-135 the other order is cancelled before the job has run', () => {
    released();
    coating('P', 20);
    coated();
    coating('wrong', 20, { price: 600 });
    run();
    packed(4);
    expect(model.cancel('wrong')).toEqual(OK);
    run();
    expect(worth().together).toBe('52');
  });

  it('EX-05-60 billed before it is there', () => {
    released();
    coating('P', 20);
    expect(did('W', WELD, 20)).toEqual(OK);
    expect(pieces('issue', 20, [['HANGER', 40]])).toEqual(OK);
    billAt(120);
    run();
    const month = T();
    onDay(40, () => {
      expect(receiveWork('P', 20, 0, { date: T(40) })).toEqual(OK);
      run();
    });
    const { billedAhead } = model.costs.outside;
    expect([month, T(40)].map((day) => [billedAhead(day), notBilled(day)])).toEqual([['120', '0'], ['0', '0']]);
    // Nothing is made yet: all of it is still on the account.
    expect(production(month)).toEqual({ billed: '120', used: '140', made: '0', notBilled: '0', left: '260' });
    expect(cost(month).outside).toBe('0');
    expect(cost(T(40)).outside).toBe('120');
  });

  it('EX-05-133 settled outside', () => {
    made();
    expect(model.money.saveBill({ id: 'S', side: 'purchase', kind: 'settled outside', partner: BRIGHT, lines: [{ goods: ordered('P'), quantity: 20 }] })).toEqual(OK);
    expect(model.money.postBill('S')).toEqual(OK);
    onDay(1, () => {
      expect(model.close(T())).toEqual(OK);
      expect(model.closeAccounts(T())).toMatchObject({ ok: false, rule: 88, says: expect.stringContaining('COATING') });
      run();
      expect(model.closeAccounts(T())).toEqual(OK);
    });
    expect(notBilled()).toBe('0');
    expect(production()).toEqual({ billed: '120', used: '140', made: '-260', notBilled: '0', left: '0' });
    const [journal] = onDay(1, () => model.costs.export()) as { lines: Record<string, string> }[];
    expect(journal.lines).toMatchObject({ 'opening stock': '-120' });
    expect(journal.lines).not.toHaveProperty('production');
  });
});
