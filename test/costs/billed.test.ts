import { describe, expect, it } from 'vitest';
import { counted, fromCoins, fromCounted, inCoins } from '../../src/logic/amounts';
import { daysOfBill, layBills, leftOf, type BilledGoods } from '../../src/logic/costs/billed';
import { keeps, missing, worthForOrder, worthOfPlain, type CameIn, type OrderCost } from '../../src/logic/costs/receipt-costs';

/** What suppliers bill, laid on what came in (rules 73 to 75 of docs/stages/03/design.md). `T(-3)` is three days before the day of the story. */
const T = (days: number) => new Date(Date.UTC(2026, 5, 30 + days)).toISOString().slice(0, 10);
const usd = (amount: number) => inCoins(amount, 'USD');
const receipt = (ledger: string, day: number, quantity: number, returns: [day: number, quantity: number][] = []): CameIn => ({
  ledger, line: ledger, item: 'DESK', day: T(day), quantity: counted(quantity), reversed: null, returns: returns.map(([on, some]) => ({ day: T(on), quantity: counted(some), reversed: null })), set: [], added: [],
});
/** The amount in the bill's currency, and what it is in the company's: the amount and the tax that is a cost. A credit has the quantity and the amount that it takes off. */
const bill = (day: number, quantity: number, amount: number, { parts = [amount], credits = [] as [day: number, quantity: number, amount: number][], reversed = null as number | null } = {}): BilledGoods => ({
  day: T(day), reversed: reversed === null ? null : T(reversed), quantity: counted(quantity), amount: usd(amount), parts: parts.map(usd),
  credits: credits.map(([on, some, less]) => ({ day: T(on), reversed: null, quantity: counted(some), amount: usd(less) })),
});
const price = (amount: number, ordered: number, others: Partial<OrderCost> = {}): OrderCost[] => [{ from: T(-20), amount, currency: 'USD', ordered, rate: 1, ...others }];

type Row = [ledger: string, day: number, amount: number, state: 'expected' | 'final'];
/** The rows that the value ledger gets, in the order of their days. */
const rowsOf = (goods: CameIn[], bills: BilledGoods[], worthOn: (day: string) => ReturnType<typeof worthForOrder>): Row[] => {
  const days = [...goods.flatMap((some) => [some.day, ...some.returns.map(({ day }) => day)]), ...bills.flatMap(daysOfBill)].filter((day) => day >= goods[0].day);
  return missing(goods.map(({ ledger }) => ledger), days, '', [], worthOn)
    .map(({ ledger, day, amount, expected }) => [ledger, Math.round((Date.parse(day) - Date.parse(T(0))) / 86_400_000), fromCoins(amount, 'USD'), expected ? 'expected' : 'final']);
};
const forOrder = (goods: CameIn[], costs: OrderCost[], bills: BilledGoods[]) => rowsOf(goods, bills, (day) => worthForOrder(goods, costs, bills, 'USD', day));
/** *Billed, not here* on a day: the quantity and the amount. */
const away = (goods: CameIn[], bills: BilledGoods[], day: number) => {
  const { quantity, amount } = layBills(bills, goods.map((some) => keeps(some, T(day))), T(day)).away;
  return [fromCounted(quantity), fromCoins(amount, 'USD')];
};

