import { describe, expect, it } from 'vitest';
import { Company, T } from './company';

/** The examples of docs/stages/05/examples.md that need no more than the calculation, by their numbers. A run, a draft or a screen that an example also names is not here. */

const pins = (pin: ConstructorParameters<typeof Company>[1] = {}) => new Company('pins', pin);
const FIRST = [
  'order 20 BOARD for T+15 on T+8',
  'make 26 DESK for T+20 on T+18',
  'order 2.5 GLUE for T+18 on T+14',
  'order 100 LEG for T+18 on T+8',
  'order 200 SCREW for T+18 on T+13',
  'make 16 TOP for T+18 on T+15',
];
const without = (list: string[], ...items: string[]) => list.filter((one) => !items.some((item) => one.includes(` ${item} `)));

describe('Working out the plan', () => {
  it('EX-05-01: all levels at once', async () => {
    const plan = await Company.first().plan();
    expect(plan.suggested()).toEqual(FIRST);
    expect(plan.messages()).toEqual([]);
    expect(plan.late()).toEqual([]);
    expect(plan.problems()).toEqual([]);
    expect(plan.cover()).toEqual({ DESK: 0, TOP: 0, LEG: 36, SCREW: 163, GLUE: 2.2, BOARD: 3 });
  });

  it('EX-05-02: two orders share what is there', async () => {
    const plan = await Company.first().sales('S2', 'DESK', 10, { promised_on: T(12) }).plan();
    expect(plan.suggested()).toEqual([
      'order 40 BOARD for T+15 on T+8',
      'make 10 DESK for T+12 on T+10',
      'make 26 DESK for T+20 on T+18',
      'order 2.5 GLUE for T+18 on T+14',
      'order 150 LEG for T+18 on T+8',
      'order 400 SCREW for T+18 on T+13',
      'make 26 TOP for T+18 on T+15',
    ]);
  });

  it('EX-05-03: it cannot be there in time', async () => {
    const plan = await new Company('desks').sales('S1', 'DESK', 10, { promised_on: T(6) }).plan();
    expect(plan.suggested()).toEqual([
      'order 20 BOARD for T+1 on T',
      'make 10 DESK for T+6 on T+4',
      'order 2.5 GLUE for T+4 on T',
      'order 50 LEG for T+4 on T',
      'order 400 SCREW for T+4 on T',
      'make 10 TOP for T+4 on T+1',
    ]);
    expect(plan.ready()).toEqual([
      'BOARD ready T+7, late by 6',
      'DESK ready T+12, late by 6',
      'GLUE ready T+4',
      'LEG ready T+10, late by 6',
      'SCREW ready T+5, late by 1',
      'TOP ready T+10, late by 6',
    ]);
    expect(plan.late()).toEqual(['10 DESK of S1/1, T+6, possible T+12']);
  });

  it('EX-05-04: one for one', async () => {
    const plan = await pins().needs([4, 10], [3, 12], [2, 12], [5, 30]).plan();
    expect(plan.suggested()).toEqual(['order 4 PIN for T+10 on T+5', 'order 5 PIN for T+12 on T+7', 'order 5 PIN for T+30 on T+25']);
  });

  it('EX-05-05: seven days together', async () => {
    const plan = await pins({ days_together: 7 }).needs([4, 10], [3, 12], [2, 17], [6, 18], [5, 30]).plan();
    expect(plan.suggested()).toEqual(['order 9 PIN for T+10 on T+5', 'order 6 PIN for T+18 on T+13', 'order 5 PIN for T+30 on T+25']);
  });

  it('EX-05-06: smallest order and multiples', async () => {
    const both = { smallest_order: 25, in_multiples_of: 12 };
    const plan = await pins(both).needs([4, 10], [40, 20]).plan();
    expect(plan.suggested()).toEqual(['order 36 PIN for T+10 on T+5', 'order 36 PIN for T+20 on T+15']);
    expect(plan.cover()).toEqual({ PIN: 28 });
    expect((await pins(both).needs([40, 10]).plan()).suggested()).toEqual(['order 48 PIN for T+10 on T+5']);
  });

  it('EX-05-07: the minimum', async () => {
    const pin = () => pins({ minimum: 20 });
    expect((await pin().stock('PIN', 30).needs([25, 10]).plan()).suggested()).toEqual(['order 15 PIN for T+10 on T+5']);
    const reserved = await pin().stock('PIN', 30).sales('S1', 'PIN', 25, { promised_on: T(10), reserved: 25 }).plan();
    expect(reserved.suggested()).toEqual(['order 15 PIN for T+5 on T']);
    const without_need = await pin().stock('PIN', 12).plan();
    expect(without_need.suggested()).toEqual(['order 8 PIN for T+5 on T']);
    expect(without_need.ready()).toEqual(['PIN ready T+5']);
    const coming = await pin().purchase('P1', 'PIN', 20, { expected_on: T(9) }).plan();
    expect([coming.suggested(), coming.messages()]).toEqual([[], []]);
  });

  it('EX-05-08: of a reorder level', async () => {
    expect((await pins({ minimum: 20 }).plan()).suggested()).toEqual(['order 20 PIN for T+5 on T']);
  });

  it('EX-05-09: an item planned by level', async () => {
    expect((await Company.first().byLevel('SCREW').plan()).suggested()).toEqual(without(FIRST, 'SCREW'));
  });

  it('EX-05-10: a made item without a bill', async () => {
    const plan = await Company.first().bill('TOP', undefined).plan();
    expect(plan.suggested()).toEqual(without(FIRST, 'TOP', 'BOARD'));
    expect(plan.problems()).toEqual(['TOP no_active_bill']);
    expect(plan.ready()).toContain('DESK waits for TOP');
    expect(plan.late()).toEqual(['30 DESK of S1/1, T+20, waits for TOP']);
  });

  it('EX-05-11: made from each other', async () => {
    const ring = () => Company.first().change('BOARD', { get_it_by: 'making' });
    const plan = await ring().bill('BOARD', [['TOP', 1]]).plan();
    expect(plan.suggested()).toEqual(without(FIRST, 'TOP', 'BOARD'));
    expect(plan.problems()).toEqual(['BOARD made_from_itself', 'BOARD misses_need_of TOP', 'TOP made_from_itself', 'TOP misses_need_of BOARD']);
    expect(plan.late()).toEqual(['30 DESK of S1/1, T+20, waits for TOP']);
    const with_glue = await ring().bill('BOARD', [['TOP', 1], ['GLUE', 1]]).plan();
    expect(with_glue.suggested()).toEqual(without(FIRST, 'TOP', 'BOARD'));
    expect(with_glue.problems()).toContain('GLUE misses_need_of BOARD');
  });

  it('EX-05-12: several warehouses, one place', async () => {
    const company = () =>
      pins().warehouse('RETURNS', 'not_at_all').stock('PIN', 5).stock('PIN', 7, 'SHOP').stock('PIN', 100, 'RETURNS').sales('S1', 'PIN', 20, { warehouse: 'SHOP', promised_on: T(10) });
    expect((await company().warehouse('SHOP', 'with_main').plan()).suggested()).toEqual(['order 8 PIN for T+10 on T+5']);
    expect((await company().warehouse('SHOP', 'by_itself').plan()).suggested()).toEqual(['order 13 PIN for T+10 on T+5 in SHOP']);
    const third = company().warehouse('SHOP', 'by_itself').warehouse('BARN', 'with_another', { planned_with: 'SHOP' }).stock('PIN', 1, 'BARN');
    expect((await third.plan()).suggested()).toEqual(['order 12 PIN for T+10 on T+5 in SHOP']);
  });

  it('EX-05-13: more reserved than there is', async () => {
    const plan = await pins().stock('PIN', 6).sales('S1', 'PIN', 10, { promised_on: T(20), reserved: 10 }).plan();
    expect(plan.suggested()).toEqual(['order 4 PIN for T+20 on T+15']);
  });

  it('EX-05-14: dates that are missing or past', async () => {
    const company = () => pins().sales('S1', 'PIN', 3, { promised_on: T(-4) }).sales('S2', 'PIN', 2, { wanted_on: T(8) }).sales('S3', 'PIN', 1).purchase('P1', 'PIN', 2, { expected_on: T(-1), order_date: T(-10) });
    const plan = await company().plan();
    expect(plan.suggested()).toEqual(['order 2 PIN for T on T', 'order 2 PIN for T+8 on T+3']);
    expect(plan.ready()).toEqual(['PIN ready T+5, late by 5', 'PIN ready T+8']);
    expect(plan.late()).toEqual(['3 PIN of S1/1, T-4, possible T+5', '1 PIN of S3/1, T, possible T+5']);
    expect((await company().stock('PIN', 10).plan()).late()).toEqual(['3 PIN of S1/1, T-4, possible T']);
  });
});

