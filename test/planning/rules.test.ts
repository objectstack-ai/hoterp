import { describe, expect, it } from 'vitest';
import { CALCULATE } from '../../src/planning/calculate';
import { answered, calculate, Company, T } from './company';

/** Rules 252 to 261 of docs/stages/05/design.md where no example of docs/stages/05/examples.md goes. The numbers are worked out by hand from the rule. */

const pins = (pin: ConstructorParameters<typeof Company>[1] = {}) => new Company('pins', pin);

describe('Rule 252: planning places', () => {
  it('a warehouse planned with one that is inactive is not planned', async () => {
    const company = (active: boolean) =>
      pins().warehouse('WEST', 'by_itself', { active }).warehouse('EAST', 'with_another', { planned_with: 'WEST' }).sales('S1', 'PIN', 5, { warehouse: 'EAST', promised_on: T(10) });
    expect((await company(true).plan()).suggested()).toEqual(['order 5 PIN for T+10 on T+5 in WEST']);
    const plan = await company(false).plan();
    expect([plan.suggested(), plan.late(), plan.cover()]).toEqual([[], [], {}]);
  });

  it('a warehouse planned with one that is not planned by itself is not planned', async () => {
    const plan = await pins().warehouse('WEST', 'with_main').warehouse('EAST', 'with_another', { planned_with: 'WEST' }).sales('S1', 'PIN', 5, { warehouse: 'EAST' }).plan();
    expect([plan.suggested(), plan.cover()]).toEqual([[], {}]);
  });

  it('a line without a warehouse is not planned', async () => {
    const plan = await pins().sales('S1', 'PIN', 5, { warehouse: null }).purchase('P1', 'PIN', 5, { warehouse: null }).plan();
    expect([plan.suggested(), plan.messages(), plan.cover()]).toEqual([[], [], {}]);
  });
});

describe('Rule 254: needs', () => {
  it('a material without a warehouse is needed where the product goes', async () => {
    const company = pins().add('BOX', 'making', 1).bill('BOX', [['PIN', 1]]).warehouse('WEST', 'by_itself');
    const plan = await company.sales('S1', 'BOX', 5, { warehouse: 'WEST', promised_on: T(10) }).work('W1', 'BOX', 5, { product_warehouse: 'WEST', start_on: T(9), due_on: T(10) }, [['PIN', 5, 0, null]]).plan();
    expect(plan.suggested()).toEqual(['order 5 PIN for T+9 on T+4 in WEST']);
  });

  it('on one day a need for a minimum further up comes after what somebody ordered', async () => {
    // W1 is there for the minimum of BOX. Without that its material would come before the one of a suggestion, and CASE would wait for new PIN.
    const company = pins().add('BOX', 'making', 1, { minimum: 5 }).bill('BOX', [['PIN', 2]]).add('CASE', 'making', 1).bill('CASE', [['PIN', 1]]);
    company.stock('PIN', 10).work('W1', 'BOX', 5, { start_on: T(3), due_on: T(4) }).sales('S1', 'CASE', 10, { promised_on: T(4) });
    const plan = await company.plan();
    expect(plan.suggested()).toEqual(['make 10 CASE for T+4 on T+3', 'order 10 PIN for T+3 on T']);
    expect(plan.ready()).toEqual(['CASE ready T+4', 'PIN ready T+5']);
    expect(plan.plan.suggestions.map((one) => one.minimum_only)).toEqual([false, true]);
  });

  it('the minimum of an inactive warehouse is no need, although its stock counts', async () => {
    const company = pins().warehouse('SHOP', 'with_main', { active: false }).minimum('PIN', 9, 'SHOP').stock('PIN', 5).stock('PIN', 7, 'SHOP');
    expect((await company.sales('S1', 'PIN', 20, { promised_on: T(10) }).plan()).suggested()).toEqual(['order 8 PIN for T+10 on T+5']);
  });

  it('a work order for the minimum does not pass that on to its own product', async () => {
    // Needed for the minimum only, the 4 would ask for no other day.
    const company = pins({ minimum: 10 }).work('W1', 'PIN', 10, { start_on: T(2), due_on: T(3) }, [['PIN', 4]]).purchase('P1', 'PIN', 4, { expected_on: T(2) });
    expect((await company.plan()).messages()).toEqual([]);
    expect((await company.without('P1').purchase('P2', 'PIN', 4, { expected_on: T(3) }).plan()).messages()).toEqual(['P2/1 needed_earlier T+2']);
  });
});