describe('Goods that a supplier billed', () => {
  it('EX-03-55: what is sent back after the bill waits for its replacement', () => {
    const [goods, bills] = [[receipt('A', -9, 10, [[-4, 3]]), receipt('B', -2, 3)], [bill(-7, 10, 120)]];
    expect(forOrder(goods, price(100, 10), bills)).toEqual([['A', -9, 100, 'expected'], ['A', -7, -100, 'expected'], ['A', -7, 120, 'final'], ['A', -4, -36, 'final'], ['B', -2, 36, 'final']]);
    expect([-8, -7, -4, -3, -2].map((day) => away(goods, bills, day))).toEqual([[0, 0], [0, 0], [3, 36], [3, 36], [0, 0]]);
  });

  it('EX-03-56: when the bill comes first, nothing is ever expected', () => {
    const [goods, bills] = [[receipt('R', -2, 10)], [bill(-5, 10, 500)]];
    expect(forOrder(goods, price(500, 10), bills)).toEqual([['R', -2, 500, 'final']]);
    expect([-6, -5, -3, -2].map((day) => away(goods, bills, day))).toEqual([[0, 0], [10, 500], [10, 500], [0, 0]]);
  });

  it('without an order too: billed on T-5 for 66.00 and received on T-3, it is not here until then', () => {
    const [goods, bills] = [[receipt('R', -3, 6)], [bill(-5, 6, 66)]];
    expect([-6, -5, -4, -3, 0].map((day) => away(goods, bills, day))).toEqual([[0, 0], [6, 66], [6, 66], [0, 0], [0, 0]]);
    expect(rowsOf(goods, bills, (day) => [worthOfPlain(goods[0], { quantity: 6, unit_cost: 10, to_be_billed: true }, bills, 'USD', day)])).toEqual([['R', -3, 66, 'final']]);
  });

  it('without an order, what is not billed keeps its part of what was typed', () => {
    // 6 at 10.001 are 60.01. Four of them are billed at 44.00, and two are still expected: 60.01 × 2 ÷ 6 = 20.003.
    const [goods, bills] = [[receipt('R', -6, 6)], [bill(-3, 4, 44)]];
    expect(rowsOf(goods, bills, (day) => [worthOfPlain(goods[0], { quantity: 6, unit_cost: 10.001, to_be_billed: true }, bills, 'USD', day)]))
      .toEqual([['R', -6, 60.01, 'expected'], ['R', -3, -40.01, 'expected'], ['R', -3, 44, 'final']]);
  });

  it('EX-03-65, EX-03-66: it costs what the bill says at the rate of the bill, with the tax that is a cost', () => {
    expect(forOrder([receipt('R', -5, 10)], price(800, 10, { currency: 'EUR', rate: 0.8 }), [bill(-1, 10, 800, { parts: [1020.41, 0] })])).toEqual([['R', -5, 1000, 'expected'], ['R', -1, -1000, 'expected'], ['R', -1, 1020.41, 'final']]);
    expect(forOrder([receipt('R', -5, 10)], price(1072.5, 10), [bill(-1, 10, 1000, { parts: [1000, 72.5] })]).at(-1)).toEqual(['R', -1, 1072.5, 'final']);
  });

  it('EX-03-115: what a credit leaves on goods that are gone belongs to no goods', () => {
    const [goods, bills] = [[receipt('R', -10, 10, [[-6, 10]])], [bill(-9, 10, 1000, { credits: [[-5, 10, 900], [-3, 0, 100]] })]];
    expect(forOrder(goods, price(1000, 10), bills)).toEqual([['R', -10, 1000, 'expected'], ['R', -9, -1000, 'expected'], ['R', -9, 1000, 'final'], ['R', -6, -1000, 'final']]);
    expect([-6, -5, -3].map((day) => away(goods, bills, day))).toEqual([[10, 1000], [0, 0], [0, 0]]);
    expect([-6, -5, -3].map((day) => fromCoins(leftOf(bills[0], T(day)).cost, 'USD'))).toEqual([1000, 100, 0]);

    const [some, credited] = [[receipt('R', -10, 10, [[-6, 6]])], [bill(-9, 10, 1000, { credits: [[-5, 6, 500]] })]];
    expect(forOrder(some, price(1000, 10), credited).slice(-2)).toEqual([['R', -6, -600, 'final'], ['R', -5, 100, 'final']]);
    expect([away(some, credited, -6), away(some, credited, -5)]).toEqual([[6, 600], [0, 0]]);
  });

  it('EX-03-120, EX-03-124: a credit takes its part of the amount and of the tax, at the rate of the bill', () => {
    const bills = [bill(-8, 10, 130, { parts: [165.82, 12.03], credits: [[-6, 0, 100], [-4, 0, 30]] })];
    expect([-8, -6, -4].map((day) => fromCoins(leftOf(bills[0], T(day)).cost, 'USD'))).toEqual([177.85, 41.05, 0]);
    expect(forOrder([receipt('R', -9, 10)], price(139.43, 10, { currency: 'EUR', rate: 0.784 }), bills))
      .toEqual([['R', -9, 177.84, 'expected'], ['R', -8, -177.84, 'expected'], ['R', -8, 177.85, 'final'], ['R', -6, -136.8, 'final'], ['R', -4, -41.05, 'final']]);
    expect(fromCoins(leftOf(bill(-8, 1, 100, { credits: [[-7, 0, 20]] }), T(0)).cost, 'USD')).toBe(80);
  });

  it('two bills are laid on the receipts in the order in which all were posted, and a bill counts until it is reversed', () => {
    // 6 at 10.00 are laid on the 4 of A and 2 of B; then 4 at 20.00 on the other 2 of B, and 2 wait.
    const [goods, bills] = [[receipt('A', -9, 4), receipt('B', -9, 4)], [bill(-7, 6, 60, { reversed: -3 }), bill(-5, 4, 80)]];
    expect(forOrder(goods, price(120, 10), bills)).toEqual([
      ['A', -9, 48, 'expected'], ['B', -9, 48, 'expected'],
      ['A', -7, -48, 'expected'], ['A', -7, 40, 'final'], ['B', -7, -24, 'expected'], ['B', -7, 20, 'final'],
      ['B', -5, -24, 'expected'], ['B', -5, 40, 'final'],
      // Now the second one is laid on A.
      ['A', -3, 40, 'final'], ['B', -3, 48, 'expected'], ['B', -3, -60, 'final'],
    ]);
    expect([-7, -5, -3].map((day) => away(goods, bills, day))).toEqual([[0, 0], [2, 40], [0, 0]]);
  });
});