describe('What is on order', () => {
  const coming = (quantity: number, pin = {}) => pins(pin).purchase('P1', 'PIN', quantity, { expected_on: T(15) });

  it('EX-05-15: needed earlier', async () => {
    const plan = await coming(20).needs([20, 10]).plan();
    expect(plan.suggested()).toEqual([]);
    expect(plan.messages()).toEqual(['P1/1 needed_earlier T+10']);
    expect(plan.late()).toEqual(['20 PIN of S1/1, T+10, possible T+15']);
  });

  it('EX-05-16: too early', async () => {
    expect((await coming(20).needs([20, 30]).plan()).messages()).toEqual(['P1/1 too_early T+30']);
    expect((await coming(20).needs([20, 22]).plan()).messages()).toEqual([]);
  });

  it('EX-05-17: less needed, not needed', async () => {
    expect((await coming(40, { in_multiples_of: 10 }).needs([23, 20]).plan()).messages()).toEqual(['P1/1 less_needed 30']);
    expect((await coming(40, { in_multiples_of: 10 }).needs([23, 20]).stock('PIN', 50).plan()).messages()).toEqual(['P1/1 not_needed']);
  });

  it('EX-05-18: two messages for one line', async () => {
    expect((await coming(30).stock('PIN', 5).needs([20, 10], [10, 20]).plan()).messages()).toEqual(['P1/1 needed_earlier T+10', 'P1/1 less_needed 25']);
  });

  it('EX-05-19: bought for somebody', async () => {
    const plan = await pins().needs([10, 20], [4, 10]).purchase('P1', 'PIN', 12, { expected_on: T(8), for_sales_order_line: 'S1/1' }).plan();
    expect(plan.suggested()).toEqual(['order 2 PIN for T+10 on T+5']);
    expect(plan.messages()).toEqual([]);
  });

  it('EX-05-20: drafts count', async () => {
    const plan = await Company.first().purchase('P1', 'LEG', 50, { confirmed: false, expected_on: T(15) }).request('R1', 'LEG', 60, { submitted: false, needed_by: T(15) }).plan();
    expect(plan.suggested()).toEqual(without(FIRST, 'LEG'));
    expect(plan.messages()).toEqual(['R1/1 less_needed 50']);
  });
});