describe('Rule 255: drafts for a request', () => {
  const draft = { confirmed: false, request_line: 'R1/1', expected_on: T(10) };
  const company = () => pins().warehouse('YARD', 'not_at_all').sales('S1', 'PIN', 20, { promised_on: T(10) });

  it('takes the draft off its request line when that is in the plan', async () => {
    const plan = await company().request('R1', 'PIN', 10, { needed_by: T(10) }).purchase('P1', 'PIN', 10, draft).plan();
    expect(plan.suggested()).toEqual(['order 10 PIN for T+10 on T+5']);
  });

  it('takes the drafts for one request line by number', async () => {
    // The request counts for 10. The 8 of P1 are part of it, and of the 8 of P2 the first 2.
    const plan = await pins().request('R1', 'PIN', 10, { needed_by: T(10) }).purchase('P2', 'PIN', 8, draft).purchase('P1', 'PIN', 8, draft).plan();
    expect(plan.cover()).toEqual({ PIN: 16 });
    expect(plan.plan.messages.map(({ id, kind, quantity }) => [id, kind, quantity / 1e5])).toEqual([['R1/1', 'not_needed', 10], ['P2/1', 'not_needed', 6]]);
  });

  it('EX-05-111: a request ordered to two places', async () => {
    const byThen = { ...draft, expected_on: T(15) };
    const asked = () =>
      pins().add('LEG', 'buying', 10, { in_multiples_of: 50 }).warehouse('YARD', 'not_at_all').request('R1', 'PIN', 10, { needed_by: T(15) }).sales('S1', 'PIN', 25, { promised_on: T(20) });
    // P1 takes 10, 4 or 14 elsewhere. For MAIN the request counts 0, 6 and 0, and P2 the 10, 4 and 10 that go beyond it.
    for (const elsewhere of [10, 4, 14]) {
      const plan = await asked().purchase('P1', 'PIN', elsewhere, { ...byThen, warehouse: 'YARD' }).purchase('P2', 'PIN', 10, byThen).plan();
      expect([plan.suggested(), plan.cover()], `${elsewhere} elsewhere`).toEqual([['order 15 PIN for T+20 on T+15'], { PIN: 0 }]);
    }
    const otherItem = await asked().purchase('P1', 'LEG', 10, byThen).sales('S2', 'LEG', 15, { promised_on: T(20) }).plan();
    expect(otherItem.suggested()).toEqual(['order 50 LEG for T+20 on T+10', 'order 15 PIN for T+20 on T+15']);
    expect((await asked().purchase('P1', 'PIN', 10, { ...byThen, warehouse: null }).plan()).suggested()).toEqual(['order 15 PIN for T+20 on T+15']);
  });

  it('takes them by the number itself', async () => {
    const plan = await pins().request('R1', 'PIN', 10, { needed_by: T(10) }).purchase('P10000', 'PIN', 8, draft).purchase('P9999', 'PIN', 8, draft).plan();
    expect(plan.plan.messages.map(({ id, kind, quantity }) => [id, kind, quantity / 1e5])).toEqual([['R1/1', 'not_needed', 10], ['P10000/1', 'not_needed', 6]]);
  });

  it.each([null, 'YARD'])('counts the draft in full when the plan leaves out its request line, in warehouse %s', async (warehouse) => {
    const plan = await company().request('R1', 'PIN', 10, { warehouse, needed_by: T(10) }).purchase('P1', 'PIN', 10, draft).plan();
    expect(plan.suggested()).toEqual(['order 10 PIN for T+10 on T+5']);
    expect(plan.messages()).toEqual([]);
  });
});

