import { beforeEach, describe, expect, it } from 'vitest';
import { batch, bought, confirm, deliver, holds, model, move, moveTo, OK, onDay, receive, refusedBy, REPLACED, reopen, sell, sendBack, setLine, sold, T, using } from './bench';
import { addCost, begin, billed, billReversed, credited, issued, left, missing, ordered, plain, received, setCost, valueRows, worth } from './cost-bench';
import { credit, figuresOf, owed, owes, pressBill, startMoney, taxRate, write } from './money-bench';

// The model against EX-03-187 to 205 of docs/stages/03/examples.md, which came with the fourth batch of additions, on 26 December. Each
// number below is the example's. EX-03-193 is at EX-03-113 in `examples-03-cost.test.ts`. A stored statement (197), *used* in percent (198),
// the windows of 205 and who reads a count or a file (204) are for the app alone.

beforeEach(() => begin());

const stock = (quantity: number, value: number) => ({ quantity: String(quantity), value: String(value) });
const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const customer = (code: string, more: { taxRate?: string }) => done(model.saveCustomer({ code, ...more }));
const counts = (code = 'NORTH') => model.money.exposure(code);

describe('bills and the limit', () => {
  it('EX-03-187 a quantity without a unit', () => {
    batch('L1');
    holds([['GLUE', 100, 'L1']], { date: T(-20) });
    sold('A', [['GLUE', 5, { unit: 'pail', price: 25 }]]);
    done(deliver([['A', 1, 5, { unit: 'pail', batch: 'L1' }]], { id: 'D' }));
    const shown = (id: string) => model.money.showBill(id).lines.map(({ quantity, unit, base, amount }) => [quantity, unit, base, amount]);
    done(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: ordered('A'), quantity: 5 }] }));
    expect(shown('B')).toEqual([['5', 'pail', '12.5', '125']]);
    done(sendBack('D', [[1, 2, { unit: 'pail' }]]));
    done(credit('B', { quantity: 2 }, { id: 'C' }));
    expect(shown('C')).toEqual([['2', 'pail', '5', '50']]);
  });

  it.each(['a', 'b', 'b, closed', 'b, credited'])('EX-03-194 a replacement and the limit: %s', (which) => {
    done(model.money.setCredit('NORTH', { limit: 1500 }));
    holds([['DESK', 10]], { date: T(-20) });
    sold('A', [['DESK', 10, { price: 100 }]]);
    done(deliver([['A', 1, 10]], { id: 'D' }));
    const [bill] = pressBill('A');
    done(model.money.postBill(bill));
    done(sendBack('D', [[1, 4, which === 'a' ? REPLACED : undefined]]));
    if (which === 'b, closed') done(model.closeOrder('A'));
    if (which === 'b, credited') done(credit(bill, { quantity: 4 }));
    const another = (price: number) => {
      sell(`for ${price}`, [['DESK', 1, { price }]]);
      return model.confirm(`for ${price}`);
    };
    if (which === 'b, credited') return void expect([counts(), another(900)]).toEqual(['600', OK]);
    expect([counts(), another(500.01), another(500)]).toEqual(['1000', refusedBy(85), OK]);
  });

  it('EX-03-195 a cent between the order and the bill', () => {
    customer('SOUTH', { taxRate: taxRate(7.25) });
    done(model.addSalesPrice({ item: 'SCREW', unit: 'piece', price: 1, currency: 'USD', from: T(-30) }));
    holds([['SCREW', 10], ['DESK', 10]], { date: T(-20) });
    for (const id of ['M1', 'M2']) done(move('issue', [['SCREW', 1]], { id, partner: 'SOUTH' }));
    expect(counts('SOUTH')).toBe('2.14');
    const [both] = pressBill('M1', 'M2');
    done(model.money.postBill(both));
    expect([figuresOf(both).total, counts('SOUTH')]).toEqual(['2.15', '2.15']);
  });
  it('EX-03-195, the other two cases', () => {
    customer('SOUTH', { taxRate: taxRate(7.25) });
    customer('NORTH', { taxRate: 'T7.25' });
    holds([['SCREW', 10], ['DESK', 10]], { date: T(-20) });
    sold('A', [['DESK', 2, { price: 5 }]], { partner: 'SOUTH' });
    done(deliver([['A', 1, 2]], { id: 'D' }));
    const [bill] = pressBill('A');
    done(model.money.postBill(bill));
    expect([owed('SOUTH'), counts('SOUTH')]).toEqual(['10.73', '10.73']);
    done(sendBack('D', [[1, 1, REPLACED]]));
    expect(counts('SOUTH')).toBe('10.72');

    sold('S', [['SCREW', 2, { price: 1 }]]);
    done(deliver([['S', 1, 1]]));
    expect(counts()).toBe('2.14');
  });

  it('EX-03-196 credit approved before there was tax', () => {
    const confirmed = (between: () => void) => {
      const old = startMoney({ billing: false });
      return using(old, () => {
        sell('A', [['DESK', 10, { price: 100 }]]);
        old.money.install();
        customer('NORTH', { taxRate: taxRate(20) });
        for (const code of ['NORTH', 'SOUTH']) done(old.money.setCredit(code, { limit: 500 }));
        done(old.money.approveCredit('A'));
        between();
        return [old.confirm('A'), old.order('A').status === 'confirmed' && old.money.orderTotals('A').total];
      });
    };
    expect(confirmed(() => {})).toEqual([OK, '1200']);
    expect(confirmed(() => done(setLine('A', 1, { price: 110 })))).toEqual([refusedBy(85), false]);
    expect(confirmed(() => {
      const { lines } = model.order('A');
      done(model.saveOrder({ id: 'A', kind: 'sales', partner: 'SOUTH', lines: lines.map(({ line, item, quantity, unit, warehouse, price }) => ({ line, item, quantity, unit, warehouse: warehouse!, price })) }));
    })).toEqual([refusedBy(85), false]);
  });

  it('EX-03-198 almost at the limit, as far as it is not the screen', () => {
    owes('A', 999.99);
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(-1), buys: '0.8' }));
    owes('E', 400, { partner: 'SOUTH', currency: 'EUR' });
    expect(model.money.ageing('sales', T())).toMatchObject([{ partner: 'SOUTH', currency: 'EUR', total: '400' }, { partner: 'NORTH', currency: 'USD', total: '999.99' }]);
    expect(counts()).toBe('999.99');
    owes('B', 0.01);
    expect(counts()).toBe('1000');
  });

  it('EX-03-199 ageing by the due date of today', () => {
    owes('A', 300, { date: T(-40), due: T(-20) });
    owes('B', 200, { date: T(-20), due: T(10) });
    for (const answer of [model.close(T(-10)), model.closeAccounts(T(-10))]) done(answer);
    const aged = (day: number) => model.money.ageing('sales', T(day)).map(({ notDue, to30 }) => [notDue, to30]);
    expect(aged(-5)).toEqual([['200', '300']]);
    done(model.money.changeDue('A', T(5)));
    expect([-5, 0, 15].map(aged)).toEqual([[['500', '0']], [['500', '0']], [['0', '500']]]);
  });
});

