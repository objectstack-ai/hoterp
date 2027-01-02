import { describe, expect, it } from 'vitest';
import { counted, fromCounted, sum } from '../../src/logic/amounts';
import { JOINING } from '../../src/logic/costs/ring-days';
import { valueTogether, type Conversion, type Moved, type Written } from '../../src/logic/costs/average-days';

const day = (offset: number) => new Date(Date.UTC(2026, 5, 30 + offset)).toISOString().slice(0, 10);
const coins = (amount: number) => BigInt(Math.round(amount * 100));
export const world = () => {
  const items = new Map<string, Moved[]>(); const price: (Written & { item: string })[] = []; const convs: (Conversion & { names: [string, number][][] })[] = [];
  let next = 0;
  const put = (item: string, at: number, quantity: number, more: Partial<Moved> = {}) => {
    const id = `r${String(++next).padStart(5, '0')}`;
    if (!items.has(item)) items.set(item, []);
    items.get(item)!.push({ id, day: day(at), quantity: counted(quantity), reverses: null, returns: null, listed: 'always', ...more });
    return id;
  };
  const said: (Written & { item: string })[] = [];
  const w = {
    receive: (item: string, at: number, quantity: number, each: number | null) => { const row = put(item, at, quantity); if (each !== null) price.push({ item, row, day: day(at), kind: 'price', quantity: counted(quantity), amount: coins(each * quantity) }); return row; },
    bill: (item: string, row: string, at: number, amount: number, quantity = 0) => { price.push({ item, row, day: day(at), kind: 'price', quantity: counted(quantity), amount: coins(amount) }); },
    issue: (item: string, at: number, quantity: number) => put(item, at, -quantity),
    /** What goes back to a supplier of what this row brought in. */
    sendBack(item: string, row: string, at: number, quantity: number) {
      // Posting takes the cost of its own off what goes back.
      const came = price.find((some) => some.row === row);
      if (came) price.push({ ...came, day: day(at), quantity: -counted(quantity), amount: -((came.amount * counted(quantity)) / came.quantity) });
      return put(item, at, -quantity, { returns: row });
    },
    convert(at: number, out: [string, number][], into: [string, number, number?][]) {
      const o = out.map(([item, q]) => put(item, at, -q)); const i = into.map(([item, q, s]) => ({ row: put(item, at, q), weight: counted(s ?? q) }));
      convs.push({ day: day(at), lines: [...o, ...i.map(({ row }) => row)], out: o, in: i, names: [out, into.map(([item, q]) => [item, q])] });
      return convs.length - 1;
    },
    reverse(n: number, at: number) { const c = convs[n]; c.out.forEach((row, i) => put(c.names[0][i][0], at, c.names[0][i][1], { reverses: row })); c.in.forEach(({ row }, i) => put(c.names[1][i][0], at, -c.names[1][i][1], { reverses: row })); },
    run(from = day(-30)) {
      const valued = valueTogether({ items: new Map([...items].map(([item, rows]) => [item, { rows: [...rows].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.id < b.id ? -1 : 1)), written: [...price, ...said].filter((s) => s.item === item), opening: { quantity: 0n, amount: 0n }, last_known: null }])), conversions: convs, first: day(-30), from, open: '' }, JOINING);
      for (const [item, { added }] of valued) for (const { kind, ...row } of added) said.push({ ...row, item, kind: kind ?? 'average' });
      return Object.fromEntries([...valued].map(([item, { closing }]) => [item, [fromCounted(closing.quantity), Number(closing.amount) / 100]]));
    },
    worth: (row: string, at = 0) => Number(sum([...price, ...said].filter((s) => s.row === row && s.day <= day(at)).map(({ amount }) => amount))) / 100,
    conv: (n: number, at = 0) => [-sum2(convs[n].out.map((row) => w.worth(row, at))), sum2(convs[n].in.map(({ row }) => w.worth(row, at)))],
    said, convs, items,
  };
  return w;
};
const sum2 = (some: number[]) => Math.round(some.reduce((a, b) => a + b, 0) * 100) / 100;