describe('Rule 255: drafts with more decimals than a quantity has', () => {
  const half = { below: 50_000 }; // half of 0.00001
  const draft = { confirmed: false, ...half };

  it('two that make a whole number together cover a need, and what comes after them is not needed', async () => {
    const plan = await pins().needs([5, 10]).purchase('P1', 'PIN', 2.50002, { ...draft, expected_on: T(8) }).request('R1', 'PIN', 2.49997, { submitted: false, needed_by: T(9), ...half }).purchase('P2', 'PIN', 5, { expected_on: T(10) }).plan();
    expect([plan.suggested(), plan.messages(), plan.cover()]).toEqual([[], ['P2/1 not_needed'], { PIN: 5 }]);
  });

  it('are shown rounded to five, half away from zero, and counted with all of them', async () => {
    const shown = async (below: number, quantity = 2.50002) => {
      const { plan } = await pins().needs([10, 20]).purchase('P1', 'PIN', quantity, { ...draft, below, expected_on: T(1) }).plan({ only: ['PIN'] });
      const { messages } = (await pins().needs([10, 20]).purchase('P1', 'PIN', quantity, { ...draft, below, expected_on: T(1) }).plan()).plan;
      return [messages.map((one) => one.quantity), plan.suggestions.map((one) => [one.quantity, one.needs[0].quantity]), plan.items[0].cover];
    };
    // 10 less 2.500025 are 7.499975, and 8 of them leave 0.500025.
    expect(await shown(50_000)).toEqual([[250_003], [[800_000, 749_998]], 50_003]);
    expect(await shown(49_999)).toEqual([[250_002], [[800_000, 749_998]], 50_002]);
    expect(await shown(50_001)).toEqual([[250_003], [[800_000, 749_997]], 50_003]);
  });

  it('are rounded away from zero below it too, where nothing can be suggested', async () => {
    const plan = await pins({ active: false }).needs([10, 20]).purchase('P1', 'PIN', 2.50002, draft).plan();
    // 2.500025 less 10.
    expect(plan.plan.items.map(({ cover, cover_counted, cover_without_suggestions }) => [cover, cover_counted, cover_without_suggestions])).toEqual([[-749_998, -749_998, -749_998]]);
  });

  it('show a balance that adds up all decimals, and each row by itself', async () => {
    const { plan } = await pins().needs([5, 20]).purchase('P1', 'PIN', 2.50002, { ...draft, expected_on: T(1) }).request('R1', 'PIN', 2.50002, { submitted: false, needed_by: T(2), ...half }).plan({ only: ['PIN'] });
    expect(plan.items[0].rows!.filter(({ kind }) => kind.startsWith('purchase')).map(({ quantity, below }) => [quantity, below])).toEqual([[250_002, 50_000], [250_002, 50_000]]);
    expect(plan.items[0].cover).toBe(5);
  });

  /**
   * The same company twice: with `below`, and counted in hundred-thousandths of the smallest quantity, where nothing lies below and the calculation has always been exact. An item has five decimals
   * less then.
   */
  it('has the same plan as one that counts in smaller steps', async () => {
    const random = (() => {
      let seed = 20_261_226;
      return (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
    })();
    let [covered, beyond] = [0, 0];
    for (let i = 0; i < 3000; i++) {
      const company = pins({ days_together: random(3) * 5, smallest_order: random(3) }).warehouse('YARD', 'by_itself').stock('PIN', random(3));
      for (let n = 1 + random(3); n > 0; n--) company.sales(`S${n}`, 'PIN', 1 + random(5), { promised_on: T(random(20)) });
      if (!random(3)) company.minimum('PIN', 1 + random(3));
      if (!random(3)) company.work('W1', 'PIN', 1 + random(3), { start_on: T(2), due_on: T(random(20)) }, [['PIN', 1 + random(3)]]);
      const parts = () => ({ below: [0, 25_000, 50_000, 75_000, 1, 99_999][random(6)] });
      const madeFor = () => ({ for_sales_order_line: random(2) ? 'S1/1' : null });
      const quantity = () => random(4) + [0, 0.5, 0.49999, 0.00001][random(4)];
      company.request('R1', 'PIN', quantity(), { submitted: false, needed_by: T(random(20)), ...madeFor(), ...parts() });
      for (let n = random(5); n > 0; n--)
        company.purchase(`P${n}`, 'PIN', quantity(), { confirmed: false, expected_on: T(random(20)), request_line: random(2) ? 'R1/1' : null, warehouse: random(4) ? 'MAIN' : 'YARD', ...madeFor(), ...parts() });
      if (!random(3)) company.purchase('P9', 'PIN', 1 + random(3), { expected_on: T(random(20)) });
      const input = company.asInput();
      const finer = (count: number, below = 0) => count * 1e5 + below;
      const line = <Line extends { quantity: number; below?: number }>({ below, ...one }: Line) => ({ ...one, quantity: finer(one.quantity, below) });
      const other = await calculate({
        ...input,
        items: input.items.map((item) => ({ ...item, decimals: item.decimals - 5, smallest_order: item.smallest_order && finer(item.smallest_order), in_multiples_of: item.in_multiples_of && finer(item.in_multiples_of) })),
        minimums: input.minimums.map((one) => ({ ...one, minimum: finer(one.minimum) })),
        stock: input.stock.map((one) => ({ ...one, usable: finer(one.usable) })),
        sales_order_lines: input.sales_order_lines.map((one) => ({ ...one, open: finer(one.open), reserved: finer(one.reserved) })),
        purchase_order_lines: input.purchase_order_lines.map(line),
        purchase_request_lines: input.purchase_request_lines.map(line),
        work_orders: input.work_orders.map((one) => ({ ...one, quantity: finer(one.quantity) })),
        work_order_materials: input.work_order_materials.map((one) => ({ ...one, quantity: finer(one.quantity), reserved: finer(one.reserved) })),
      });
      const plan = await calculate(input);
      const said = (of: typeof plan, shown: (count: number) => number, down: (count: number) => number) => ({
        suggestions: of.suggestions.map((one) => ({ ...one, quantity: down(one.quantity), needs: one.needs.map((need) => ({ ...need, quantity: shown(need.quantity) })) })),
        messages: of.messages.map((one) => ({ ...one, quantity: shown(one.quantity), wanted_quantity: one.wanted_quantity === null ? null : down(one.wanted_quantity) })),
        late: of.lateLines.map((one) => ({ ...one, quantity: down(one.quantity) })),
        items: of.items.map((one) => ({ ...one, cover: shown(one.cover), cover_counted: down(one.cover_counted), cover_without_suggestions: down(one.cover_without_suggestions) })),
      });
      const same = (count: number) => count;
      expect(said(plan, same, same), JSON.stringify(input)).toEqual(said(other, (count) => Math.sign(count) * Math.round(Math.abs(count) / 1e5) + 0, (count) => Math.floor(count / 1e5)));
      covered += plan.suggestions.length ? 0 : 1;
      beyond += plan.suggestions.length;
    }
    expect([covered > 300, beyond > 300]).toEqual([true, true]);
  });
});

describe('Rule 257: rework', () => {
  const rework = (company: Company, order: string) => company.work(order, 'PIN', 10, { start_on: T(2), due_on: T(4) }, [['PIN', 10]]);

  it('EX-05-94: waits for a purchase order, or for itself when that is not enough', async () => {
    const company = (day = 10) => rework(pins(), 'W1').sales('S1', 'PIN', 10, { promised_on: T(day) });
    const plan = await company().purchase('P1', 'PIN', 10, { expected_on: T(6) }).plan();
    expect([plan.suggested(), plan.messages(), plan.late(), plan.problems()]).toEqual([[], ['P1/1 needed_earlier T+2'], [], []]);
    // The work order is ready four days late.
    expect((await company(7).purchase('P1', 'PIN', 10, { expected_on: T(6) }).plan()).late()).toEqual(['10 PIN of S1/1, T+7, possible T+8']);
    // What is in stock stays there for the customer too.
    expect((await company().stock('PIN', 4).purchase('P1', 'PIN', 5, { expected_on: T(6) }).without('S1').sales('S2', 'PIN', 4, { promised_on: T(3) }).plan()).late()).toEqual([]);
    // What is reserved for it needs nothing else: the other 6 are enough.
    const reserved = pins().stock('PIN', 4).work('W1', 'PIN', 10, { start_on: T(2), due_on: T(4) }, [['PIN', 10, 4]]).purchase('P1', 'PIN', 6, { expected_on: T(6) }).sales('S1', 'PIN', 10, { promised_on: T(10) });
    const rest = await reserved.plan();
    expect([rest.suggested(), rest.messages(), rest.problems()]).toEqual([[], ['P1/1 needed_earlier T+2'], []]);
    const some = await company().purchase('P1', 'PIN', 6, { expected_on: T(6) }).plan();
    expect([some.suggested(), some.late(), some.problems()]).toEqual([['order 4 PIN for T+10 on T+5'], [], ['PIN waits_for_itself W1']]);
    const none = await company().plan();
    expect([none.suggested(), none.late(), none.problems()]).toEqual([['order 10 PIN for T+10 on T+5'], [], ['PIN waits_for_itself W1']]);
    const ordered = await company().purchase('P1', 'PIN', 10, { confirmed: false, expected_on: T(10) }).plan();
    expect([ordered.suggested(), ordered.late(), ordered.problems()]).toEqual([[], ['10 PIN of S1/1, T+10, possible T+12'], []]);
  });

  it('takes from another rework order last', async () => {
    const plan = await rework(rework(pins(), 'W1'), 'W2').purchase('P1', 'PIN', 20, { expected_on: T(6) }).sales('S1', 'PIN', 20, { promised_on: T(7) }).plan();
    expect([plan.suggested(), plan.late(), plan.problems()]).toEqual([[], ['20 PIN of S1/1, T+7, possible T+8'], []]);
    // Not one that takes from a warehouse that is not planned: it cannot come to wait for W1.
    const elsewhere = rework(pins().warehouse('YARD', 'not_at_all'), 'W1').work('W2', 'PIN', 10, { due_on: T(4) }, [['PIN', 10, 0, 'YARD']]).purchase('P1', 'PIN', 10, { expected_on: T(6) });
    expect((await elsewhere.sales('S1', 'PIN', 20, { promised_on: T(7) }).plan()).messages()).toEqual(['W2 needed_earlier T+2']);
    // One that has drawn all of its material waits for nothing, and it is there before the purchase order.
    const drawn = rework(pins(), 'W1').work('W2', 'PIN', 10, { due_on: T(4) }, [['PIN', 0]]).purchase('P1', 'PIN', 10, { expected_on: T(6) });
    expect((await drawn.sales('S1', 'PIN', 20, { promised_on: T(7) }).plan()).messages()).toEqual(['W2 needed_earlier T+2']);
  });

  /** A work order that makes 10 PIN out of 10 PIN of one warehouse into another. */
  const between = (company: Company, order: string, from: string, to: string, reserved = 0) =>
    company.work(order, 'PIN', 10, { product_warehouse: to, start_on: T(2), due_on: T(4) }, [['PIN', 10, reserved, from]]);
  const places = (...others: string[]) => others.reduce((company, other) => company.warehouse(other, 'by_itself'), pins());

  it('EX-05-106: rework fed from another place is a supply like any other', async () => {
    const company = between(between(places('SHOP').stock('PIN', 10, 'SHOP'), 'W1', 'MAIN', 'MAIN'), 'W2', 'SHOP', 'MAIN');
    const plan = await company.purchase('P1', 'PIN', 10, { expected_on: T(30) }).sales('S1', 'PIN', 20, { promised_on: T(60) }).plan();
    expect([plan.suggested(), plan.late(), plan.problems()]).toEqual([[], [], []]);
    expect(plan.messages()).toEqual(['W1 too_early T+60', 'W2 needed_earlier T+2', 'P1/1 too_early T+60']);
    // W1 is ready T+6: asked for on T+5 its pieces are a day late.
    expect((await company.without('S1').without('P1').sales('S1', 'PIN', 10, { promised_on: T(5) }).plan()).late()).toEqual(['10 PIN of S1/1, T+5, possible T+6']);
  });

  it('EX-05-107: a circle over two places', async () => {
    const circle = () => between(between(places('SHOP'), 'W2', 'SHOP', 'MAIN'), 'W3', 'MAIN', 'SHOP').sales('S1', 'PIN', 10, { promised_on: T(60) });
    const plan = await circle().purchase('P1', 'PIN', 10, { expected_on: T(30) }).plan();
    expect([plan.suggested(), plan.late(), plan.problems()]).toEqual([[], [], []]);
    expect(plan.messages()).toEqual(['W2 too_early T+60', 'P1/1 needed_earlier T+2', 'W3 needed_earlier T+2']);
    // W3 is ready T+32 and W2 T+34.
    const possible = async (day: number) => (await circle().without('S1').sales('S1', 'PIN', 10, { promised_on: T(day) }).purchase('P1', 'PIN', 10, { expected_on: T(30) }).plan()).late();
    expect([await possible(33), await possible(34)]).toEqual([['10 PIN of S1/1, T+33, possible T+34'], []]);

    const without = await circle().plan();
    expect([without.suggested(), without.late(), without.problems()]).toEqual([['order 10 PIN for T+60 on T+55'], [], ['PIN waits_for_itself W2 W3']]);
  });

  it('goes on through any number of places, also where the material is reserved already', async () => {
    // W1 makes into MAIN, W2 takes from there into SHOP, W3 from there into WEST, where W1 takes from. A purchase order for WEST comes much later than W3.
    const round = (reserved: number) =>
      between(between(between(places('SHOP', 'WEST'), 'W1', 'WEST', 'MAIN'), 'W2', 'MAIN', 'SHOP', reserved), 'W3', 'SHOP', 'WEST').purchase('P1', 'PIN', 10, { warehouse: 'WEST', expected_on: T(30) });
    expect((await round(0).plan()).messages()).toContain('P1/1 needed_earlier T+2');
    expect((await round(10).stock('PIN', 10).plan()).messages()).toContain('P1/1 needed_earlier T+2');
    // Without W2 nothing leads from MAIN to W3, so W1 takes what W3 makes.
    const open = (await round(0).without('W2').stock('PIN', 10, 'SHOP').plan()).messages();
    expect(open).toContain('W3 needed_earlier T+2');
    expect(open).toContain('P1/1 not_needed');
  });

  it('a work order that makes into another place takes neither its own product nor what cannot come to wait for it last', async () => {
    const alone = await between(places('SHOP'), 'W1', 'MAIN', 'SHOP').plan();
    expect([alone.suggested(), alone.problems()]).toEqual([['order 10 PIN for T+2 on T'], []]);
    // W2 reworks in MAIN and has its material. Nothing is taken from SHOP, so it never waits for W1.
    const company = between(between(places('SHOP').stock('PIN', 10), 'W1', 'MAIN', 'SHOP'), 'W2', 'MAIN', 'MAIN', 10).purchase('P1', 'PIN', 10, { expected_on: T(30) });
    expect((await company.plan()).messages()).toEqual(['W2 needed_earlier T+2', 'P1/1 not_needed', 'W1 not_needed']);
  });

  it('EX-05-109: nobody waits for what is finished', async () => {
    const more = { start_on: T(2), due_on: T(4) };
    const company = pins().work('WA', 'PIN', 0, more, [['PIN', 10]]).work('WB', 'PIN', 10, more, [['PIN', 10]]).purchase('P1', 'PIN', 10, { expected_on: T(30) });
    const plan = await company.plan();
    expect([plan.suggested(), plan.messages()]).toEqual([[], ['WB needed_earlier T+2', 'P1/1 needed_earlier T+2']]);
  });

  it('nothing waits for a work order that has nothing left to make', async () => {
    // In EX-05-107 W3 has made its 10 and still needs what it takes. W2 cannot wait for it, so for W3 it is a supply like any other.
    const more = { product_warehouse: 'SHOP', start_on: T(2), due_on: T(4) };
    const company = between(places('SHOP').stock('PIN', 10, 'SHOP'), 'W2', 'SHOP', 'MAIN').work('W3', 'PIN', 0, more, [['PIN', 10]]).purchase('P1', 'PIN', 10, { expected_on: T(30) });
    expect((await company.plan()).messages()).toEqual(['W2 needed_earlier T+2', 'P1/1 not_needed']);
    // Nor through it: W1 takes from SHOP, into which only W3 would bring something out of MAIN.
    const through = between(between(places('SHOP', 'WEST'), 'W1', 'SHOP', 'WEST'), 'W2', 'WEST', 'MAIN').work('W3', 'PIN', 0, more, [['PIN', 10]]);
    const plan = await through.stock('PIN', 10, 'SHOP').stock('PIN', 10).purchase('P1', 'PIN', 10, { warehouse: 'WEST', expected_on: T(30) }).plan();
    expect(plan.messages()).toEqual(['W2 not_needed', 'W1 needed_earlier T+2', 'P1/1 not_needed']);
  });
});

describe('Rule 258: what a suggestion is for', () => {
  it('says the first five needs and how many there are beside them', async () => {
    const plan = await pins({ days_together: 30 }).needs([1, 10], [2, 11], [3, 12], [4, 13], [5, 14], [6, 15], [7, 16]).plan();
    expect(plan.suggested()).toEqual(['order 28 PIN for T+10 on T+5']);
    const [{ needs, more_needs }] = plan.plan.suggestions;
    expect(needs.map(({ kind, id, quantity, day }) => [kind, id, quantity / 1e5, day])).toEqual([1, 2, 3, 4, 5].map((n) => ['sales_order_line', `S${n}/1`, n, T(9 + n)]));
    expect(more_needs).toBe(2);
  });
});

describe('Rule 258: how much of a need a suggestion covers', () => {
  it('leaves out what comes from stock', async () => {
    const plan = await pins().stock('PIN', 4).needs([10, 10], [3, 10]).plan();
    expect(plan.plan.suggestions.map(({ quantity, needs }) => [quantity, ...needs.map((need) => need.quantity)].map((one) => one / 1e5))).toEqual([[9, 6, 3]]);
  });
});

describe('Rule 259: when it is ready', () => {
  it('names at most five items that it waits for, by code', async () => {
    const parts = ['F', 'E', 'D', 'C', 'B', 'A'];
    const company = parts.reduce((all, part) => all.add(part, 'buying', 1, { active: false }), pins()).add('BOX', 'making', 1).bill('BOX', parts.map((part) => [part, 1]));
    expect((await company.sales('S1', 'BOX', 1, { promised_on: T(9) }).plan()).ready()).toEqual(['BOX waits for A, B, C, D, E']);
  });

  it('work orders that need each other in a ring are never ready, and the first item of the ring says so', async () => {
    const company = pins().add('BOX', 'making', 2).bill('BOX', [['PIN', 1]]).add('LID', 'making', 3).bill('LID', [['PIN', 1]]);
    company.work('W2', 'BOX', 10, {}, [['LID', 5]]).work('W1', 'LID', 5, {}, [['BOX', 5]]).sales('S1', 'BOX', 5, { promised_on: T(10) });
    const plan = await company.plan();
    expect(plan.suggested()).toEqual([]);
    expect(plan.late()).toEqual(['5 BOX of S1/1, T+10, waits for BOX']);
    expect(plan.problems()).toEqual(['BOX waits_for_itself W1 W2']);
  });
});

describe('Rule 261: a draft that nobody has acted on', () => {
  it('EX-05-108: a draft for nothing', async () => {
    const work = (quantity: number) =>
      new Company('pins', { get_it_by: 'making', days_to_get_it: 12 }).bill('PIN', []).work('W1', 'PIN', quantity, { released: false, due_on: T(6) }).sales('S1', 'PIN', 4, { promised_on: T(30) }).plan();
    const [empty, full] = [await work(0), await work(4)];
    expect([empty.suggested(), empty.messages()]).toEqual([['make 4 PIN for T+30 on T+18'], []]);
    expect([full.suggested(), full.messages()]).toEqual([[], ['W1 too_early T+30']]);
  });

  it('is no forgotten draft while its own quantity is zero, but is one when it counts for nothing beside its request', async () => {
    const work = (quantity: number) => pins().work('W1', 'PIN', quantity, { released: false, due_on: T(2) }).plan();
    expect((await work(0)).messages()).toEqual([]);
    expect((await work(1)).messages()).toEqual(['W1 not_needed', 'W1 still_a_draft T-3']);
    const beside = pins().request('R1', 'PIN', 10, { needed_by: T(10) }).purchase('P1', 'PIN', 10, { confirmed: false, request_line: 'R1/1', expected_on: T(2) }).needs([10, 10]);
    expect((await beside.plan()).messages()).toEqual(['P1/1 still_a_draft T-3']);
  });
});

describe('Rule 261: days that have passed', () => {
  const said = async (company: Company) => (await company.plan()).plan.messages.map(({ kind, day, wanted_on, rests_on }) => [kind, day, wanted_on, rests_on.day, rests_on.wanted_on]);

  it.each([[5, T(-8)], [0, T(-3)]])('a draft expected on T−3 should have been ordered, with %i days to get it, on %s', async (days_to_get_it, on) => {
    const draft = pins({ days_to_get_it }).purchase('P1', 'PIN', 5, { confirmed: false, expected_on: T(-3), entered_on: T(-20) });
    expect(await said(draft)).toEqual([['not_needed', T(-3), null, T(-3), null], ['still_a_draft', T(-3), on, T(-3), on]]);
  });

  it('a draft is asked for from the day of its need if that is later, also when both have passed', async () => {
    const draft = (days_to_get_it: number, need: number) => pins({ days_to_get_it }).purchase('P1', 'PIN', 5, { confirmed: false, expected_on: T(-3), entered_on: T(-20) }).needs([5, need]);
    expect(await said(draft(8, -1))).toEqual([['still_a_draft', T(-3), T(-9), T(-3), T(-9)]]);
    expect(await said(draft(0, 0))).toEqual([]);
  });

  it('what was needed on T−3 is asked for by that day, and what has no day by today', async () => {
    const order = () => pins().purchase('P1', 'PIN', 5, { expected_on: T(4) });
    expect(await said(order().needs([5, -3]))).toEqual([['needed_earlier', T(4), T(-3), T(4), T(-3)]]);
    expect(await said(order().sales('S1', 'PIN', 5))).toEqual([['needed_earlier', T(4), T(), T(4), null]]);
    // Both lines count as needed today, and the first of them is needed since T−3, also when the order was placed for the second.
    const two = pins().sales('S1', 'PIN', 2, { promised_on: T(-3) }).sales('S1', 'PIN', 3, { promised_on: T(-1) }).purchase('P1', 'PIN', 5, { expected_on: T(4), for_sales_order_line: 'S1/2' });
    expect(await said(two)).toEqual([['needed_earlier', T(4), T(-3), T(4), T(-3)]]);
    // BOX should have been started on T−4. It is started today, or tomorrow if nobody does anything, and for a minimum it is the same with a day to come.
    const box = (more = {}) => order().add('BOX', 'making', 1, more).bill('BOX', [['PIN', 5]]);
    expect(await said(box().sales('S1', 'BOX', 1, { promised_on: T(-3) }))).toEqual([['needed_earlier', T(4), T(), T(4), null]]);
    // Promised for T+1 it is started today as well, but that comes from the promise.
    expect(await said(box().sales('S1', 'BOX', 1, { promised_on: T(1) }))).toEqual([['needed_earlier', T(4), T(), T(4), T()]]);
    const late = box({ minimum: 1, smallest_order: 2 }).purchase('P2', 'PIN', 5, { expected_on: T(8) }).sales('S1', 'BOX', 1, { promised_on: T(30) });
    expect(await said(late)).toEqual([['needed_earlier', T(8), T(5), T(8), null]]);
  });
});

describe('Rule 262: how large a plan can get', () => {
  const days = (many: number) => {
    const input = pins({ days_to_get_it: 0 }).asInput();
    const line = { order_number: 'S1', item: 'PIN', warehouse: 'MAIN', open: 1e5, reserved: 0, wanted_on: null };
    return { ...input, sales_order_lines: Array.from({ length: many }, (_, i) => ({ ...line, id: `S1/${i}`, line_number: i, promised_on: T(i) })) };
  };

  it('more than 50,000 suggestions are refused', async () => {
    expect((await calculate(days(50_000))).suggestions).toHaveLength(50_000);
    expect(await answered(days(50_001))).toEqual({ refused: ['too_many_suggestions', { most: '50000' }] });
  });

  // Each takes what another makes, as nothing else is there, so all of them come in pairs that wait for each other. Were every order compared with every other, this would take several times as long as it may.
  it.each([['one place', 'MAIN'], ['two places', 'SHOP']])('32,000 reworks of one item in %s are planned within seconds, with pauses in between', async (_, other) => {
    const company = pins().warehouse('SHOP', 'by_itself');
    const orders = Array.from({ length: 32_000 }, (_, i) => `W${String(i).padStart(5, '0')}`);
    for (const [i, order] of orders.entries()) {
      const [from, to] = i % 2 ? [other, 'MAIN'] : ['MAIN', other];
      company.work(order, 'PIN', 10, { product_warehouse: to, start_on: T(2), due_on: T(4) }, [['PIN', 10, 0, from]]);
    }
    let pauses = 0;
    const plan = await calculate(company.asInput(), async () => void pauses++);
    expect(plan.suggestions).toEqual([]);
    expect(plan.messages.map(({ id, kind, wanted_on }) => `${id} ${kind} ${wanted_on}`).sort()).toEqual(orders.map((order) => `${order} needed_earlier ${T(2)}`));
    expect(plan.items.flatMap(({ problems }) => problems.flatMap(({ reason, work_orders }) => work_orders.map((order) => `${order} ${reason}`))).sort()).toEqual(orders.map((order) => `${order} waits_for_itself`));
    expect(pauses).toBeGreaterThan(500);
  }, 10_000);

  // More than a function can be called with: 65,534 values in the sandbox and some 125,000 in Node, where this runs.
  const MANY = 130_000;
  const orders = Array.from({ length: MANY }, (_, i) => `W${String(i).padStart(6, '0')}`);
  const soon = { start_on: T(2), due_on: T(4) };

  it('130,000 work orders in one ring are all named', async () => {
    // The first takes what all the others make, and each of them takes from the first.
    const company = pins();
    for (const [i, order] of orders.entries()) company.work(order, 'PIN', i ? 1 : MANY, soon, [['PIN', i ? 1 : MANY - 1]]);
    const { items } = await calculate(company.asInput());
    expect(items.flatMap(({ item, problems }) => problems.map(({ reason, work_orders }) => [item, reason, work_orders.length]))).toEqual([['PIN', 'waits_for_itself', MANY]]);
    expect(items[0].problems[0].work_orders).toEqual(orders);
  });

  it('what takes from 130,000 work orders that are never ready is never ready either', async () => {
    // They come in pairs, each made for the other. Of the 2 that each makes one goes into the BOX of W.
    const company = pins().add('BOX', 'making', 1);
    for (const [i, order] of orders.entries()) company.work(order, 'PIN', 2, { ...soon, for_material: `${orders[i % 2 ? i - 1 : i + 1]}/1` }, [['PIN', 1]]);
    company.work('W', 'BOX', 1, { start_on: T(9), due_on: T(10) }, [['PIN', MANY]]).sales('S1', 'BOX', 1, { promised_on: T(10) });
    expect((await company.plan()).late()).toEqual(['1 BOX of S1/1, T+10, waits for PIN']);
  });
});

describe('The text of the calculation', () => {
  it('leaves every other name to the body', () => {
    expect(new Function(`const whole = 1, fromWhole = 2, plannedOf = 3, calculation = 4;\n${CALCULATE}\nreturn typeof calculate;`)()).toBe('function');
  });

  it('gives the turn back between its slices, and plans the same', async () => {
    const company = pins();
    for (let day = 5; day < 2005; day++) company.sales(`S${String(day).padStart(4, '0')}`, 'PIN', 1, { promised_on: T(day) });
    const input = company.asInput();
    let pauses = 0;
    const plan = await calculate(input, async () => void pauses++);
    expect(pauses).toBeGreaterThan(3);
    expect(plan).toEqual(await calculate(input));
    expect(plan.suggestions).toHaveLength(2000);
  });
});
