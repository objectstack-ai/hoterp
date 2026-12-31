import { describe, expect, it } from 'vitest';
import { counted, fromCounted, sum } from '../../src/logic/amounts';
import { valueDays, type Moved, type Pool, type Written } from '../../src/logic/costs/average-days';
import { close, used } from '../../src/logic/costs/circle-days';
import { withoutThese } from '../../src/logic/costs/left-out';

/** Rules 77 to 79 of docs/stages/03/design.md on plain data. Days are T−20 to T, written as the examples write them. */
const day = (offset: number) => new Date(Date.UTC(2026, 5, 30 + offset)).toISOString().slice(0, 10);
const coins = (amount: number) => BigInt(Math.round(amount * 100));

/** A document: what moved, or what a price, a bill or an entry says about it. */
interface Doc { row?: Moved; written: Written[] }
const books = () => {
  const docs: Doc[] = [];
  let next = 0;
  const moved = (at: number, quantity: number, others: Partial<Moved> = {}, written: Omit<Written, 'row' | 'day'>[] = []) => {
    const id = `r${String(++next).padStart(4, '0')}`;
    docs.push({ row: { id, day: day(at), quantity: counted(quantity), reverses: null, returns: null, listed: 'always', ...others }, written: written.map((some) => ({ ...some, row: id, day: day(at) })) });
    return id;
  };
  const priced = (quantity: number, amount: number) => ({ kind: 'price' as const, quantity: counted(quantity), amount: coins(amount) });
  const price = (at: number, row: string, quantity: number, amount: number, kind: 'price' | 'added' = 'price') => { docs.push({ written: [{ row, day: day(at), kind, quantity: counted(quantity), amount: coins(amount) }] }); };
  const said: Omit<Written, 'kind'>[] = [];
  const order = (all: Doc[]) => all.flatMap(({ row }) => (row ? [row] : [])).map((row, i) => ({ row, i })).sort((a, b) => (a.row.day === b.row.day ? a.i - b.i : a.row.day < b.row.day ? -1 : 1)).map(({ row }) => row);
  return {
    docs, moved, price,
    receive: (at: number, quantity: number, amount: number | null, others: Partial<Moved> = {}) => moved(at, quantity, others, amount === null ? [] : [priced(quantity, amount)]),
    issue: (at: number, quantity: number, others: Partial<Moved> = {}) => moved(at, -quantity, others),
    /** The job, over the documents that there are, from the day of the first new one. `around`: the order that takes the item round in a circle on every day. */
    run(from: string | null = null, all = docs, absent: { day: string; quantity: bigint }[] = [], around?: string) {
      const valued = valueDays({
        rows: withoutThese(order(all), absent, '', 0n), written: [...all.flatMap(({ written }) => written), ...said.map((row) => ({ ...row, kind: 'average' as const }))],
        first: '', opening: { quantity: 0n, amount: 0n }, last_known: null, from: from ?? '', open: '',
        ...(around && { circles: { of: () => new Set([around]), changes: [], used, close } }),
      });
      said.push(...valued.added);
      return valued;
    },
    /** What is dated on that day, with all days before it in stretches of a few days, each from what the one before left. */
    inStretches(on: string, all: Doc[], days: number) {
      const rows = order(all);
      const dates = [...new Set(rows.map((row) => row.day))];
      const gone = new Map<string, Pool>();
      let [opening, last_known, valued]: [Pool, Pool | null, ReturnType<typeof valueDays> | undefined] = [{ quantity: 0n, amount: 0n }, null, undefined];
      for (let i = 0; i < dates.length; i += days) {
        const last = i + days < dates.length ? dates[i + days - 1]! : on;
        const written = [...all.flatMap((doc) => doc.written), ...said.map((row) => ({ ...row, kind: 'average' as const }))];
        valued = valueDays({ rows, written, first: i ? dates[i]! : '', last, gone, opening, last_known, from: on, open: '' });
        said.push(...valued.added);
        for (const [row, some] of valued.gone) gone.set(row, some);
        ({ closing: opening, last_known } = valued);
      }
      return valued;
    },
    /** What the row is worth on a day, in the kind *average*. */
    worth: (row: string, at = 0) => Number(sum(said.filter((some) => some.row === row && some.day <= day(at)).map(({ amount }) => amount))) / 100,
    said,
  };
};
type Books = ReturnType<typeof books>;
const left = ({ quantity, amount }: Pool) => [fromCounted(quantity), Number(amount) / 100];