describe('what goods cost', () => {
  it('EX-03-188 a set cost while there is a price', () => {
    onDay(-10, () => {
      bought('P', [['DESK', 10, { price: null }]]);
      done(receive([['P', 1, 10]], { id: 'R', date: T(-10) }));
    });
    onDay(-5, () => {
      reopen('P');
      done(setLine('P', 1, { price: 100 }));
      confirm('P');
    });
    expect(setCost('C1', 'R', 90, { date: T(-3) })).toMatchObject({ ok: false, rule: 75, says: expect.stringContaining('has a price') });
    done(setCost('C2', 'R', 90, { date: T(-7) }));
    expect([-10, -8, -7, -6, -5, 0].map((day) => worth('R', T(day)))).toEqual([['0'], ['0'], ['900'], ['900'], ['1000'], ['1000']]);
  });

  it('EX-03-189 what is typed on a cost entry', () => {
    received('R', [['DESK', 10, 100]]);
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }]);
    billed('F', [{ category: 'Freight', amount: 100 }]);
    credited('C', [{ bill: 'F', amount: 20 }]);
    const added = (amount?: number, cost?: number) => model.costs.post({
      id: 'E', kind: 'added cost', bill: { bill: 'F', line: 1 }, amount, spread: 'by value', lines: [{ document: 'R', line: 1, cost }],
    });
    expect([added(undefined, 5), added(100), added(50)]).toEqual([refusedBy(76), refusedBy(76), refusedBy(76)]);
    done(added());
    expect(worth('R')).toEqual(['1080']);
  });

  it('EX-03-191 a return taken back after the average has moved', () => {
    received('R1', [['DESK', 10, 10]], { date: T(-10) });
    sold('A', [['DESK', 4, { price: 30 }]]);
    done(deliver([['A', 1, 4]], { id: 'D', date: T(-8) }));
    received('R2', [['DESK', 6, 20]], { date: T(-6) });
    done(sendBack('D', [[1, 2]], { id: 'S', date: T(-6) }));
    expect([worth('D'), worth('S'), left('DESK', T(-6))]).toEqual([['-40'], ['20'], stock(14, 200)]);
    done(model.reverseDocument('S', 'S back', { date: T(-3) }));
    expect(valueRows('S')).toEqual([[T(-6), 'average', '20'], [T(-3), 'average', '10']]);
    expect([worth('S back'), left()]).toEqual([['-30'], stock(12, 180)]);
  });

  it('EX-03-203 a price reduction on goods without a cost', () => {
    received('R', [['DESK', 10]], { date: T(-3) });
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]]));
    billed('B', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales' });
    credited('C', [{ bill: 'B', amount: 20 }], { side: 'sales' });
    const earned = () => model.costs.margins()!.map(({ cost, margin }) => [cost, margin]);
    expect(earned()).toEqual([[null, null], [null, null]]);
    done(setCost('S', 'R', 90));
    expect(earned()).toEqual([['360', '360'], ['0', '-20']]);
  });

  it('EX-03-204 the role table, third part, as far as the model has it', () => {
    done(model.startCount({ id: 'N', warehouse: 'MAIN' }));
    done(model.enter('N', 'DESK', null, 2));
    done(model.postCount('N'));
    expect(missing()).toEqual(['DESK']);
    expect([model.costs.average('DESK', ['purchasing']), model.costs.margins(['manager'])]).toEqual([null, null]);
    expect(model.costs.average('DESK', ['manager'])).not.toBeNull();
    const costFor = (by: 'accounts' | 'accounts manager') => model.costs.post({ id: 'C', kind: 'set cost', lines: [{ document: 'N', line: 1, cost: 10 }] }, [by]);
    expect([costFor('accounts'), costFor('accounts manager')]).toEqual([refusedBy('role'), OK]);
    expect(model.costs.export(['accounts'])).toEqual([]);
    expect(model.costs.takeBackExport(['accounts'])).toEqual(refusedBy('role'));
  });

  it('EX-03-205 two hundred lines of one supplier, as far as it is not the window', () => {
    received('R', Array.from({ length: 200 }, () => ['DESK', 1, 10] as [string, number, number]), { date: T(-9) });
    received('Q', Array.from({ length: 50 }, () => ['DESK', 1, 20] as [string, number, number]), { date: T(-2), partner: 'PAINTCO' });
    expect(model.costs.figures(null, T(-1)).receivedNotBilled).toBe('3000');
  });
});