describe('conversions on plain data', () => {
  it('EX-07-101, 103, 106, 107, 109', () => {
    let w = world(); w.receive('G', 0, 25, 4); w.receive('E', 0, 60, 0.2); w.convert(0, [['G', 25], ['E', 48]], [['B', 48]]);
    expect(w.run()).toEqual({ G: [0, 0], E: [12, 2.4], B: [48, 109.6] });
    w = world(); w.receive('B', 0, 10, 30); w.convert(0, [['B', 10]], [['L', 10, 3], ['S', 20, 1]]); expect(w.run()).toMatchObject({ L: [10, 225], S: [20, 75] });
    w = world(); w.receive('B', 0, 10, 30); w.convert(0, [['B', 10]], [['L', 10, 1], ['S', 20, 0]]); expect(w.run()).toMatchObject({ L: [10, 300], S: [20, 0] });
    w = world(); w.receive('B', 0, 1, 100); w.convert(0, [['B', 1]], [['L', 1], ['S', 1], ['X', 1]]); expect(w.run()).toMatchObject({ L: [1, 33.33], S: [1, 33.34], X: [1, 33.33] });
    w = world(); w.convert(0, [['L', 10]], [['S', 20]]); w.receive('B', 0, 10, 30); w.convert(0, [['B', 10]], [['L', 10]]); expect(w.run()).toMatchObject({ S: [20, 300], L: [0, 0] });
  });
  it('EX-07-108: the bill comes later', () => {
    const w = world(); const r = w.receive('D', -5, 10, 100); w.convert(-3, [['D', 10]], [['N', 10]]); const i = w.issue('N', -2, 4); w.run();
    w.bill('D', r, -1, 100); expect(w.run(day(-1))).toEqual({ D: [0, 0], N: [6, 660] });
    expect([w.conv(0, -2), w.conv(0, -1), w.worth(i, -2), w.worth(i, -1)]).toEqual([[1000, 1000], [1100, 1100], -400, -440]);
  });
  it('EX-07-110 to 113', () => {
    let w = world(); w.receive('D', 0, 10, 100); w.convert(0, [['D', 10]], [['N', 10]]); w.convert(0, [['N', 4]], [['D', 4]]); expect(w.run()).toEqual({ D: [4, 400], N: [6, 600] });
    w = world(); w.receive('D', -1, 10, 100); w.receive('N', -1, 10, 130); w.convert(0, [['D', 10]], [['N', 10]]); w.convert(0, [['N', 5]], [['D', 5]]); expect(w.run()).toEqual({ D: [5, 530], N: [15, 1770] });
    expect([w.conv(0), w.conv(1)]).toEqual([[1060, 1060], [590, 590]]);
    w.issue('D', 0, 2); expect(w.run(day(0))).toEqual({ D: [3, 318], N: [15, 1770] });
    w = world(); w.receive('D', 0, 1, 100); w.convert(0, [['D', 1]], [['N', 1]]); w.convert(0, [['N', 1]], [['D', 1]]); w.convert(0, [['D', 1]], [['S', 3]]); w.convert(0, [['S', 3]], [['N', 3]]);
    expect(w.run()).toEqual({ D: [0, 0], S: [0, 0], N: [3, 100] });
    expect([0, 1, 2, 3].map((n) => w.conv(n)[0])).toEqual([66.67, 33.33, 66.66, 66.66]);
  });
  it('two lines go out: one from outside the ring, and two items of the ring', () => {
    let w = world(); w.receive('A', -1, 10, 100); w.receive('E', -1, 20, 2); w.convert(0, [['A', 10], ['E', 10]], [['B', 10]]); w.convert(0, [['B', 4]], [['A', 4]]);
    // 14 × A = 1,000.00 + 4 × B and 10 × B = 10 × A + 20.00.
    expect(w.run()).toEqual({ A: [4, 403.2], B: [6, 616.8], E: [10, 20] }); expect([w.conv(0), w.conv(1)]).toEqual([[1028, 1028], [411.2, 411.2]]);
    w = world(); w.receive('A', -1, 6, 10); w.receive('B', -1, 4, 20); w.convert(0, [['A', 3], ['B', 2]], [['C', 5]]); w.convert(0, [['C', 2]], [['A', 1, 2], ['B', 1, 3]]);
    // A is worth 7,420 ÷ 731, B 14,120 ÷ 731 and C 10,100 ÷ 731.
    expect(w.run()).toEqual({ A: [4, 40.6], B: [3, 57.95], C: [3, 41.45] }); expect([w.conv(0), w.conv(1)]).toEqual([[69.08, 69.08], [27.63, 27.63]]);
  });
  it('a cent that is left on an item without stock goes to its last line into the ring', () => {
    const w = world(); w.receive('D', 0, 3, 40); w.convert(0, [['D', 4]], [['N', 3]]); w.convert(0, [['D', 1]], [['S', 2]]); w.convert(0, [['N', 1]], [['D', 1]]); w.convert(0, [['S', 1]], [['D', 1]]);
    // A D is worth 120 ÷ (5 − 4/3 − 1/2) = 37.8947: 189.48 come in, and 151.58 and 37.89 would go out.
    expect(w.run()).toEqual({ D: [0, 0], N: [2, 101.05], S: [1, 18.95] });
    expect([0, 1, 2, 3].map((n) => w.conv(n))).toEqual([[151.58, 151.58], [37.9, 37.9], [50.53, 50.53], [18.95, 18.95]]);
  });
  it('EX-07-114: an empty ring', () => {
    let w = world(); w.receive('D', -3, 10, 100); w.convert(-1, [['D', 10]], [['N', 10]]); w.convert(-1, [['N', 10]], [['D', 10]]); w.run(); w.issue('D', -3, 10);
    expect(w.run(day(-3))).toEqual({ D: [0, 0], N: [0, 0] }); expect([w.conv(0), w.conv(1)].map((c) => c.map((x) => x + 0))).toEqual([[0, 0], [0, 0]]);
    w = world(); w.receive('D', -3, 10, 100); w.receive('D', -1, 5, 100); w.convert(-1, [['D', 15]], [['N', 15]]); w.convert(-1, [['N', 15]], [['D', 10]]); w.issue('D', -3, 10);
    expect(w.run()).toEqual({ D: [0, 0], N: [0, 0] }); expect([w.conv(0), w.conv(1)].map((c) => c.map((x) => x + 0))).toEqual([[500, 0], [0, 0]]);
    w = world(); w.receive('D', -3, 10, 100); w.receive('D', -1, 5, 100); w.convert(-1, [['D', 15]], [['N', 15]]); w.convert(-1, [['N', 15]], [['D', 10], ['S', 5]]); w.issue('D', -3, 10);
    expect(w.run()).toEqual({ D: [0, 0], N: [0, 0], S: [5, 500] });
  });
  it('EX-07-122, 130, 131, 133, 229: reversed, billed', () => {
    let w = world(); w.receive('D', -1, 10, 100); w.receive('N', -1, 10, 100); w.reverse(w.convert(0, [['D', 10]], [['N', 100]]), 0); expect(w.run()).toEqual({ D: [10, 1000], N: [10, 1000] });
    w = world(); w.receive('D', -5, 10, 100); const c = w.convert(-5, [['D', 10]], [['N', 10]]); w.receive('N', -2, 10, 120); w.run(); w.reverse(c, 0); expect(w.run(day(0))).toEqual({ D: [10, 1000], N: [10, 1200] });
    w = world(); const r = w.receive('D', -2, 10, 100); w.receive('N', -2, 10, 130); w.convert(-1, [['D', 10]], [['N', 10]]); w.convert(-1, [['N', 5]], [['D', 5]]); w.run(); w.bill('D', r, 0, 30); expect(w.run(day(0))).toEqual({ D: [5, 542], N: [15, 1788] });
    w = world(); const s = w.receive('D', -3, 10, 100); w.convert(-3, [['D', 10]], [['N', 10]]); w.convert(-2, [['N', 10]], [['D', 10]]); w.run(); w.bill('D', s, -1, 100); expect(w.run(day(-1))).toEqual({ D: [10, 1100], N: [0, 0] });
    w = world(); w.receive('D', -5, 10, 100); w.receive('N', -5, 10, 130); const e = w.convert(-5, [['D', 10]], [['N', 10]]); w.run(); w.reverse(e, 0); expect(w.run(day(0))).toEqual({ D: [10, 1000], N: [10, 1300] });
  });
  it('EX-07-230: a ring, and one of its conversions is reversed later', () => {
    const w = world(); w.receive('D', -2, 10, 100); const c = w.convert(-1, [['D', 2]], [['N', 3]]); w.convert(-1, [['D', 5]], [['N', 5]]); w.convert(-1, [['N', 2]], [['D', 2]]); w.run();
    expect(w.conv(c, -1)).toEqual([195.12, 195.12]);
    w.reverse(c, 0); expect(w.run(day(0))).toEqual({ D: [7, 682.93], N: [3, 317.07] });
    expect(w.items.get('N')!.filter(({ reverses }) => reverses).map(({ id }) => w.worth(id))).toEqual([-195.12]);
  });
  it('EX-07-231, 232: goods go back from an item of a ring', () => {
    let w = world(); const first = w.receive('D', -2, 10, 100); w.receive('D', -1, 10, 130); w.convert(0, [['D', 10]], [['N', 10]]); w.convert(0, [['N', 5]], [['D', 5]]); const back = w.sendBack('D', first, 0, 4);
    expect(w.run()).toEqual({ D: [11, 1306.25], N: [5, 593.75] }); expect(w.worth(back)).toBe(-400);
    w = world(); w.receive('D', -4, 10, 0.01); const second = w.receive('D', -4, 10, 0.01); w.receive('D', -3, 80, 0); w.issue('D', -3, 55); w.receive('N', -3, 100, 0.01);
    w.convert(-1, [['D', 1]], [['N', 1]]); for (let i = 0; i < 3; i++) w.convert(-1, [['N', 1]], [['D', 1, 45], ['O', 1, 55]]); const reversal = w.sendBack('D', second, -1, 10);
    expect(w.run()).toEqual({ D: [37, 0.07], N: [98, 0.97], O: [3, 0.03] }); expect(w.worth(reversal)).toBe(-0.02);
  });
  it('EX-07-235: what is left of a ring goes back to the supplier', () => {
    const w = world(); w.receive('D', -3, 10, 100); const order = w.receive('D', -2, 10, 100); w.convert(0, [['D', 20]], [['N', 20]]); w.convert(0, [['N', 20]], [['D', 10]]); const back = w.sendBack('D', order, 0, 10);
    expect(w.run()).toEqual({ D: [0, 0], N: [0, 0] }); expect([w.conv(0), w.conv(1), w.worth(back)]).toEqual([[4000, 4000], [4000, 4000], -2000]);
  });
  it('EX-07-236: two items of a ring go back to their suppliers', () => {
    let w = world(); w.receive('D', -3, 10, 100); w.receive('N', -3, 10, 50); let desks = w.receive('D', -2, 10, 100); const others = w.receive('N', -2, 10, 50); w.issue('D', -1, 10); w.issue('N', -1, 10);
    w.convert(0, [['D', 5]], [['N', 5]]); w.convert(0, [['N', 10]], [['D', 5]]); let back = w.sendBack('D', desks, 0, 10); const sent = w.sendBack('N', others, 0, 5);
    expect(w.run()).toEqual({ D: [0, 0], N: [0, 0] }); expect([w.worth(back), w.worth(sent), w.conv(0), w.conv(1)]).toEqual([-1250, -250, [625, 625], [875, 875]]);
    w = world(); w.receive('D', -3, 10, 100); w.receive('N', -3, 10, 50); desks = w.receive('D', -2, 10, 100); w.receive('N', -2, 10, 50); w.issue('D', -1, 17);
    w.convert(0, [['D', 2]], [['N', 2]]); w.convert(0, [['N', 20]], [['D', 9]]); back = w.sendBack('D', desks, 0, 10);
    expect(w.run()).toEqual({ D: [0, 0], N: [2, 112.5] }); expect([w.worth(back), w.conv(0), w.conv(1)]).toEqual([-1187.5, [237.5, 237.5], [1125, 1125]]);
  });
  it('goods go back from an item of which only what goes round would be left', () => {
    const w = world(); const goods = w.receive('D', -2, 10, 100); w.receive('N', -2, 10, 130); w.convert(0, [['D', 5]], [['N', 5]]); w.convert(0, [['N', 5]], [['D', 5]]); const back = w.sendBack('D', goods, 0, 10);
    // Since they went back they have come in at nothing, because there was no other D (rule 78). They leave at the average: 15 × D = 5 × N and 15 × N = 1,300.00 + 5 × D.
    expect(w.run()).toEqual({ D: [0, 0], N: [10, 975] }); expect(w.worth(back)).toBe(-325);
  });
  it('sent back on the day it came, and more of it later', () => {
    const w = world(); w.receive('D', -2, 10, 100); const goods = w.receive('D', -1, 10, 160); w.convert(-1, [['D', 2]], [['N', 3]]); w.convert(-1, [['N', 2]], [['D', 2]]);
    const at_once = w.sendBack('D', goods, -1, 3); w.run(); const later = w.sendBack('D', goods, 0, 2); w.run(day(0));
    // The 3 stay out of the equations: 19 × D = 2,040.00 + 2 × N and 3 × N = 2 × D. The 2 come in at 1,800.00 ÷ 15.
    expect([w.worth(at_once), w.worth(later)]).toEqual([-346.42, -240]);
  });
  it('EX-07-233: the last known cost is what the books say of a ring, and an empty ring leaves none', () => {
    let w = world(); w.receive('D', 0 - 1, 1, 100); w.convert(-1, [['D', 1]], [['N', 1]]); w.convert(-1, [['N', 1]], [['D', 1]]); w.convert(-1, [['D', 1]], [['S', 3]]); w.convert(-1, [['S', 3]], [['N', 3]]);
    w.receive('D', 0, 30, null); expect(w.run().D).toEqual([30, 1999.95]);
    w = world(); w.receive('D', -4, 10, 100); w.run(); w.receive('D', -2, 5, 40); w.convert(-2, [['D', 15]], [['N', 15]]); w.convert(-2, [['N', 15]], [['D', 10]]); w.issue('D', -4, 10); w.receive('D', 0, 3, null);
    expect(w.run()).toMatchObject({ D: [3, 300], N: [0, 0] });
    // The same where the ring began with stock.
    for (const between of [false, true]) {
      w = world(); w.receive('D', -4, 15, 100); w.convert(-2, [['D', 15]], [['N', 15]]); w.convert(-2, [['N', 15]], [['D', 5]]); w.issue('D', -3, 5); if (between) w.run(); w.receive('D', 0, 3, null);
      expect(w.run(between ? day(0) : undefined)).toMatchObject({ D: [3, 300], N: [0, 0] });
    }
  });
  it('EX-07-237: what came and went on the day of a ring', () => {
    const w = world(); w.receive('D', -1, 1, 100); w.convert(-1, [['D', 1]], [['N', 1]]); w.convert(-1, [['N', 1]], [['D', 1]]); w.convert(-1, [['D', 1]], [['S', 3]]); w.convert(-1, [['S', 3]], [['N', 3]]);
    w.receive('D', 0, 30, null); w.sendBack('D', w.receive('D', 0, 1, 50), 0, 1);
    expect(w.run().D).toEqual([30, 1999.95]);
  });
  it('EX-07-129: no cost, in a ring', () => {
    let w = world(); const r = w.receive('D', 0, 5, null); w.convert(0, [['D', 5]], [['N', 5]]); w.convert(0, [['N', 2]], [['D', 2]]); expect(w.run()).toEqual({ D: [2, 0], N: [3, 0] });
    w.bill('D', r, 0, 400, 5); expect(w.run(day(0))).toEqual({ D: [2, 160], N: [3, 240] });
    w = world(); w.receive('B', 0, 6, 20); w.convert(0, [['B', 6]], [['S', 12]]); w.receive('S', 0, 12, null); w.convert(0, [['S', 24]], [['B', 6]]); expect(w.run()).toEqual({ B: [6, 120], S: [0, 0] });
  });
  it('reversed on its own day, into an item that has only what the ring brings', () => {
    const w = world(); w.receive('A', 0, 10, 100); const c = w.convert(0, [['A', 2]], [['E', 3]]); w.reverse(c, 0); w.convert(0, [['A', 5]], [['E', 5]]); w.convert(0, [['E', 2]], [['A', 2]]);
    expect(w.run()).toEqual({ A: [7, 700], E: [3, 300] });
  });
  it('random days: both sides are equal, nothing without stock has a value, and runs in steps say the same as one', () => {
    const items = ['A', 'B', 'C', 'D', 'E'];
    for (let seed = 1; seed <= 300; seed++) {
      let s = seed * 7919; const rnd = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
      const w = world(), once = world(); const have = new Map(items.map((i) => [i, 0])); const live: number[] = []; const priced: [string, string, string][] = []; const kept = new Map<string, number>();
      let ringy = 0;
      for (let at = -6; at <= 0; at++) {
        for (let n = 0; n < 6; n++) {
          const both = <T,>(f: (x: typeof w) => T) => [f(w), f(once)] as const;
          const item = items[rnd(5)]; const act = rnd(10);
          if (act < 3) { const q = 1 + rnd(9), each = (1 + rnd(1000)) / 7; const [a, b] = both((x) => x.receive(item, at, q, Math.round(each * 100) / 100)); priced.push([item, a, b]); kept.set(a, q); have.set(item, have.get(item)! + q); }
          else if (act < 8 && have.get(item)! > 0) {
            const q = 1 + rnd(have.get(item)!); const to = items.filter((i) => i !== item); const a = to[rnd(4)], b = to[rnd(4)]; const [x1, x2] = [1 + rnd(9), 1 + rnd(5)];
            const into: [string, number, number][] = a === b ? [[a, x1, 1]] : [[a, x1, rnd(4) + 1], [b, x2, rnd(3)]];
            both((x) => x.convert(at, [[item, q]], into)); live.push(w.convs.length - 1);
            have.set(item, have.get(item)! - q); for (const [i, k] of into) have.set(i, have.get(i)! + k); ringy++;
          } else if (act === 8 && priced.length && rnd(3)) {
            const [i, a, b] = priced[rnd(priced.length)]; const q = 1 + rnd(4);
            if (have.get(i)! >= q && kept.get(a)! >= q) { w.sendBack(i, a, at, q); once.sendBack(i, b, at, q); kept.set(a, kept.get(a)! - q); have.set(i, have.get(i)! - q); }
          } else if (act === 8 && have.get(item)! > 0) { both((x) => x.issue(item, at, 1)); have.set(item, have.get(item)! - 1); }
          else if (act === 9 && live.length) {
            const n = live[rnd(live.length)]; const { names } = w.convs[n];
            if (names[1].every(([i, k]) => have.get(i)! >= k)) { both((x) => x.reverse(n, at)); live.splice(live.indexOf(n), 1); for (const [i, k] of names[1]) have.set(i, have.get(i)! - k); for (const [i, k] of names[0]) have.set(i, have.get(i)! + k); }
          }
        }
        if (priced.length && rnd(2)) { const [i, a, b] = priced[rnd(priced.length)]; const x = rnd(300) / 100; w.bill(i, a, at, x); once.bill(i, b, at, x); }
        const end = w.run(day(at));
        for (const [i, [q, v]] of Object.entries(end)) { expect(q).toBe(have.get(i)); if (q === 0) expect(v, `seed ${seed} ${i}`).toBe(0); expect(v >= 0, `seed ${seed} ${i} ${v}`).toBe(true); }
        for (const n of live) { const [o, i] = w.conv(n, at); expect(Math.abs(o - i) <= 0.05, `seed ${seed} day ${at} conversion ${n}: ${o} ${i}`).toBe(true); }
      }
      const end = w.run(day(0)); const other = once.run();
      for (let at = -6; at <= 0; at++) for (const n of w.convs.keys()) if (JSON.stringify(once.conv(n, at)) !== JSON.stringify(w.conv(n, at))) { const c = w.convs[n]; const t = [...w.items].flatMap(([item, rows]) => rows.map((r) => [r.id, item, r.day.slice(5), fromCounted(r.quantity), r.reverses])).filter(([, , d]) => d === c.day.slice(5)); const same = w.convs.map((q, k) => [k, q]).filter(([, q]: any) => q.day === c.day).map(([k, q]: any) => `conv ${k} ${JSON.stringify(q.names)} w ${q.in.map((x: any) => x.weight / 100000n)} ${q.out} once ${[-6,-5,-4,-3,-2,-1,0].map((d) => once.conv(k, d).join('/'))} steps ${[-6,-5,-4,-3,-2,-1,0].map((d) => w.conv(k, d).join('/'))}`).join('\n'); const open = [...w.items].map(([i, rows]) => `${i} before ${rows.filter((r) => r.day < c.day).reduce((a, r) => a + fromCounted(r.quantity), 0)}`).join(' '); throw new Error(same + open + `\nseed ${seed} at ${at} conv ${n} of ${c.day} ${JSON.stringify(c.names)} once ${once.conv(n, at)} steps ${w.conv(n, at)}\n` + t.map((x) => x.join(' ')).join('\n') + '\n' + [...w.items].flatMap(([i, rows]) => rows.filter((r) => r.reverses && [...c.out, ...c.in.map((x) => x.row)].includes(r.reverses)).map((r) => `reversed ${i} ${r.day} ${r.reverses}`)).join('\n')); }
      expect(other, `seed ${seed}`).toEqual(end);
      for (let at = -6; at <= 0; at++) for (const n of w.convs.keys()) expect(once.conv(n, at), `seed ${seed}`).toEqual(w.conv(n, at));
      expect(ringy).toBeGreaterThan(0);
    }
  });
});