describe('The average of an item', () => {
  // Of 0.05 for 4 pieces 1 gets 0.01 (0.0125), the next one 0.01 (0.04 ÷ 3) and the last 2 what is left. A line of 2 pieces in place of the first two would get 0.03 (0.025).
  it('several lines that one row stands for get together what each of them would get', () => {
    const left = (...lines: { quantity: number; each?: number[] }[]) => {
      const all = books();
      all.receive(-3, 4, 0.05);
      const rows = lines.map(({ quantity, each }) => all.issue(-2, quantity, each && { each: each.map(counted) }));
      const { added } = all.run();
      return rows.map((id) => Number(sum(added.filter(({ row }) => row === id).map(({ amount }) => amount))));
    };
    expect(left({ quantity: 1 }, { quantity: 1 }, { quantity: 2 })).toEqual([-1, -1, -3]);
    expect(left({ quantity: 2, each: [1, 1] }, { quantity: 2 })).toEqual([-2, -3]);
    expect(left({ quantity: 2 }, { quantity: 2 })).toEqual([-3, -2]);
  });


  it('EX-03-47: of everything there is that day', () => {
    const b = books();
    b.receive(-10, 10, 1000);
    b.receive(-5, 10, 1300);
    const issue = b.issue(-3, 5);
    expect(left(b.run().closing)).toEqual([15, 1725]);
    expect(b.worth(issue)).toBe(-575);
  });

  it('what left of goods that are left out changes no average, whichever line took it (rule 130 of stage 4)', () => {
    for (const lines of [[11, 1], [1, 11]]) {
      const b = books();
      b.receive(-2, 11, 11);
      for (const quantity of lines) b.issue(-2, quantity, { made_for: 'B', for_order: true });
      b.receive(-1, 1, 5);
      b.moved(0, 3, { made_for: 'B' });
      expect(left(b.run(null, b.docs, [{ day: day(-2), quantity: counted(1) }]).last_known!)).toEqual([4, 8]);
    }
  });

  it('EX-03-48: whatever the time of day', () => {
    const b = books();
    b.receive(0, 10, 100);
    const issue = b.issue(0, 10);
    b.receive(0, 10, 200);
    expect(left(b.run().closing)).toEqual([10, 150]);
    expect(b.worth(issue)).toBe(-150);
  });

  it('EX-03-49: the last piece takes what rounding left', () => {
    const b = books();
    b.receive(-4, 3, 10);
    const issues = [b.issue(-3, 1), b.issue(-2, 1), b.issue(-1, 1)];
    expect(left(b.run().closing)).toEqual([0, 0]);
    expect(issues.map((row) => b.worth(row))).toEqual([-3.33, -3.34, -3.33]);
  });

  it('EX-03-57, EX-03-58: what is reversed or sent back does not stay in the average', () => {
    const b = books();
    b.receive(-9, 10, 100);
    const wrong = b.receive(-6, 10, 10_000);
    const issue = b.issue(-5, 5);
    b.run();
    expect(b.worth(issue)).toBe(-2525);
    const reversal = b.issue(-3, 10, { reverses: wrong });
    b.price(-3, wrong, -10, -10_000);
    expect(left(b.run(day(-3)).closing)).toEqual([5, 50]);
    expect([b.worth(issue, -4), b.worth(issue, -3), b.worth(wrong), b.worth(reversal)]).toEqual([-2525, -50, 100, -100]);
    expect(b.said.filter(({ row }) => row === issue).map((row) => [row.day, Number(row.amount), Number(row.quantity)])).toEqual([[day(-5), -252_500, -500_000], [day(-3), 247_500, 0]]);

    const c = books();
    c.receive(-9, 10, 100);
    const bought = c.receive(0, 10, 200);
    c.issue(0, 10, { returns: bought });
    c.price(0, bought, -10, -200);
    expect(left(c.run().closing)).toEqual([10, 100]);
  });

  it('EX-03-59, EX-03-60: what a customer brings back is worth what it left at, and on the same day the average', () => {
    const b = books();
    const receipt = b.receive(-10, 10, 1000);
    const delivery = b.issue(-8, 4);
    const back = b.moved(-5, 2, { returns: delivery });
    b.run();
    expect([b.worth(delivery), b.worth(back)]).toEqual([-400, 200]);
    b.price(-2, receipt, 0, 30);
    expect(left(b.run(day(-2)).closing)).toEqual([8, 824]);
    expect([b.worth(back, -3), b.worth(back)]).toEqual([200, 206]);

    const c = books();
    c.receive(0, 10, 100);
    c.receive(0, 10, 200);
    const sent = c.issue(0, 5);
    const returned = c.moved(0, 2, { returns: sent });
    expect(left(c.run().closing)).toEqual([17, 255]);
    expect([c.worth(sent), c.worth(returned)]).toEqual([-75, 30]);
  });

  it('EX-03-61, EX-03-88, EX-03-128: what a count finds takes the average, or the last one there was, or nothing', () => {
    const found = { listed: 'when_nothing_there' as const };
    const there = books();
    there.receive(-9, 10, 100);
    const one = there.moved(0, 2, found);
    expect(there.run().missing_since).toBeNull();
    expect(there.worth(one)).toBe(20);

    const gone = books();
    gone.receive(-5, 10, 100);
    gone.issue(-5, 10);
    const two = gone.moved(0, 2, found);
    expect(gone.run().missing_since).toBeNull();
    expect(gone.worth(two)).toBe(20);

    // It stays known when nothing is new since: then it is read from what is written.
    const quiet = books();
    quiet.receive(-5, 10, 100);
    quiet.issue(-5, 10);
    quiet.run();
    expect(quiet.run(day(0)).last_known).toEqual({ quantity: counted(10), amount: 10_000n });

    const never = books();
    const three = never.moved(0, 2, found);
    expect(never.run().missing_since).toBe(day(0));
    expect(never.worth(three)).toBe(0);
    // EX-03-97
    never.price(0, three, 2, 30);
    expect(never.run(day(0))).toMatchObject({ missing_since: null, closing: { quantity: counted(2), amount: 3000n } });

    const twice = books();
    twice.receive(-9, 3, 10);
    const each = [twice.moved(0, 1, found), twice.moved(0, 1, found)];
    expect(left(twice.run().closing)).toEqual([5, 16.66]);
    expect(each.map((row) => twice.worth(row))).toEqual([3.33, 3.33]);

    const screws = books();
    screws.receive(-9, 200, 0.8);
    screws.moved(0, 1, found);
    expect(screws.run().missing_since).toBeNull();
  });

  it('EX-03-62: a cost entered later counts from its date, also for what left before', () => {
    const b = books();
    const receipt = b.receive(-10, 10, null);
    const issue = b.issue(-5, 4);
    expect(b.run().missing_since).toBe(day(-10));
    expect([b.worth(receipt), b.worth(issue)]).toEqual([0, 0]);
    b.price(0, receipt, 10, 900);
    expect(b.run(day(0))).toMatchObject({ missing_since: null, closing: { quantity: counted(6), amount: 54_000n } });
    expect([b.worth(issue, -1), b.worth(issue)]).toEqual([0, -360]);
  });

  it('EX-03-64, EX-03-87: freight raises the average, and stays off when its goods are gone', () => {
    const b = books();
    const receipt = b.receive(-2, 10, 1000);
    const issue = b.issue(-1, 4);
    b.run();
    b.price(0, receipt, 0, 50, 'added');
    expect(left(b.run(day(0)).closing)).toEqual([6, 630]);
    expect(b.worth(issue)).toBe(-420);

    const c = books();
    c.receive(-9, 10, 900);
    const bought = c.receive(-6, 10, 1000);
    c.price(-5, bought, 0, 50, 'added');
    expect(left(c.run().closing)).toEqual([20, 1950]);
    c.issue(-3, 10, { returns: bought });
    c.price(-3, bought, -10, -1000);
    c.price(-3, bought, 0, -50, 'added');
    expect(left(c.run(day(-3)).closing)).toEqual([10, 900]);
  });

  it('takes the freight of other goods into the average at which a count comes in, and not its own', () => {
    const b = books();
    const bought = b.receive(-2, 10, 1000);
    const free = b.receive(-2, 2, null); // 2 × 105
    b.price(-2, bought, 0, 50, 'added');
    b.price(-2, free, 0, 30, 'added');
    expect(left(b.run().closing)).toEqual([12, 1290]);
    expect(b.worth(free)).toBe(210);

    // So it does of a line of which a part went back.
    const c = books();
    const some = c.receive(-2, 10, 1000);
    const found = c.receive(-2, 2, null); // 2 × 950 / 8
    c.price(-2, some, -2, -200);
    c.price(-2, some, 0, 150, 'added');
    c.issue(-2, 2, { returns: some });
    c.run();
    expect(c.worth(found)).toBe(237.5);
  });

  it('EX-03-67, EX-03-86: what is entered late counts on its day, whenever the job runs', () => {
    for (const between of [true, false]) {
      const b = books();
      b.receive(-20, 10, 100);
      const issue = b.issue(-15, 5);
      if (between) b.run();
      b.receive(-18, 10, 160);
      b.run(between ? day(-18) : null);
      expect([b.worth(issue, -15), b.worth(issue)]).toEqual([-65, -65]);
      expect(b.said.filter(({ row }) => row === issue)).toHaveLength(between ? 2 : 1);

      const c = books();
      c.receive(-20, 8, 80);
      if (between) c.run();
      c.receive(0, 1, 10);
      if (between) c.run(day(0));
      const taken = c.issue(-13, 1);
      c.run(between ? day(-13) : null);
      expect(c.worth(taken, -13)).toBe(-10);
    }
  });

  it('EX-03-89, EX-03-118: what comes back in parts adds up to what left', () => {
    const b = books();
    b.receive(-9, 3, 10);
    const delivery = b.issue(-8, 3);
    const parts = [-7, -6, -5].map((at) => b.moved(at, 1, { returns: delivery }));
    b.run();
    expect(parts.map((row) => b.worth(row))).toEqual([3.33, 3.34, 3.33]);
    for (const [amount, worth] of [[10, [3.33, 3.34, 3.33]], [10.01, [3.34, 3.34, 3.33]]] as const) {
      const c = books();
      c.receive(-9, 3, amount);
      const sent = c.issue(-8, 3);
      const some = [-8, -6, -4].map((at) => c.moved(at, 1, { returns: sent }));
      expect(left(c.run().closing)).toEqual([3, amount]);
      expect(some.map((row) => c.worth(row))).toEqual(worth);
    }
  });

  /** The goods of EX-03-90: 10 at 10.00, 10 at 20.00 for an order, 10 more on T−4. */
  const chairs = (b: Books, last = 400) => {
    b.receive(-9, 10, 100);
    const bought = b.receive(-5, 10, 200);
    b.receive(-4, 10, last);
    return bought;
  };
  /** Sent back to the supplier, who takes off what they were billed at. */
  const sendBack = (b: Books, at: number, quantity: number, bought: string) => {
    const back = b.issue(at, quantity, { returns: bought });
    b.price(at, bought, -quantity, -20 * quantity);
    return back;
  };

  it('EX-03-90, EX-03-253: what goes back to a supplier leaves at what it came in at, and first of all', () => {
    const b = books();
    const bought = chairs(b);
    b.run();
    const back = sendBack(b, -3, 5, bought);
    expect(left(b.run(day(-3)).closing)).toEqual([25, 600]);
    expect(b.worth(back)).toBe(-66.67);

    for (const first of ['return', 'delivery']) {
      const c = books();
      const goods = chairs(c);
      const early = first === 'delivery' ? c.issue(-3, 10) : '';
      const returned = sendBack(c, -3, 5, goods);
      const delivery = early || c.issue(-3, 10);
      expect(left(c.run().closing)).toEqual([15, 360]);
      expect([c.worth(returned), c.worth(delivery)]).toEqual([-66.67, -240]);
    }
  });

  it('a return that is reversed, and entered again on that day: the first leaves at the average, whenever the job works it out', () => {
    const b = books();
    const bought = chairs(b);
    const back = sendBack(b, -3, 5, bought);
    const issue = b.issue(-3, 10);
    b.run();
    b.moved(-2, 5, { reverses: back });
    b.price(-2, bought, 5, 100);
    const again = sendBack(b, -2, 5, bought);
    const now = () => [back, issue, again].map((row) => b.worth(row));
    expect(left(b.run(day(-2)).closing)).toEqual([15, 377.78]);
    expect(now()).toEqual([-111.11, -222.22, -66.67]);
    // A cent of freight that is dated before all of it leaves with the issue and changes nothing else, and neither does working out everything anew.
    b.price(-4, bought, 0, 0.01, 'added');
    expect(left(b.run(day(-4)).closing)).toEqual([15, 377.78]);
    expect(now()).toEqual([-111.11, -222.23, -66.67]);
    expect(b.run().added).toEqual([]);
  });

  it('EX-03-254, EX-03-265: the last goods go back at all that is left, and what was known last is the average of the rest', () => {
    const b = books();
    const bought = chairs(b);
    const delivery = b.issue(-4, 25);
    b.run();
    expect(b.worth(delivery)).toBe(-583.33);
    const back = sendBack(b, -3, 5, bought);
    expect(b.run(day(-3)).closing).toEqual({ quantity: 0n, amount: 0n });
    expect([b.worth(delivery), b.worth(back)]).toEqual([-555.56, -111.11]);
    expect(b.said.filter(({ row, day: on }) => row === delivery && on === day(-3)).map(({ amount }) => amount)).toEqual([2777n]);

    for (const [at, worth] of [[-1, 24], [-3, 22.22]] as const) {
      const c = books();
      const goods = chairs(c);
      const [returned, rest] = [sendBack(c, -3, 5, goods), c.issue(-3, 25)];
      const found = c.moved(at, 1, { listed: 'when_nothing_there' });
      c.run();
      expect(c.worth(found)).toBe(worth);
      if (at === -1) expect([c.worth(returned), c.worth(rest)]).toEqual([-66.67, -600]);
    }
  });

  it.each([[7, -66.67, 0.66], [6.667, -55.56, 11.11], [6.6, -55.44, 11.09], [1, -46.11, 9.22]])('EX-03-255: hardly any value is left, with the last goods at %d', (cost, returned, stays) => {
    const b = books();
    const bought = chairs(b, 10 * cost);
    b.issue(-4, 24);
    const back = sendBack(b, -3, 5, bought);
    expect(left(b.run().closing)).toEqual([1, stays]);
    expect(b.worth(back)).toBe(returned);
  });

  it('EX-03-256: two returns of one receipt line share what they came in at', () => {
    const b = books();
    const bought = chairs(b);
    const first = sendBack(b, -3, 2, bought);
    b.run();
    expect(b.worth(first)).toBe(-28.89);
    const second = sendBack(b, -2, 3, bought);
    expect(left(b.run(day(-2)).closing)).toEqual([25, 600]);
    expect([b.worth(first, -3), b.worth(first), b.worth(second)]).toEqual([-28.89, -26.67, -40]);
  });

  it('EX-03-257: from its reversal on a return leaves at the average, and comes back at that', () => {
    const b = books();
    const bought = chairs(b);
    const back = sendBack(b, -3, 5, bought);
    b.run();
    const reversal = b.moved(-2, 5, { reverses: back });
    b.price(-2, bought, 5, 100);
    expect(left(b.run(day(-2)).closing)).toEqual([30, 700]);
    expect([b.worth(back, -3), b.worth(back), b.worth(reversal)]).toEqual([-66.67, -116.67, 116.67]);
  });

  it('EX-03-258: the price of what stays changes what the rest came in at', () => {
    const b = books();
    const bought = chairs(b);
    const back = sendBack(b, -3, 5, bought);
    b.run();
    b.price(-1, bought, 0, 10);
    expect(left(b.run(day(-1)).closing)).toEqual([25, 610]);
    expect([b.worth(back, -2), b.worth(back)]).toEqual([-66.67, -70]);
  });

  it('a later price of goods that are all gone reaches the return of a part of them', () => {
    const b = books();
    const bought = b.receive(-9, 10, 100);
    b.issue(-8, 10);
    b.receive(-7, 10, 500);
    const back = b.issue(-3, 3, { returns: bought });
    b.price(-3, bought, -3, -30);
    b.run();
    expect(b.worth(back)).toBe(-30);
    b.price(-2, bought, 0, 30);
    // No day in between begins with another value than before.
    expect(left(b.run(day(-2)).closing)).toEqual([7, 457.14]);
    expect([b.worth(back, -3), b.worth(back)]).toEqual([-30, -42.86]);
  });

  it('a second return of goods without a cost changes the cents of the first, though the receipt is worth the same', () => {
    const story = (runs: boolean) => {
      const b = books();
      b.receive(-9, 3, 1);
      const bought = b.receive(-8, 3, null);
      const first = b.issue(-5, 1, { returns: bought });
      if (runs) b.run();
      const second = b.issue(-2, 1, { returns: bought });
      const { closing } = b.run(runs ? day(-2) : null);
      return { closing: left(closing), worth: [bought, first, second].map((row) => b.worth(row)) };
    };
    expect(story(true)).toEqual(story(false));
    expect(story(true)).toEqual({ closing: [4, 1.33], worth: [1, -0.34, -0.33] });
  });

  it('EX-04-150 a report reversed after the average has moved', () => {
    const b = books();
    b.receive(-9, 5, 500);
    const report = b.receive(-5, 10, 840);
    b.receive(-4, 10, 1300);
    b.run();
    // Part 4C takes the cost of the order off again.
    b.price(-2, report, -10, -840);
    const reversal = b.moved(-2, -10, { reverses: report });
    expect(left(b.run(day(-2)).closing)).toEqual([15, 1800]);
    expect([b.worth(report, -3), b.worth(report), b.worth(reversal)]).toEqual([0, 1000, -1000]);
  });

  it('EX-03-259: a return from a customer that is reversed leaves at what it came in at', () => {
    const b = books();
    b.receive(-9, 10, 100);
    const delivery = b.issue(-8, 6);
    b.receive(-7, 4, 100);
    const back = b.moved(-6, 3, { returns: delivery });
    b.receive(-4, 9, 270);
    b.run();
    const reversal = b.issue(-2, 3, { reverses: back });
    expect(left(b.run(day(-2)).closing)).toEqual([17, 410]);
    expect([b.worth(delivery), b.worth(back, -3), b.worth(back), b.worth(reversal)]).toEqual([-60, 30, 52.5, -52.5]);
  });

  it('EX-03-264: the pieces that stay can be worth more than any was bought for', () => {
    const b = books();
    const cheap = b.receive(-9, 10, 100);
    b.receive(-7, 10, 400);
    const delivery = b.issue(-6, 10);
    const back = b.issue(-3, 9, { returns: cheap });
    b.price(-3, cheap, -9, -90);
    expect(left(b.run().closing)).toEqual([1, 160]);
    expect([b.worth(delivery), b.worth(back)]).toEqual([-250, -90]);

    for (const [at, delivered, reversed, value] of [[-6, 0, 0, 200], [-9, -80, -200, 120]]) {
      const c = books();
      const wrong = c.receive(-9, 10, 200);
      const sold = c.issue(-8, 4);
      c.run();
      c.receive(at, 10, 200);
      const reversal = c.issue(-6, 10, { reverses: wrong });
      c.price(-6, wrong, -10, -200);
      expect(left(c.run(day(at)).closing)).toEqual([6, value]);
      expect([c.worth(sold), c.worth(reversal)].map((worth) => worth + 0)).toEqual([delivered, reversed]);
    }
  });

  it('EX-03-119: a return that is reversed takes no part from then on', () => {
    const b = books();
    const receipt = b.receive(-10, 3, 10);
    const delivery = b.issue(-8, 3);
    const back = (at: number) => b.moved(at, 1, { returns: delivery });
    const same = back(-8);
    const wrong = back(-7);
    const off = b.issue(-6, 1, { reverses: wrong });
    const [fourth, fifth] = [back(-5), back(-4)];
    b.run();
    expect([b.worth(wrong, -7), b.worth(wrong, -6), b.worth(off), b.worth(fourth), b.worth(fifth)]).toEqual([3.34, 3.33, -3.33, 3.34, 3.33]);
    b.price(-2, receipt, 0, 0.6);
    expect(left(b.run(day(-2)).closing)).toEqual([3, 10.6]);
    const changed = (row: string) => Math.round((b.worth(row) - b.worth(row, -3)) * 100) / 100;
    expect([delivery, same, wrong, fourth, fifth, off].map(changed)).toEqual([-0.6, 0.2, 0.2, 0.2, 0.2, -0.2]);
  });

  it('EX-03-121, EX-03-123, EX-03-158, EX-03-159: what a receipt keeps without a cost, what went back of it, and freight on it', () => {
    const b = books();
    b.receive(-9, 2, 6.67);
    const receipt = b.receive(-8, 10, null);
    b.run();
    expect(b.worth(receipt)).toBe(33.35);
    const back = b.issue(-5, 3, { returns: receipt });
    const valued = b.run(day(-5));
    expect(left(valued.closing)).toEqual([9, 30.02]);
    expect([b.worth(receipt), b.worth(back)]).toEqual([33.36, -10.01]);
    expect(valued.missing_since).toBe(day(-8));

    const freight = books();
    freight.receive(-9, 10, 100);
    const without = freight.receive(0, 10, null);
    freight.price(0, without, 0, 50, 'added');
    const all = freight.run();
    expect([left(all.closing), all.missing_since]).toEqual([[20, 250], day(0)]);

    for (const [there, price, worth, stays] of [[true, true, 83.33, [15, 250]], [false, true, 150, [5, 150]], [true, false, 133.33, [15, 250]], [false, false, 100, [5, 100]]] as const) {
      const c = books();
      if (there) c.receive(-9, 10, 100);
      const goods = c.receive(-5, 10, price ? 100 : null);
      c.price(-4, goods, 0, 100, 'added');
      const sent = c.issue(-3, 5, { returns: goods });
      if (price) c.price(-3, goods, -5, -50);
      expect(left(c.run().closing)).toEqual(stays);
      expect([c.worth(goods), c.worth(sent)]).toEqual([worth, price || !there ? -worth : -83.33]);
    }
    const third = books();
    third.receive(-9, 10, 100);
    const goods = third.receive(-5, 10, null);
    third.price(-5, goods, 0, 100, 'added');
    const delivery = third.issue(-5, 5);
    const reversal = third.moved(-5, 5, { reverses: delivery });
    expect(left(third.run().closing)).toEqual([20, 300]);
    expect([third.worth(delivery), third.worth(reversal)]).toEqual([-75, 75]);
  });
});