describe('closing and export', () => {
  const close = (day: string) => {
    done(model.close(day));
    model.costs.run();
    done(model.closeAccounts(day));
  };
  const journals = (through: string) => {
    const made = model.costs.export(undefined, through);
    if (!Array.isArray(made)) throw new Error('refused');
    return made.map((journal) => [journal.through, journal.lines]);
  };

  it('EX-03-190 freight taken back in the next month', () => {
    moveTo('2027-01-05');
    received('R', [['DESK', 10, 100]], { date: '2027-01-05' });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: '2027-01-05' });
    moveTo('2027-01-07');
    billed('F', [{ category: 'Freight', amount: 50 }], { date: '2027-01-06' });
    done(addCost('E', ['R'], { bill: { bill: 'F', line: 1 } }));
    moveTo('2027-02-03');
    close('2027-01-31');
    done(model.costs.reverse('E'));
    moveTo('2027-03-01');
    close('2027-02-28');
    expect(model.costs.closings().map(({ changes, end }) => [changes['added cost'], end])).toEqual([['50', '1050'], ['-50', '1000']]);
    expect(journals('2027-02-28')).toEqual([
      ['2027-01-31', { stock: '1050', Freight: '-50', 'cost of goods': '-1000' }],
      ['2027-02-28', { stock: '-50', Freight: '50' }],
    ]);
  });

  it('EX-03-192 freight that is billed before the goods are here', () => {
    moveTo('2027-02-03');
    billed('F', [{ category: 'Freight', amount: 50 }], { date: '2027-01-30' });
    received('R', [['DESK', 10, 100]], { date: '2027-02-03' });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: '2027-02-03' });
    done(addCost('E', ['R'], { bill: { bill: 'F', line: 1 }, date: '2027-01-30' }));
    expect(valueRows('R').filter(([, kind]) => kind === 'added')).toEqual([['2027-02-03', 'added', '50']]);
    expect(['2027-01-31', '2027-02-03'].map((day) => left('DESK', day).value)).toEqual(['0', '1050']);
    moveTo('2027-03-01');
    for (const day of ['2027-01-31', '2027-02-28']) close(day);
    expect(journals('2027-02-28')).toEqual([['2027-01-31', {}], ['2027-02-28', { stock: '1050', Freight: '-50', 'cost of goods': '-1000' }]]);
  });

  it('EX-03-200 what is posted today does not hold up last month', () => {
    const closing = (withOil: boolean) => {
      begin();
      bought('P', [['DESK', 10, { price: 100 }]]);
      done(receive([['P', 1, 10]], { id: 'R', date: T(-8) }));
      model.costs.run();
      if (withOil) received('O', [['OIL', 5, 1]], { date: T(-7) });
      done(model.close(T(-5)));
      issued('I', [['DESK', 2]], { reason: 'sale', partner: 'NORTH' });
      return model.closeAccounts(T(-5));
    };
    expect(closing(false)).toEqual(OK);
    expect(closing(true)).toMatchObject({ ok: false, rule: 88, says: expect.stringMatching(/OIL$/) });
    model.costs.run();
    done(model.closeAccounts(T(-5)));
  });

  it('EX-03-201 two months are closed, and one is exported', () => {
    moveTo('2027-04-05');
    received('R', [['DESK', 10, 100]], { date: '2027-01-05' });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: '2027-01-05' });
    sold('A', [['DESK', 7, { price: 180 }]], { date: '2027-01-05' });
    done(deliver([['A', 1, 4]], { date: '2027-01-20' }));
    done(deliver([['A', 1, 3]], { date: '2027-02-10' }));
    for (const day of ['2027-01-31', '2027-02-28', '2027-03-31']) close(day);
    const documents = (id: string, through: string) => {
      done(model.money.makeExport(id, through));
      const { bills, payments, matches, journals: made } = model.money.exported(id);
      const { isEmpty, closings } = model.money.exports().at(-1)!;
      return [bills.map((bill) => [bill.id, bill.total]), payments, matches, made.map((journal) => [journal.through, journal.lines]), isEmpty, closings];
    };
    expect(documents('E1', '2027-01-31')).toEqual([[['B', '1000']], [], [], [['2027-01-31', { stock: '600', 'delivered, not billed': '400', 'cost of goods': '-1000' }]], false, ['2027-01-31']]);
    expect(documents('E2', '2027-02-28')).toEqual([[], [], [], [['2027-02-28', { stock: '-300', 'delivered, not billed': '300' }]], false, ['2027-02-28']]);
    expect(documents('E3', '2027-03-31')).toEqual([[], [], [], [['2027-03-31', {}]], true, ['2027-03-31']]);
    expect([model.money.makeExport('E4', '2027-04-06'), model.costs.export(undefined, '2027-04-06')]).toEqual([refusedBy(90), refusedBy(90)]);
    expect(journals('2027-04-05')).toEqual([]);
  });

  it('EX-03-202 a credit and a reversal in the spreadsheets', () => {
    moveTo('2027-02-04');
    owes('A', 100, { date: '2027-01-10' });
    owes('B', 90, { date: '2027-01-10' });
    done(model.money.makeExport('E1', '2027-01-31'));
    billReversed('A', '2027-02-03');
    done(credit('B', { amount: 30 }, { id: 'C' }));
    moveTo('2027-02-28');
    done(model.money.makeExport('E2', '2027-02-28'));
    const { bills, lines } = model.money.exported('E2');
    expect(bills.map(({ id, kind, total, reverses }) => [id, kind, total, reverses])).toEqual([['A reversed', 'bill', '-100', 'A'], ['C', 'credit', '30', null]]);
    expect(lines.map(({ bill, amount }) => [bill, amount])).toEqual([['A reversed', '-100'], ['C', '30']]);
  });
});
