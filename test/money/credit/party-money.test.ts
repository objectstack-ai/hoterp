import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, PERMISSION_SETS, type Role } from '../../fixtures/stock-company';
import { openCredit, type CreditOffice } from './acts';

/** *What Is Open* on the page of a customer and of a supplier: docs/stages/03/design.md, *Screens*. */
describe('What Is Open', () => {
  let office: CreditOffice;
  let desk: CreditOffice['desk'];
  beforeAll(async () => {
    office = await openCredit();
    ({ desk } = office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.start());
  afterEach(() => desk.addsUp());

  const press = (party: string, side: 'sales' | 'purchase' = 'sales', by: Role = 'accounts') => {
    const who = side === 'sales' ? 'customer' : 'supplier';
    return office.press(`erp_${who}`, `erp_${who}_open`, office.idOf(party), by);
  };
  const shown = async (party: string, side: 'sales' | 'purchase' = 'sales') => {
    const answer = await press(party, side);
    expect(answer, answer.message).toMatchObject({ ok: true });
    return answer.data as { currencies: Record<string, string>[]; payments: Record<string, string | null>[] };
  };
  const nothing = { open: '0.00', overdue: '0.00', deposits: '0.00', not_used: '0.00', together: '0.00' };

  it('EX-03-29: a deposit that is not used yet, and what is open after the bill used it', async () => {
    const vat = await office.rate(20);
    const order = await office.ordered({ deposit_percent: 30, lines: [{ item: 'DESK', quantity: 10, price: 180, tax: vat }] });
    await desk.paid({ amount: 648, lines: [{ order: order.id, amount: 648 }] });
    expect((await shown('NORTH')).currencies).toEqual([{ ...nothing, currency: 'USD', deposits: '-648.00', together: '-648.00' }]);
    await office.delivered(order.lines[0], 4);
    await office.billed(order);
    expect((await shown('NORTH')).currencies).toEqual([{ ...nothing, currency: 'USD', open: '216.00', together: '216.00' }]);
  });

  it('EX-03-36: what is overdue is part of what is open, and money that is not used stands beside it', async () => {
    const first = await desk.owes({ amount: 100, date: day(-60), due: day(-45) });
    await desk.owes({ amount: 200, date: day(-60), due: day(-5) });
    await desk.owes({ amount: 300, date: day(-60), due: day(10) });
    await desk.paid({ amount: 100, date: day(-3), lines: [{ for: first, amount: 100 }] });
    await desk.paid({ amount: 50, date: day(-2) });
    expect((await shown('NORTH')).currencies).toEqual([{ currency: 'USD', open: '500.00', overdue: '200.00', deposits: '0.00', not_used: '-50.00', together: '450.00' }]);
  });

  it('a bill is overdue from the day after its due date', async () => {
    await desk.owes({ amount: 10, date: day(-9), due: day() });
    await desk.owes({ amount: 7, date: day(-9), due: day(-1) });
    expect((await shown('NORTH')).currencies).toMatchObject([{ open: '17.00', overdue: '7.00' }]);
  });

  it('each currency for itself, adding up to what Ageing says, and nothing of anybody else', async () => {
    await office.exchange('EUR', 0.8, day(-200));
    await office.exchange('JPY', 150, day(-200));
    await desk.owes({ amount: 1000, due: day(5) });
    await desk.owes({ amount: -30 });
    await desk.owes({ amount: 40, currency: 'EUR', date: day(-20), due: day(-10) });
    await desk.owes({ amount: 4500, currency: 'JPY', due: day(5) });
    await desk.owes({ with: 'SOUTH', amount: 9999 });
    const { currencies } = await shown('NORTH');
    expect(currencies).toEqual([
      { ...nothing, currency: 'EUR', open: '40.00', overdue: '40.00', together: '40.00' },
      { currency: 'JPY', open: '4500', overdue: '0', deposits: '0', not_used: '0', together: '4500' },
      { ...nothing, currency: 'USD', open: '1000.00', not_used: '-30.00', together: '970.00' },
    ]);
    const ageing = await office.ageing();
    for (const { currency, together } of currencies) expect(ageing[`NORTH ${currency}`].total, currency).toBe(Number(together));
  });

  it('a customer who owes nothing has a row of zeros in their own currency', async () => {
    expect(await shown('NORTH')).toEqual({ currencies: [{ ...nothing, currency: 'USD' }], payments: [] });
  });

  it('the last five payments in force, the newest first, and money paid back below zero', async () => {
    const made: string[] = [];
    for (const i of [1, 2, 3, 4, 5, 6]) made.push((await desk.paid({ amount: i, date: day(-10 + i), reference: `R${i}` })).number);
    await desk.draftPayment({ amount: 70 });
    const back = await desk.paid({ amount: 6, kind: 'paid_back', date: day(-1) });
    const returned = await desk.paid({ amount: 80 });
    expect(await desk.reversePayment(returned.id)).toMatchObject({ ok: true });
    expect((await shown('NORTH')).payments).toEqual([
      { payment: back.number, date: day(-1), amount: '-6.00', currency: 'USD', reference: null },
      ...[6, 5, 4, 3].map((i) => ({ payment: made[i - 1], date: day(-10 + i), amount: `${i}.00`, currency: 'USD', reference: `R${i}` })),
    ]);
  });

  it('of a supplier: what was paid before a bill', async () => {
    const { number } = await office.payables.paid({ amount: 75, date: day(-2) });
    expect(await shown('MILL', 'purchase')).toEqual({
      currencies: [{ ...nothing, currency: 'USD', not_used: '-75.00', together: '-75.00' }],
      payments: [{ payment: number, date: day(-2), amount: '75.00', currency: 'USD', reference: null }],
    });
    expect((await office.ageing('purchase'))['MILL USD'].total).toBe(-75);
  });

  it('EX-03-77: Sales sees what a customer owes, and not what the company owes a supplier', async () => {
    await desk.owes({ amount: 7431.17 });
    const may = { sales: ['sales', 'accounts', 'accountsManager'], purchase: ['accounts', 'accountsManager'] };
    for (const [side, party] of [['sales', 'NORTH'], ['purchase', 'MILL']] as const)
      for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
        const answer = await press(party, side, role);
        expect([side, role, answer.ok]).toEqual([side, role, may[side].includes(role)]);
        if (!answer.ok) expect(JSON.stringify(answer), role).not.toMatch(/7,?431/);
      }
  });
});