/** Rule 129 of docs/stages/04/design.md. */
describe('What comes back from a work order', () => {
  const W = { made_for: 'order' };

  it('EX-04-108: comes back at what it left at', () => {
    const b = books();
    b.receive(-1, 10, 40);
    const issue = b.issue(-1, 2.5, W);
    b.receive(0, 10, 57.5); // (30.00 + 57.50) ÷ 17.5 = 5.00
    const back = b.moved(0, 2.5, W);
    expect(left(b.run().closing)).toEqual([20, 97.5]);
    expect([b.worth(issue), b.worth(back)]).toEqual([-10, 10]);
  });

  it('EX-04-131: what left today comes back first, at the average of today', () => {
    for (const returns of [[7], [5, 2]]) {
      const b = books();
      b.receive(-1, 20, 40);
      b.issue(-1, 6, W);
      b.receive(0, 17, 68);
      const today = b.issue(0, 4, W);
      const back = returns.map((quantity) => b.moved(0, quantity, W));
      expect(left(b.run().closing)).toEqual([34, 102]);
      expect([b.worth(today), ...back.map((row) => b.worth(row))]).toEqual([-12, ...(returns.length === 1 ? [18] : [14, 4])]);
    }
  });

  it('leaves and comes back at the average of the day where nothing is left beside what goes back (rule 133)', () => {
    const b = books();
    b.receive(-1, 12, 80.66);
    b.issue(-1, 12);
    const found = b.receive(0, 7, null); // 7 × 80.66 ÷ 12 = 47.05
    b.moved(0, -7, { reverses: found });
    const issue = b.issue(0, 3, { ...W, for_order: true });
    const back = b.moved(0, 3, W); // 3 × 47.05 ÷ 7, and not 3 × 80.66 ÷ 12 = 20.17
    expect(left(b.run().closing)).toEqual([0, 0]);
    expect([b.worth(issue), b.worth(back)]).toEqual([-20.16, 20.16]);
  });

  it('comes back once on a day with a circle, also when what left on that day is reversed later (rules 129 and 133)', () => {
    const b = books();
    b.receive(-3, 10, 50);
    b.issue(-2, 2, { made_for: 'B' });
    b.receive(-1, 4, 20);
    const three = b.issue(-1, 3, { made_for: 'B' });
    const back = b.moved(-1, 2, { made_for: 'B' });
    expect(left(b.run(null, b.docs, [], 'B').closing)).toEqual([11, 55]);
    b.moved(0, 3, { made_for: 'B', reverses: three });
    // The two are those that left the day before, as nothing else of the order is out any more.
    expect(left(b.run(day(0), b.docs, [], 'B').closing)).toEqual([14, 70]);
    expect(b.worth(back)).toBe(10);
  });

  it('is one amount for each line on a day with a circle too, and what is reversed there takes no share (rule 133)', () => {
    const b = books();
    b.issue(0, 23, { made_for: 'round', for_order: true });
    b.receive(0, 30, 88.88); // 7 for 88.88 are left
    const own_use = b.issue(0, 4);
    const undone = b.issue(0, 2);
    const reversal = b.moved(0, 2, { reverses: undone });
    const lines = [b.issue(0, 1, { ...W, for_order: true }), b.issue(0, 1, { ...W, for_order: true })];
    const back = b.moved(0, 2, W);
    expect(left(b.run(null, b.docs, [], 'round').closing)).toEqual([3, 38.09]);
    expect([own_use, undone, reversal, ...lines, back].map((row) => b.worth(row))).toEqual([-50.79, -25.39, 25.39, -12.7, -12.7, 25.4]); // 12.697 each
  });

  it('takes its share of all that left on earlier days and is still out, and another order has none of it', () => {
    const b = books();
    b.receive(-9, 10, 20);
    b.issue(-9, 6, W); // 12.00
    b.issue(-9, 4, { made_for: 'other' });
    const first = b.moved(-8, 2, W); // 4.00 of them, 8.00 for 4 are out
    b.receive(-7, 10, 80);
    b.issue(-7, 4, W); // 84.00 for 12: 28.00, so 36.00 for 8 are out
    const second = b.moved(-5, 3, W);
    const third = b.moved(-4, 5, W);
    b.run();
    expect([first, second, third].map((row) => b.worth(row))).toEqual([4, 13.5, 22.5]);
  });

  it('follows a price that changes later, and the last piece takes what rounding left', () => {
    const b = books();
    const receipt = b.receive(-9, 3, 10);
    b.issue(-9, 3, W);
    const back = [-8, -7, -6].map((at) => b.moved(at, 1, W));
    b.run();
    b.price(-3, receipt, 0, 10);
    b.run(day(-3));
    expect(back.map((row) => [b.worth(row, -4), b.worth(row)])).toEqual([[3.33, 6.67], [3.34, 6.67], [3.33, 6.66]]);
  });

  it('follows a price that changes later, also where the stock was empty in between', () => {
    const b = books();
    const receipt = b.receive(-9, 10, 20);
    b.issue(-9, 10, W);
    b.receive(-8, 5, 15);
    b.issue(-8, 5);
    const back = b.moved(-7, 10, W);
    b.price(-3, receipt, 0, 10);
    b.run();
    expect([b.worth(back, -4), b.worth(back)]).toEqual([20, 30]);
  });

  it('a reversed issue counts no more for what came back on the day it had left', () => {
    const b = books();
    b.receive(-10, 10, 20);
    b.issue(-10, 5, W); // 10.00
    b.receive(-9, 10, 80); // 15 for 90.00
    const wrong = b.issue(-9, 5, W);
    const back = b.moved(-9, 4, W); // all of it left that day: 4 at 6.00
    b.moved(-5, 5, { reverses: wrong });
    b.run();
    expect([b.worth(back, -6), b.worth(back)]).toEqual([24, 8]); // then 10.00 × 4 ÷ 5
  });

  it('what comes back at what it left at is in the average of goods that come in without a cost that day', () => {
    const b = books();
    b.receive(-9, 10, 20);
    b.issue(-9, 4, W); // 8.00
    b.receive(-8, 6, 30); // 12 for 42.00
    b.issue(-8, 12); // nothing is left, and the last known cost is 3.50
    const back = b.moved(-7, 4, W); // 8.00
    const found = b.receive(-7, 2, null); // 8.00 ÷ 4, not 3.50
    b.run();
    expect([b.worth(back), b.worth(found)]).toEqual([8, 4]);
  });

  it('EX-04-145: counts an issue no more once it is reversed, so an order that used nothing cost nothing', () => {
    const b = books();
    b.receive(-9, 10, 20);
    const wrong = b.issue(-9, 10, W);
    b.receive(-8, 10, 40);
    const right = b.issue(-8, 10, W);
    const back = b.moved(-5, 10, W);
    b.run();
    expect(b.worth(back)).toBe(30);
    const reversal = b.moved(-2, 10, { reverses: wrong });
    expect(left(b.run(day(-2)).closing)).toEqual([20, 60]);
    expect([b.worth(back, -3), b.worth(back), b.worth(reversal), b.worth(wrong), b.worth(right)]).toEqual([30, 40, 20, -20, -40]);
  });

  it('comes in at the average of its day for what had not left by then, and is never listed', () => {
    const b = books();
    b.receive(-9, 10, 20);
    b.issue(-8, 2, W);
    b.receive(-7, 8, 48); // 64.00 ÷ 16
    const back = b.moved(-7, 5, W); // 4.00 for 2, and 3 at (64.00 + 4.00) ÷ 18
    b.issue(-3, 4, W);
    expect(b.run().missing_since).toBeNull();
    expect(b.worth(back)).toBe(15.33);

    const never = books();
    never.moved(-7, 5, W);
    never.receive(-6, 5, 10);
    never.issue(-6, 5, W);
    expect(never.run().missing).toEqual([]);
  });

  // The 4 that come back at what they left at are in the average of the day, as in EX-04-131.
  it('EX-04-146: counts what came back beyond what had left as come back, with its value, for what comes back later', () => {
    const b = books();
    b.receive(-4, 10, 20);
    b.issue(-3, 4, W); // 8.00
    b.receive(-2, 6, 24);
    const early = b.moved(-2, 6, W); // 8.00 for 4, and 2 at 44.00 ÷ 16
    const issue = b.issue(-1, 9, W); // 49.50 for 18
    const rest = b.moved(0, 7, W); // 8.00 + 24.75 − 13.50, all that is out
    expect(left(b.run().closing)).toEqual([16, 44]);
    expect([early, issue, rest].map((row) => b.worth(row))).toEqual([13.5, -24.75, 19.25]);
  });

  it('is worth nothing where what came back before took all the value, and never less', () => {
    const b = books();
    b.receive(-9, 1, 1);
    b.issue(-9, 1, W); // 1.00
    b.receive(-8, 9, 90);
    const early = b.moved(-8, 3, W); // 1.00 for one, and 2 at 91.00 ÷ 10
    b.issue(-7, 12, {}); // the stock is empty
    b.receive(-6, 5, 5);
    b.issue(-6, 5, W); // 5.00, so 6 less 3 are out, worth 6.00 − 19.20
    const back = b.moved(-5, 1, W);
    b.run();
    expect([b.worth(early), b.worth(back)]).toEqual([19.2, 0]);
  });

  it('takes nothing any more once it is reversed', () => {
    const b = books();
    b.receive(-9, 10, 20);
    b.issue(-9, 4, W);
    const wrong = b.moved(-8, 4, W);
    b.receive(-7, 10, 60);
    b.issue(-7, 6, W); // 80.00 ÷ 20: 24.00
    const back = b.moved(-6, 5, W); // without the 4: 24.00 for 6
    b.run();
    expect(b.worth(back)).toBe(20);
    b.issue(-4, 4, { reverses: wrong });
    b.run(day(-4));
    expect([b.worth(back, -5), b.worth(back)]).toEqual([20, 16]); // 32.00 for 10
  });
});

