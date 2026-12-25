import { describe, expect, it } from 'vitest';
import { CALCULATE } from '../../src/planning/calculate';
import { calculate, Company, T } from './company';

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
    // The minimum of BOX is needed on T+7: one day for itself and, below it, five for PIN and one for LID. So LID and its PIN are needed for it from T+6 and T+5.
    const company = pins().add('LID', 'making', 1).bill('LID', [['PIN', 1]]).add('BOX', 'making', 1, { minimum: 5 }).bill('BOX', [['LID', 1]]);
    const plan = await company.stock('PIN', 5).sales('S1', 'PIN', 5, { promised_on: T(5) }).plan();
    expect(plan.suggested()).toEqual(['make 5 BOX for T+7 on T+6', 'make 5 LID for T+6 on T+5', 'order 5 PIN for T+5 on T']);
    expect(plan.plan.suggestions.map((one) => one.minimum_only)).toEqual([true, true, true]);
    expect(plan.late()).toEqual([]);
  });
});

describe('Rule 255: drafts for a request', () => {
  const draft = { confirmed: false, request_line: 'R1/1', expected_on: T(10) };
  const company = () => pins().warehouse('YARD', 'not_at_all').sales('S1', 'PIN', 20, { promised_on: T(10) });

  it('takes the draft off its request line when that is in the plan', async () => {
    const plan = await company().request('R1', 'PIN', 10, { needed_by: T(10) }).purchase('P1', 'PIN', 10, draft).plan();
    expect(plan.suggested()).toEqual(['order 10 PIN for T+10 on T+5']);
  });

  it.each([null, 'YARD'])('counts the draft in full when the plan leaves out its request line, in warehouse %s', async (warehouse) => {
    const plan = await company().request('R1', 'PIN', 10, { warehouse, needed_by: T(10) }).purchase('P1', 'PIN', 10, draft).plan();
    expect(plan.suggested()).toEqual(['order 10 PIN for T+10 on T+5']);
    expect(plan.messages()).toEqual([]);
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

describe('Rule 259: when it is ready', () => {
  it('names at most five items that it waits for, by code', async () => {
    const parts = ['F', 'E', 'D', 'C', 'B', 'A'];
    const company = parts.reduce((all, part) => all.add(part, 'buying', 1, { active: false }), pins()).add('BOX', 'making', 1).bill('BOX', parts.map((part) => [part, 1]));
    expect((await company.sales('S1', 'BOX', 1, { promised_on: T(9) }).plan()).ready()).toEqual(['BOX waits for A, B, C, D, E']);
  });

  it('work orders that need each other in a ring are never ready, and one of their products says so', async () => {
    const company = pins().add('BOX', 'making', 2).bill('BOX', [['PIN', 1]]).add('LID', 'making', 3).bill('LID', [['PIN', 1]]);
    company.work('W2', 'BOX', 10, {}, [['LID', 5]]).work('W1', 'LID', 5, {}, [['BOX', 5]]).sales('S1', 'BOX', 5, { promised_on: T(10) });
    const plan = await company.plan();
    expect(plan.suggested()).toEqual([]);
    expect(plan.late()).toEqual(['5 BOX of S1/1, T+10, waits for BOX, LID']);
    expect(plan.problems()).toEqual(['BOX waits_for_itself W1 W2']);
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