describe('The next run, and planning an item again', () => {
  it('EX-05-21: nothing is new', async () => {
    expect((await Company.first().plan()).plan).toEqual((await Company.first().plan()).plan);
  });

  /** EX-05-24: what is there when the drafts have been made. */
  const accepted = () =>
    Company.first()
      .work('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20) })
      .purchase('P1', 'LEG', 100, { confirmed: false, expected_on: T(18) })
      .purchase('P1', 'BOARD', 20, { confirmed: false, expected_on: T(15) });

  it('EX-05-24: from a suggestion to a draft', async () => {
    const plan = await accepted().plan();
    expect(plan.suggested()).toEqual(without(FIRST, 'DESK', 'LEG', 'BOARD'));
    expect(plan.messages()).toEqual([]);
  });

  it('EX-05-25: a late one', async () => {
    const company = () => new Company('desks').sales('S1', 'DESK', 10, { promised_on: T(6) });
    const plan = await company().purchase('P1', 'LEG', 50, { confirmed: false, expected_on: T(10) }).plan();
    expect(plan.messages()).toEqual(['P1/1 needed_earlier T+4']);
    expect(plan.suggested()).toEqual(without((await company().plan()).suggested(), 'LEG'));
  });

  it('EX-05-26: less is needed by now', async () => {
    const legs = (found: number) => Company.first().stock('LEG', found).again(['LEG'], ['DESK', 26, 18]);
    expect(await legs(7)).toEqual(['order 100 LEG for T+18 on T+8']);
    expect(await legs(14)).toEqual(['order 50 LEG for T+18 on T+8']);
    const found = await Company.first().stock('LEG', 7).plan();
    expect(found.cover().LEG).toBe(43);
    expect((await Company.first().stock('LEG', 7).plan({ only: ['LEG'], standing: [{ item: 'DESK', place: 'MAIN', quantity: 26e5, start_on: T(18), minimum_only: false }] })).plan.items[0].cover_without_suggestions).toBe(-57e5);
  });

  it('EX-05-28: ordered by hand meanwhile', async () => {
    expect(await Company.first().purchase('P1', 'LEG', 100, { expected_on: T(15) }).again(['LEG'], ['DESK', 26, 18])).toEqual([]);
  });

  it('EX-05-30: the same quantity, another need', async () => {
    const company = () => pins({ minimum: 10, in_multiples_of: 50 }).needs([50, 40]);
    const first = await company().plan();
    expect(first.suggested()).toEqual(['order 50 PIN for T+5 on T', 'order 50 PIN for T+40 on T+35']);
    expect(first.plan.suggestions.map((one) => one.opened_by_minimum)).toEqual([true, false]);
    const found = await company().stock('PIN', 10).plan({ only: ['PIN'] });
    expect(found.suggested()).toEqual(['order 50 PIN for T+40 on T+35']);
    expect(found.plan.suggestions[0].opened_by_minimum).toBe(false);

    const overdue = () => pins({ in_multiples_of: 10 }).sales('S1', 'PIN', 3, { promised_on: T(-4) });
    expect((await overdue().plan()).suggested()).toEqual(['order 10 PIN for T on T']);
    expect((await overdue().stock('PIN', 2).today(T(1)).plan({ only: ['PIN'] })).suggested()).toEqual(['order 10 PIN for T on T']); // both days counted from T+1
    expect(await pins({ minimum: 20 }).stock('PIN', 12).again(['PIN'])).toEqual(['order 8 PIN for T+5 on T']);
  });
});

describe('More on planning', () => {
  const minimumOfDesks = () => new Company('desks').minimum('DESK', 5);

  it('EX-05-61: a minimum never makes anything late', async () => {
    const plan = await minimumOfDesks().plan();
    expect(plan.suggested()).toEqual([
      'order 10 BOARD for T+7 on T',
      'make 5 DESK for T+12 on T+10',
      'order 2.5 GLUE for T+10 on T+6',
      'order 50 LEG for T+10 on T',
      'order 200 SCREW for T+5 on T',
      'make 5 TOP for T+10 on T+7',
    ]);
    expect(plan.plan.suggestions.map(({ late_by, minimum_only, opened_by_minimum }) => [late_by, minimum_only, opened_by_minimum])).toEqual(Array(6).fill([null, true, true]));
  });

  it('EX-05-63: one order instead of two', async () => {
    const plan = await pins({ days_to_get_it: 10, smallest_order: 250, minimum: 100 }).needs([168, 4]).plan();
    expect(plan.suggested()).toEqual(['order 268 PIN for T+4 on T']);
    expect(plan.ready()).toEqual(['PIN ready T+10, late by 6']);
  });

  it('EX-05-64: what is too much lasts longer than the days together', async () => {
    const plan = await pins({ days_together: 7, in_multiples_of: 10 }).needs([4, 10], [3, 12], [9, 20]).plan();
    expect(plan.suggested()).toEqual(['order 10 PIN for T+10 on T+5', 'order 10 PIN for T+20 on T+15']);
    expect(plan.cover()).toEqual({ PIN: 4 });
  });

  it('EX-05-65: a forgotten draft', async () => {
    const on = (day: number) =>
      Company.first()
        .work('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20) })
        .purchase('P1', 'LEG', 100, { confirmed: false, expected_on: T(18) })
        .purchase('P1', 'BOARD', 20, { confirmed: false, expected_on: T(15) })
        .today(T(day))
        .plan();
    expect((await on(9)).messages()).toEqual(['P1/2 still_a_draft T-1', 'P1/1 still_a_draft T-1']); // T+8, seen from T+9
    expect((await on(8)).messages()).toEqual([]);
  });

  it('EX-05-66: a draft without a date', async () => {
    const draft = (needed: number, today: number) => pins().request('R1', 'PIN', 60, { submitted: false, entered_on: T(-2) }).needs([60, needed]).today(T(today)).plan();
    for (const today of [0, 1]) {
      const plan = await draft(4, today);
      expect(plan.plan.messages.map(({ kind, day, wanted_on }) => [kind, day, wanted_on])).toEqual([['still_a_draft', T(3), T(-1)]]);
    }
    expect((await draft(20, 0)).messages()).toEqual(['R1/1 too_early T+20']);
  });

  it('EX-05-67: seen', async () => {
    const early = async (needed: number, today = 0) => (await pins().purchase('P1', 'PIN', 20, { expected_on: T(15) }).needs([20, needed]).today(T(today)).plan()).plan.messages;
    expect((await early(30, 1))[0].rests_on).toEqual((await early(30))[0].rests_on);
    expect((await early(40)).map(({ wanted_on, rests_on }) => [wanted_on, rests_on])).toEqual([[T(40), { day: T(15), wanted_on: T(40) }]]);
  });

  it('EX-05-68: a little less', async () => {
    const needed = async (quantity: number) => (await pins().purchase('P1', 'PIN', 100, { expected_on: T(15) }).needs([quantity, 15]).plan()).messages();
    expect(await needed(97)).toEqual([]);
    expect(await needed(90)).toEqual(['P1/1 less_needed 90']);
  });

  it('EX-05-69: a work order that is half done', async () => {
    const plan = await new Company('desks')
      .work('W1', 'DESK', 6, { start_on: T(2), due_on: T(8) }, [['TOP', 6], ['LEG', 24], ['SCREW', 100]])
      .sales('S1', 'DESK', 6, { promised_on: T(8) })
      .plan();
    expect(plan.suggested()).toEqual(['order 20 BOARD for T on T', 'order 50 LEG for T+2 on T', 'order 200 SCREW for T+2 on T', 'make 6 TOP for T+2 on T']);
    expect(plan.ready()).toEqual(['BOARD ready T+7, late by 7', 'LEG ready T+10, late by 8', 'SCREW ready T+5, late by 3', 'TOP ready T+10, late by 8']);
    expect(plan.late()).toEqual(['6 DESK of S1/1, T+8, possible T+16']);
  });

  it('EX-05-70: a work order entered by hand', async () => {
    const plan = await Company.first().work('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20), for_sales_order_line: 'S1/1' }).plan();
    expect(plan.suggested()).toEqual(without(FIRST, 'DESK'));
  });

  it('EX-05-72: two levels, one place', async () => {
    const company = pins().warehouse('SHOP', 'with_main').minimum('PIN', 10).minimum('PIN', 5, 'SHOP').stock('PIN', 4).stock('PIN', 8, 'SHOP');
    expect((await company.plan()).suggested()).toEqual(['order 3 PIN for T+5 on T']);
  });

  it('EX-05-73: a draft that goes beyond its request', async () => {
    const draft = (quantity: number) => pins().purchase('P1', 'PIN', quantity, { confirmed: false, request_line: 'R1/1', expected_on: T(10) }).needs([15, 10]);
    const both = await draft(15).request('R1', 'PIN', 10, { needed_by: T(10) }).plan();
    expect([both.suggested(), both.messages(), both.cover()]).toEqual([[], [], { PIN: 0 }]);
    const closed = await draft(15).plan();
    expect([closed.suggested(), closed.messages(), closed.cover()]).toEqual([[], [], { PIN: 0 }]);
    const nothing = await draft(10).request('R1', 'PIN', 10, { needed_by: T(10) }).plan();
    expect(nothing.messages()).toEqual([]);
    expect(nothing.suggested()).toEqual(['order 5 PIN for T+10 on T+5']);
  });

  it('EX-05-75: a deleted draft', async () => {
    const plan = await Company.first()
      .work('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20) })
      .purchase('P2', 'SCREW', 200, { confirmed: false, expected_on: T(18) })
      .plan();
    expect(plan.suggested()).toEqual(without(FIRST, 'DESK', 'SCREW'));
  });

  it('EX-05-76: a minimum hurries nobody', async () => {
    const legs = (company: Company) => company.purchase('P1', 'LEG', 50, { expected_on: T(30) });
    const plan = await legs(minimumOfDesks()).plan();
    expect(plan.suggested()).toContain('make 5 DESK for T+12 on T+10');
    expect(plan.ready()).toContain('DESK ready T+32');
    expect(plan.messages()).toEqual([]);

    const made = await legs(minimumOfDesks()).work('W1', 'DESK', 5, { released: false, start_on: T(10), due_on: T(12) }).plan();
    expect([made.messages(), made.late(), made.plan.suggestions.filter(({ late_by }) => late_by !== null)]).toEqual([[], [], []]);

    const customer = await legs(new Company('desks')).sales('S1', 'DESK', 5, { promised_on: T(12) }).plan();
    expect(customer.ready()).toContain('DESK ready T+32, late by 20');
    expect(customer.messages()).toEqual(['P1/1 needed_earlier T+10']);

    const more = await legs(minimumOfDesks().change('DESK', { smallest_order: 10 })).sales('S1', 'DESK', 5, { promised_on: T(60) }).plan();
    expect(more.suggested()).toContain('make 10 DESK for T+12 on T+10');
    expect(more.ready()).toContain('DESK ready T+32, late by 20');
    expect(more.messages()).toEqual(['P1/1 needed_earlier T+10']);
    expect(more.late()).toEqual([]);
  });

  it('EX-05-77: the other one was cancelled', async () => {
    const left = await pins().needs([4, 10], [3, 12], [2, 12], [5, 30]).without('S4').again(['PIN']);
    expect(left).toEqual(['order 4 PIN for T+10 on T+5', 'order 5 PIN for T+12 on T+7']);
    const other = await pins().needs([4, 10], [3, 12], [2, 12], [5, 30]).without('S1').again(['PIN']);
    expect(other).toEqual(['order 5 PIN for T+12 on T+7', 'order 5 PIN for T+30 on T+25']);
  });

  it('EX-05-79: a minimum that serves a customer too', async () => {
    const plan = await pins({ minimum: 10, in_multiples_of: 50 }).needs([30, 10]).plan();
    expect(plan.suggested()).toEqual(['order 50 PIN for T+5 on T']);
    expect(plan.plan.suggestions[0]).toMatchObject({
      minimum_only: false,
      opened_by_minimum: true,
      needs: [{ kind: 'minimum', id: null, quantity: 10e5, day: T(5) }, { kind: 'sales_order_line', id: 'S1/1', quantity: 30e5, day: T(10) }],
      more_needs: 0,
    });
  });

  it('EX-05-80: two levels in one press', async () => {
    const desks = (found: number) => Company.first().stock('DESK', found);
    expect(await desks(4).again(['DESK'])).toEqual(['make 22 DESK for T+20 on T+18']);
    expect(await desks(4).again(['TOP'], ['DESK', 26, 18])).toEqual(['make 16 TOP for T+18 on T+15']);
    const tops = () => Company.first().stock('TOP', 12);
    expect(await tops().again(['DESK'])).toEqual(['make 26 DESK for T+20 on T+18']);
    // The 26 desks are a draft by now.
    expect(await tops().work('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20) }).again(['TOP'])).toEqual(['make 4 TOP for T+18 on T+15']);
  });
});