/** Documents by chance, such that there is never less than nothing on any day. `making`: also what leaves for two work orders and comes back from them. */
const story = (seed: number, making = false) => {
  let state = seed;
  const pick = (below: number) => (state = (state * 1_103_515_245 + 12_345) % 2_147_483_648) % below;
  const b: Books = books();
  const came: { id: string; quantity: number; priced: number; at: number; supplier: number; off: boolean; delivery?: boolean }[] = [];
  const went: { id: string; quantity: number; at: number; back: number; off: boolean; receipt?: (typeof came)[number] }[] = [];
  const returned: { id: string; quantity: number; at: number; of: (typeof went)[number]; off: boolean }[] = [];
  const orders = [0, 1].map((order) => ({ made_for: `order ${order}`, used: 0, moved: [] as { id: string; quantity: number; at: number; off: boolean }[] }));
  const stock = Array.from({ length: 21 }, () => 0);
  const least = (at: number) => Math.min(...stock.slice(at + 20));
  const moves = (at: number, quantity: number) => { for (let i = at + 20; i <= 20; i++) stock[i] += quantity; };
  for (let step = 0; step < 14; step++) {
    const at = pick(21) - 20;
    const after = (first: number) => first + pick(1 - first);
    switch (pick(making ? 15 : 9)) {
      case 0: case 1: {
        const quantity = 1 + pick(9);
        const priced = pick(3) ? quantity : 0;
        came.push({ id: b.receive(at, quantity, priced ? pick(5000) / 100 : null, pick(3) ? {} : { listed: 'when_nothing_there' }), quantity, priced, at, supplier: 0, off: false });
        moves(at, quantity);
        break;
      }
      case 2: case 3: {
        if (least(at) < 1) break;
        const quantity = 1 + pick(least(at));
        went.push({ id: b.issue(at, quantity), quantity, at, back: 0, off: false });
        moves(at, -quantity);
        break;
      }
      case 4: { // a customer brings some back, or the issue is reversed
        const one = went[pick(went.length || 1)];
        if (!one || one.off || one.receipt || one.back === one.quantity) break;
        const [on, all] = [after(one.at), !pick(3) && !one.back];
        const quantity = all ? one.quantity : 1 + pick(one.quantity - one.back);
        const id = b.moved(on, quantity, all ? { reverses: one.id } : { returns: one.id });
        if (all) one.off = true;
        else returned.push({ id, quantity, at: on, of: one, off: false });
        one.back += quantity;
        moves(on, quantity);
        break;
      }
      case 5: { // that return is reversed
        const one = returned[pick(returned.length || 1)];
        const on = one && after(one.at);
        if (!one || one.off || one.of.off || least(on) < one.quantity) break;
        b.issue(on, one.quantity, { reverses: one.id });
        one.off = true;
        one.of.back -= one.quantity;
        moves(on, -one.quantity);
        break;
      }
      case 6: { // some goes back to the supplier, or the receipt is reversed
        const one = came[pick(came.length || 1)];
        if (!one || one.off || one.supplier === one.quantity) break;
        const [on, all] = [after(one.at), !pick(3) && !one.supplier];
        const quantity = all ? one.quantity : 1 + pick(one.quantity - one.supplier);
        if (least(on) < quantity) break;
        const id = b.issue(on, quantity, all ? { reverses: one.id } : { returns: one.id });
        if (all) one.off = true;
        else went.push({ id, quantity, at: on, back: 0, off: false, receipt: one });
        one.supplier += quantity;
        if (one.priced) b.price(on, one.id, -quantity, -pick(3));
        moves(on, -quantity);
        break;
      }
      case 7: { // that return is reversed
        const one = went[pick(went.length || 1)];
        if (!one?.receipt || one.off || one.receipt.off) break;
        const on = after(one.at);
        b.moved(on, one.quantity, { reverses: one.id });
        one.off = true;
        one.receipt.supplier -= one.quantity;
        if (one.receipt.priced) b.price(on, one.receipt.id, one.quantity, pick(3));
        moves(on, one.quantity);
        break;
      }
      case 9: case 10: { // some is issued for a work order
        const [order, most] = [orders[pick(2)], least(at)];
        if (most < 1) break;
        const quantity = 1 + pick(most);
        order.moved.push({ id: b.issue(at, quantity, { made_for: order.made_for }), quantity: -quantity, at, off: false });
        order.used += quantity;
        moves(at, -quantity);
        break;
      }
      case 11: case 12: { // some comes back from it, on whatever day
        const order = orders[pick(2)];
        if (!order.used) break;
        const quantity = 1 + pick(order.used);
        order.moved.push({ id: b.moved(at, quantity, { made_for: order.made_for }), quantity, at, off: false });
        order.used -= quantity;
        moves(at, quantity);
        break;
      }
      case 13: { // either is reversed
        const order = orders[pick(2)];
        const one = order.moved[pick(order.moved.length || 1)];
        const on = one && after(one.at);
        if (!one || one.off || (one.quantity > 0 ? least(on) < one.quantity : order.used < -one.quantity)) break;
        b.moved(on, -one.quantity, { reverses: one.id });
        one.off = true;
        order.used += one.quantity;
        moves(on, -one.quantity);
        break;
      }
      default: { // a price, a bill or freight
        const one = came[pick(came.length || 1)];
        if (!one || one.off || one.supplier === one.quantity) break;
        const [on, keeps] = [after(one.at), one.quantity - one.supplier];
        if (pick(2)) b.price(on, one.id, 0, pick(3000) / 100, 'added');
        else b.price(on, one.id, one.priced ? 0 : keeps, pick(3000) / 100);
        one.priced ||= 1;
      }
    }
  }
  return b;
};

describe('Whatever comes, in whatever order', () => {
  const DAYS = Array.from({ length: 21 }, (_, i) => i - 20);
  const dated = ({ row, written }: Doc) => [...(row ? [row.day] : []), ...written.map((some) => some.day)].sort()[0];
  const sums = (b: Books) => DAYS.map((at) => Object.fromEntries(b.docs.flatMap(({ row }) => (row && row.day <= day(at) ? [[row.id, b.worth(row.id, at)]] : []))));

  it.each([[1], [2], [3], [4], [5, 'with work orders'], [6, 'with work orders'], [7, 'with work orders']] as [number, string?][])('every day is as if nothing had been posted since, and it does not matter when the job ran (%i %s)', (part, making) => {
    for (let seed = part * 1000; seed < part * 1000 + 250; seed++) {
      const once = story(seed, Boolean(making));
      if (!once.docs.some(({ row }) => row)) continue;
      const all = once.run();
      const expected = sums(once);

      // On each day it stands as if nothing dated later existed.
      for (const at of DAYS) {
        const through = story(seed, Boolean(making));
        const docs = through.docs.filter((doc) => dated(doc) <= day(at));
        if (docs.some(({ row }) => row)) through.run(null, docs);
        expect(through.said.length ? sums(through)[at + 20] : expected[at + 20], `seed ${seed}, T${at}`).toEqual(expected[at + 20]);
      }
      // One day after the other, each of them in stretches.
      const stretched = story(seed, Boolean(making));
      for (const at of DAYS) {
        const docs = stretched.docs.filter((doc) => dated(doc) <= day(at));
        if (docs.some((doc) => dated(doc) === day(at))) stretched.inStretches(day(at), docs, 1 + (seed % 3));
      }
      expect(sums(stretched), `seed ${seed}, in stretches`).toEqual(expected);
      // After every document, from its day on.
      const often = story(seed, Boolean(making));
      let last;
      often.docs.forEach((doc, i) => { last = often.run(i ? dated(doc) : null, often.docs.slice(0, i + 1)); });
      expect(sums(often), `seed ${seed}, valued after each`).toEqual(expected);
      expect({ ...last!, added: 0 }).toEqual({ ...all, added: 0 });

      // Rule 81: no stock, no value.
      const quantity = sum(once.docs.flatMap(({ row }) => (row ? [row.quantity] : [])));
      expect(all.closing.quantity).toBe(quantity);
      if (!quantity) expect(all.closing.amount, `seed ${seed}`).toBe(0n);
    }
  });
});
