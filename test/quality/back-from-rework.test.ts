import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ALL_ON_SHELVES } from '../shelves/all-on-shelves';
import { UNITS } from '../fixtures/stock-company';
import { chooseDollars, MONEY_RECORDS } from '../money/accounts-office';
import { openReworkRoom } from './rework-room';

// The end of rule 214 of docs/stages/06-quality/design.md: what *Rework* gave out and the workshop brings back is held again. With rules 113 and 120 of docs/stages/04/design.md.
describe('Goods of a rework that come back', () => {
  let room: Awaited<ReturnType<typeof openReworkRoom>>;
  beforeAll(async () => {
    room = await openReworkRoom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
    await room.workAddsUp();
    await room.reworkAddsUp();
  });

  const refused = (code: string, ...says: string[]) => ({ code, message: expect.stringMatching(new RegExp(says.join('.*') || '.')) });
  const stays = (...says: string[]) => ({ ok: false, status: 409, message: expect.stringMatching(new RegExp(says.join('.*'))) });
  /** MAIN has so many, and so many of them are put aside. Answers the hold and its number. */
  const aside = async (item: string, quantity: number, held: number, { batch, warehouse = 'MAIN' }: { batch?: string; warehouse?: string } = {}) => {
    if (quantity) await room.receive(warehouse, [{ item, quantity, ...(batch ? { batch } : {}) }], { reason: 'opening_stock' });
    const { ok, message, data } = await room.hold(item, held, { batch, warehouse });
    expect(ok, message).toBe(true);
    return { id: data.id as string, number: data.hold_number as string };
  };
  const posted = async (issue: string) => {
    const answer = await room.issues.post(issue);
    expect(answer.code, answer.message).toBeUndefined();
    return issue;
  };
  /** *Rework*, posted. Answers the issue. */
  const reworked = async (...asked: Parameters<typeof room.rework>) => {
    const { ok, message, data } = await room.rework(...asked);
    expect(ok, message).toBe(true);
    return posted(data.id);
  };
  const reversed = async (issue: string) => {
    const answer = await room.issues.reverse(issue);
    expect(answer.code, answer.message).toBeUndefined();
  };
  const number = async (issue: string) => (await room.issues.issue(issue)).issue_number as string;
  /** *Return* on the order. Answers the drafts, which are one or more. */
  const returned = async (order: string) => {
    const answer = await room.issues.returnMaterials(order);
    expect(answer.code, answer.message).toBeUndefined();
    const numbers = (answer.issues as string).split(', ');
    return (await room.rows('erp_material_issue', { work_order: order })).filter(({ issue_number }) => numbers.includes(issue_number)).map(({ id }) => id as string);
  };
  /** The lines of a draft or a document: the hold, and how many. */
  const linesOf = async (issue: string) => (await room.issues.lines(issue)).map(({ hold, quantity }) => [hold, Number(quantity)]);
  const editLine = (id: string, values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${id}`, values);
  /** Lowers the lines one after the other. Zero deletes one. */
  const lowered = async (issue: string, ...to: number[]) => {
    const lines = await room.issues.lines(issue);
    for (const [i, quantity] of to.entries()) {
      const { ok, message } = quantity ? await editLine(lines[i].id, { quantity }) : await room.call('clerk', 'DELETE', `/data/erp_material_issue_line/${lines[i].id}`);
      expect(ok, message).toBe(true);
    }
    return issue;
  };
  const stock = async (item: string, warehouse = 'MAIN', batch?: string) => {
    const { on_hand, held, usable } = await room.at(item, warehouse, batch);
    return [on_hand, held, usable];
  };
  const used = async (order: string, line = 1) => room.issues.numbersAt(order, line, 'used', 'still_needed');
  /** The decisions of a hold in the order they were made: how many, or that it is taken back. */
  const decisions = async (hold: string) => (await room.decisionsOn(hold)).map(({ quantity, taken_back }) => (taken_back ? 'taken back' : quantity));
  const left = async (hold: string) => (await room.heldAs(hold)).left;

  describe('back from the workshop (EX-06-193)', () => {
    let hold: { id: string; number: string };
    let order: { id: string; number: string };
    let issue: string;
    /** On hand, held, usable, used, still needed, the decision and what is left on the hold. */
    const now = async () => [...(await stock('LEG')), ...(await used(order.id)), ...(await decisions(hold.id)), await left(hold.id)];
    beforeEach(async () => {
      hold = await aside('LEG', 10, 4);
      order = await room.work(1, [['LEG', 6]]);
      await reworked(hold.id, order.id, 4);
      expect(await now()).toEqual([6, 0, 6, 4, 2, 4, 0]);
      issue = (await room.issues.issueMaterials(order.id)).id;
      expect(await linesOf(issue)).toEqual([[null, 2]]);
      await posted(issue);
      expect(await now()).toEqual([4, 0, 4, 6, 0, 4, 0]);
    });
    /** *Return*, lowered to so many of the hold and so many without. */
    const back = async (ofHold: number, others: number) => {
      const [draft, ...more] = await returned(order.id);
      expect(more).toEqual([]);
      expect(await linesOf(draft)).toEqual([[hold.id, 4], [null, 2]]);
      return posted(await lowered(draft, ofHold, others));
    };

    it('they are held again, and what names no hold brings back no more than what else was used', async () => {
      await back(3, 1);
      expect(await now()).toEqual([8, 3, 5, 2, 4, 1, 3]);
      expect(await room.heldAs(hold.id)).toMatchObject({ status: 'open', quantity: 4, not_ok: 4 });
      const says = ['2 LEG are too many', order.number, 'has used 2', '1 of them came from', hold.number, 'Lower the line to 1', 'press Return on', order.number];
      expect(await room.issues.tryReturn(order.id, [{ item: 'LEG', quantity: 2 }])).toMatchObject(refused('OUT_FROM_HOLD', ...says));
      expect(await room.issues.tryReturn(order.id, [{ item: 'LEG', quantity: 1 }])).not.toHaveProperty('code');
      expect(await room.issues.tryReturn(order.id, [{ item: 'LEG', quantity: 1 }])).toMatchObject(refused('OUT_FROM_HOLD', 'Delete the line'));
    });

    it('what was decided about them meanwhile is not taken off the hold again', async () => {
      const document = await back(3, 1);
      expect(await room.decide(hold.id, 'use', 3, { note: 'Good enough' })).toMatchObject({ ok: true });
      expect(await stock('LEG')).toEqual([8, 0, 8]);
      expect(await room.issues.reverse(document)).toMatchObject(refused('HELD_GOODS_GONE', await number(document), '3 LEG', hold.number, 'nothing is left', 'cannot be reversed'));
      expect(await now()).toEqual([8, 0, 8, 2, 4, 1, 3, 0]);
    });

    it('all of them and nothing else: the decision is taken back', async () => {
      await back(4, 0);
      expect(await stock('LEG')).toEqual([8, 4, 4]);
      expect(await room.heldAs(hold.id)).toMatchObject({ status: 'open', left: 4 });
      expect(await decisions(hold.id)).toEqual(['taken back']);
    });

    it('the issue of the others is not reversed while they are still out', async () => {
      await back(3, 1);
      expect(await room.issues.reverse(issue)).toMatchObject(refused('OUT_FROM_HOLD', await number(issue), 'would have used 0 LEG', '1 from', hold.number));
    });
  });

  describe('two times to the workshop (EX-06-194)', () => {
    let hold: { id: string; number: string };
    let order: { id: string; number: string };
    let [first, second, back] = ['', '', ''];
    /** On hand, held, left on the hold, the two decisions, and used. */
    const now = async () => [...(await stock('LEG')).slice(0, 2), await left(hold.id), ...(await decisions(hold.id)), (await used(order.id))[0]];
    beforeEach(async () => {
      hold = await aside('LEG', 4, 4);
      order = await room.work(1, [['LEG', 4]]);
      [first, second] = [await reworked(hold.id, order.id, 2), await reworked(hold.id, order.id, 2)];
      expect(await now()).toEqual([0, 0, 0, 2, 2, 4]);
      [back] = await returned(order.id);
      expect(await linesOf(back)).toEqual([[hold.id, 4]]);
      await posted(await lowered(back, 2));
      expect(await now()).toEqual([2, 2, 2, 2, 'taken back', 2]);
    });

    it('the newest decision goes down first, and up again when the return is reversed', async () => {
      expect(await room.issues.reverse(second)).toMatchObject(refused('OUT_FROM_HOLD', await number(second), 'cannot be reversed', await number(back)));
      await reversed(back);
      expect(await now()).toEqual([0, 0, 0, 2, 2, 4]);
      expect(await room.heldAs(hold.id)).toMatchObject({ status: 'decided' });
      await reversed(second);
      expect(await now()).toEqual([2, 2, 2, 2, 'taken back', 2]);
    });

    it('the issue whose decision it left alone is reversed', async () => {
      await reversed(first);
      expect(await now()).toEqual([4, 4, 4, 'taken back', 'taken back', 0]);
    });
  });

  it('a return over two decisions puts back on each what it took off it, whichever of two returns is reversed first', async () => {
    const hold = await aside('LEG', 6, 6);
    const order = await room.work(1, [['LEG', 6]]);
    for (const quantity of [2, 1, 3]) await reworked(hold.id, order.id, quantity);
    const [early] = await returned(order.id);
    await posted(await lowered(early, 1));
    expect(await decisions(hold.id)).toEqual([2, 1, 2]);
    const [late] = await returned(order.id);
    expect(await linesOf(late)).toEqual([[hold.id, 5]]);
    await posted(await lowered(late, 4));
    expect(await decisions(hold.id)).toEqual([1, 'taken back', 'taken back']);
    await reversed(early);
    expect(await decisions(hold.id)).toEqual([1, 'taken back', 1]);
    await reversed(late);
    expect(await decisions(hold.id)).toEqual([2, 1, 3]);
    expect(await stock('LEG')).toEqual([0, 0, 0]);
  });

  it('a reversal that finds less on the hold says how many are left', async () => {
    const hold = await aside('LEG', 4, 4);
    const order = await room.work(1, [['LEG', 4]]);
    await reworked(hold.id, order.id);
    const [back] = await returned(order.id);
    await posted(back);
    expect(await room.decide(hold.id, 'scrap', 3)).toMatchObject({ ok: true });
    expect(await room.issues.reverse(back)).toMatchObject(refused('HELD_GOODS_GONE', '4 LEG', hold.number, 'only 1 are left'));
    expect(await left(hold.id)).toBe(1);
  });

  it('each hold has a line of its own, on a draft for its warehouse, less what other drafts have', async () => {
    const [here, there] = [await aside('LEG', 10, 3), await aside('LEG', 5, 2, { warehouse: 'SHOP' })];
    const order = await room.work(1, [['LEG', 8]], { reserve_stock: 'by_hand' });
    await reworked(here.id, order.id);
    await reworked(there.id, order.id);
    await room.issues.issued(order.id, [{ item: 'LEG', quantity: 3 }]);
    const all = await returned(order.id);
    const byWarehouse = async (drafts: string[]) => Object.fromEntries(await Promise.all(drafts.map(async (id) => [room.codeOf((await room.issues.issue(id)).warehouse), await linesOf(id)])));
    expect(await byWarehouse(all)).toEqual({ MAIN: [[here.id, 3], [null, 3]], SHOP: [[there.id, 2]] });
    expect(await room.issues.returnMaterials(order.id)).toMatchObject(refused('NOTHING_TO_BRING_BACK', ...(await Promise.all(all.map(number))).sort()));
    const inMain = (await Promise.all(all.map(async (id) => ((await linesOf(id)).length === 2 ? id : '')))).join('');
    await lowered(inMain, 2, 1);
    expect(await byWarehouse(await returned(order.id))).toEqual({ MAIN: [[here.id, 1], [null, 2]] });
    for (const id of all) await posted(id);
    expect([await stock('LEG'), await stock('LEG', 'SHOP')]).toEqual([[7, 2, 5], [5, 2, 3]]);
  });

  it('a draft with too much counts for the material that it names, and for none when it names the item only', async () => {
    const hold = await aside('LEG', 10, 4);
    const order = await room.work(1, [['LEG', 6]]);
    await reworked(hold.id, order.id);
    await room.issues.issued(order.id, [{ item: 'LEG', quantity: 2 }]);
    const offered = async (line: { item: string; quantity: number; material?: number }) => {
      const written = await room.issues.draftIssue(order.id, { kind: 'return', lines: [line] });
      const [draft] = await returned(order.id);
      const lines = await linesOf(draft);
      for (const id of [written, draft]) await room.call('clerk', 'DELETE', `/data/erp_material_issue/${id}`);
      return lines;
    };
    expect(await offered({ item: 'LEG', quantity: 3, material: 1 })).toEqual([[hold.id, 4]]);
    // Rules 112 and 214: it could be posted on no material, because 2 were used beyond what is out from the hold.
    expect(await offered({ item: 'LEG', quantity: 3 })).toEqual([[hold.id, 4], [null, 2]]);
    expect(await offered({ item: 'LEG', quantity: 2 })).toEqual([[hold.id, 4]]);
  });

  it('without a hold too, a draft that could be posted on no material counts for none', async () => {
    await room.holds('LEG', 6);
    const order = await room.work(1, [['LEG', 6]]);
    await room.issues.issued(order.id, [{ item: 'LEG', quantity: 6 }]);
    await room.issues.draftIssue(order.id, { kind: 'return', lines: [{ item: 'LEG', quantity: 7 }] });
    const [draft] = await returned(order.id);
    expect(await linesOf(draft)).toEqual([[null, 6]]);
  });

  it('by batch: a hold of one batch says nothing about another', async () => {
    for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch);
    const hold = await aside('GLUE', 5, 2, { batch: 'L1' });
    await room.holds('GLUE', 5, 'L2');
    const order = await room.work(1, [['GLUE', 6]]);
    await reworked(hold.id, order.id);
    await room.issues.issued(order.id, [{ item: 'GLUE', batch: 'L1', quantity: 1 }, { item: 'GLUE', batch: 'L2', quantity: 3 }]);
    expect(await room.issues.tryReturn(order.id, [{ item: 'GLUE', batch: 'L1', quantity: 2 }])).toMatchObject(refused('OUT_FROM_HOLD', '2.000 GLUE', 'Lower the line to 1.000'));
    expect(await room.issues.tryReturn(order.id, [{ item: 'GLUE', batch: 'L2', quantity: 3 }])).not.toHaveProperty('code');
    for (const { id } of await room.issues.drafts(order.id)) await room.call('clerk', 'DELETE', `/data/erp_material_issue/${id}`);
    const [back] = await returned(order.id);
    expect(await linesOf(back)).toEqual([[hold.id, 2], [null, 1]]);
    await posted(back);
    expect(await stock('GLUE', 'MAIN', 'L1')).toEqual([5, 2, 3]);
  });

  it('what a report took counts as used, and its reversal leaves what is out', async () => {
    const hold = await aside('LEG', 20, 4);
    const order = await room.work(2, [['LEG', 4, { how_taken: 'when_reported' }]], { reserve_stock: 'by_hand' });
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order.id });
    await reworked(hold.id, order.id);
    expect(await room.press('erp_work_order_operation', 'erp_report_operation', operation.id, 'production', { good_quantity: 1 })).toMatchObject({ ok: true });
    // Four were issued and four taken, so four can come back without the hold, although *Return* offers only what was issued.
    const [draft] = await returned(order.id);
    expect(await linesOf(draft)).toEqual([[hold.id, 4]]);
    await room.call('clerk', 'DELETE', `/data/erp_material_issue/${draft}`);
    const byHand = await room.issues.returned(order.id, [{ item: 'LEG', quantity: 2 }]);
    const [report] = await room.rows('erp_production_report', { work_order: order.id });
    const answer = await room.press('erp_production_report', 'erp_reverse_production_report', report.id, 'production');
    expect(answer).toMatchObject({ ok: false, ...refused('OUT_FROM_HOLD', report.report_number, 'would have used 2 LEG', '4 from', hold.number) });
    // It still offers all that is out.
    const [again] = await returned(order.id);
    expect(await linesOf(again)).toEqual([[hold.id, 4]]);
    await posted(await lowered(again, 2));
    await reversed(byHand);
    expect(await room.press('erp_production_report', 'erp_reverse_production_report', report.id, 'production')).toMatchObject({ ok: true });
    expect(await room.issues.numbersAt(order.id, 1, 'used')).toEqual([2]);
  });

  // Open point 27 of #422.
  it('an item on two lines of the order: each line has its own out, and its own lines of the return', async () => {
    const hold = await aside('LEG', 10, 5);
    const order = await room.work(1, [['LEG', 3], ['LEG', 4]], { reserve_stock: 'by_hand' });
    const [one, two] = (await room.rows('erp_work_order_material', { work_order: order.id })).sort((a, b) => a.line_number - b.line_number).map(({ id }) => id as string);
    const rework = async (quantity: number, material: string) => {
      const { data } = await room.rework(hold.id, order.id, quantity);
      expect(await editLine((await room.issues.lines(data.id))[0].id, { material })).toMatchObject({ ok: true });
      return posted(data.id);
    };
    await rework(2, one);
    await rework(3, two);
    await room.issues.issued(order.id, [{ material: 1, quantity: 1 }]);
    const [draft] = await returned(order.id);
    expect((await room.issues.lines(draft)).map(({ material, hold: named, quantity }) => [material, named, Number(quantity)])).toEqual([[one, hold.id, 2], [one, null, 1], [two, hold.id, 3]]);
    // Three are out with the second line, and two with the first, whatever the order has out in all.
    const [ofFirst] = await room.issues.lines(draft);
    await room.asSystem('erp_material_issue_line', { id: ofFirst.id, quantity: 3, base_quantity: 3 });
    expect(await room.issues.post(draft)).toMatchObject(refused('OUT_FROM_HOLD', 'Line 1', '3 LEG cannot come back to', hold.number, 'has 2 of it'));
    await posted(await lowered(draft, 1, 0, 0));
    expect([await used(order.id, 1), await used(order.id, 2)]).toEqual([[2, 1], [3, 1]]);
    // It lowers the decision that gave the goods to its own line, although the other one is newer.
    expect(await decisions(hold.id)).toEqual([1, 3]);
  });

  it('its line keeps item, batch and document, is only lowered, and is copied without the hold', async () => {
    const hold = await aside('LEG', 10, 4);
    const [order, other] = [await room.work(1, [['LEG', 6]]), await room.work(1, [['LEG', 6], ['TOP', 1]])];
    await reworked(hold.id, order.id);
    const [draft] = await returned(order.id);
    const [line] = await room.issues.lines(draft);
    for (const values of [{ work_order: other.id }, { warehouse: room.idOf('SHOP') }, { kind: 'issue' }])
      expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue/${draft}`, values), JSON.stringify(values)).toMatchObject(stays('Line 1 brings goods back to', hold.number, 'the work order and the warehouse'));
    expect(await editLine(line.id, { material: null, item: room.idOf('TOP'), unit: null })).toMatchObject(stays('Line 1 brings goods back to', hold.number, 'its item, batch and document stay'));
    expect(await editLine(line.id, { quantity: 5 })).toMatchObject(stays('brings 4 LEG back to', 'can only be less', 'press Return on the work order'));
    // One that a person writes names no hold.
    expect(await room.issues.addIssueLine(draft, { item: 'LEG', quantity: 1, hold: hold.id, taken_off: [] })).toMatchObject({ ok: true });
    expect((await linesOf(draft))[1]).toEqual([null, 1]);
    expect(await room.issues.post(draft)).toMatchObject(refused('LESS_USED_THAN_ZERO'));
    await lowered(draft, 3, 0);
    expect(await editLine(line.id, { material: null })).toMatchObject({ ok: true });
    await posted(draft);
    expect(await stock('LEG')).toEqual([9, 3, 6]);
  });

  it('Post refuses a line whose document or goods are not those of Return any more', async () => {
    const hold = await aside('LEG', 10, 4);
    await room.holds('TOP', 5);
    const order = await room.work(1, [['LEG', 6], ['TOP', 1]]);
    await reworked(hold.id, order.id);
    await room.issues.issued(order.id, [{ item: 'TOP', quantity: 1 }]);
    const changes: [on: 'erp_material_issue' | 'erp_material_issue_line', values: Record<string, unknown>, code: string, says: string][] = [
      ['erp_material_issue', { warehouse: room.idOf('SHOP') }, 'HELD_LINE_STAYS', 'the work order and the warehouse'],
      ['erp_material_issue', { kind: 'issue' }, 'HELD_LINE_STAYS', 'the work order and the warehouse'],
      ['erp_material_issue_line', { item: room.idOf('TOP'), material: null, unit: UNITS.piece }, 'OUT_FROM_HOLD', 'cannot come back to'],
    ];
    for (const [on, values, code, says] of changes) {
      const [draft] = await returned(order.id);
      const [line, others] = await room.issues.lines(draft);
      await room.call('clerk', 'DELETE', `/data/erp_material_issue_line/${others.id}`);
      expect(await editLine(line.id, { quantity: 1 })).toMatchObject({ ok: true });
      await room.asSystem(on, { id: on === 'erp_material_issue' ? draft : line.id, ...values });
      expect(await room.issues.post(draft), JSON.stringify(values)).toMatchObject(refused(code, says));
      expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue/${draft}`)).toMatchObject({ ok: true });
    }
    expect(await stock('LEG')).toEqual([6, 0, 6]);
  });

  it('a draft of it takes nothing of the hold, and nothing is reserved when it is posted', async () => {
    const hold = await aside('LEG', 10, 6);
    const order = await room.work(1, [['LEG', 6]]);
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 0, 6, 4]]);
    await reworked(hold.id, order.id, 4);
    const before = await room.materialsOf(order.id);
    const [draft] = await returned(order.id);
    // Two are left on the hold, and none of them is on a draft that takes from it.
    const { data } = await room.rework(hold.id, order.id);
    expect(await linesOf(data.id)).toEqual([[hold.id, 2]]);
    await posted(draft);
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 4, 6, before[0][3]]]);
    expect(await stock('LEG')).toEqual([10, 6, 4]);
  });

  it('goods that are back can be decided about, and sent to the workshop again', async () => {
    const hold = await aside('LEG', 4, 4);
    const order = await room.work(1, [['LEG', 4]]);
    const issue = await reworked(hold.id, order.id);
    await posted((await returned(order.id))[0]);
    await reworked(hold.id, order.id, 3);
    expect(await room.decide(hold.id, 'good', 1)).toMatchObject({ ok: true });
    expect(await decisions(hold.id)).toEqual(['taken back', 3, 1]);
    // The first issue stays behind its return, also now that as many are out again.
    expect(await room.issues.reverse(issue)).toMatchObject(refused('OUT_FROM_HOLD', 'Reverse'));
    const [again] = await returned(order.id);
    expect(await linesOf(again)).toEqual([[hold.id, 3]]);
    await posted(again);
    expect(await stock('LEG')).toEqual([4, 3, 1]);
  });

  it('the receipt that they came with is reversed only after the return and the issue (rule 216)', async () => {
    const receipt = await room.receipt('PANEL', 10);
    const { hold } = await room.finishedOf(receipt.lines[0], 4);
    const order = await room.work(4, [['PANEL', 1]], { reserve_stock: 'by_hand' });
    const issue = await reworked(hold, order.id, 4);
    const [back] = await returned(order.id);
    await posted(back);
    const reverse = () => room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager');
    expect(await reverse()).toMatchObject({ ok: false, ...refused('HELD_GOODS_TAKEN', await number(issue)) });
    expect(await room.issues.reverse(issue)).toMatchObject(refused('OUT_FROM_HOLD', await number(back)));
    await reversed(back);
    await reversed(issue);
    expect(await reverse()).toMatchObject({ ok: true });
  });

  it('EX-06-213 the same item on two materials', async () => {
    const hold = await aside('LEG', 4, 4);
    const order = await room.work(2, [['LEG', 1], ['LEG', 1]], { reserve_stock: 'by_hand' });
    const [first, second] = [await reworked(hold.id, order.id, 2), await reworked(hold.id, order.id, 2)];
    const materials = (await room.rows('erp_work_order_material', { work_order: order.id })).sort((a, b) => a.line_number - b.line_number).map(({ id }) => id);
    const at = async (issue: string) => (await room.issues.lines(issue)).map(({ material, hold: from, quantity }) => [materials.indexOf(material), from, Number(quantity)]);
    expect([await at(first), await at(second)]).toEqual([[[0, hold.id, 2]], [[1, hold.id, 2]]]);

    const [draft] = await returned(order.id);
    expect(await at(draft)).toEqual([[0, hold.id, 2], [1, hold.id, 2]]);
    await posted(await lowered(draft, 2, 0));
    expect(await stock('LEG')).toEqual([2, 2, 0]);
    expect([(await used(order.id, 1))[0], (await used(order.id, 2))[0]]).toEqual([0, 2]);
    expect(await decisions(hold.id)).toEqual(['taken back', 2]);
    expect(await room.issues.reverse(first)).toMatchObject(refused('OUT_FROM_HOLD', await number(draft)));
    await reversed(second);
    expect(await stock('LEG')).toEqual([4, 4, 0]);
  });

  it('EX-06-213 in another case, a line written by hand goes on the material that has used some without a hold', async () => {
    const hold = await aside('LEG', 7, 4);
    const order = await room.work(1, [['LEG', 2], ['LEG', 3]], { reserve_stock: 'by_hand' });
    await reworked(hold.id, order.id, 4);
    await room.issues.issued(order.id, [{ item: 'LEG', quantity: 3 }]);
    expect(await room.issues.tryReturn(order.id, [{ item: 'LEG', quantity: 1 }])).toEqual({});
    expect([(await used(order.id, 1))[0], (await used(order.id, 2))[0]]).toEqual([4, 2]);
  });

  /** 4 PANEL, which stand for the LEG of the example because they are inspected when received here, from a supplier: all rejected, given to an order by *Rework* and brought back. */
  const cameBack = async () => {
    const { lines: [line] } = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 4 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: line, quantity: 4 }] });
    const { hold } = await room.finishedOf(receipt.lines[0], 4);
    const order = await room.work(4, [['PANEL', 1]], { reserve_stock: 'by_hand' });
    const issue = await reworked(hold, order.id, 4);
    const [back] = await returned(order.id);
    await posted(back);
    return { receipt, hold, issue, back };
  };

  it('EX-06-214 a receipt that cannot be taken back: the way left is a return to the supplier', async () => {
    const { receipt, hold, issue, back } = await cameBack();
    expect(await room.decide(hold, 'use', 4, { note: 'Good enough' })).toMatchObject({ ok: true });
    expect(await room.issues.reverse(back)).toMatchObject({ code: 'HELD_GOODS_GONE' });
    expect(await room.issues.reverse(issue)).toMatchObject(refused('OUT_FROM_HOLD', await number(back)));
    expect(await room.reverseGoods('purchase', receipt)).toMatchObject(
      { ok: false, status: 409, ...refused('HELD_GOODS_TAKEN', 'can no longer be reversed', await number(issue), 'decided about them since', 'press Return on PR-') },
    );
    const answer = await room.pressReturn('purchase', receipt);
    expect(answer.ok, answer.message).toBe(true);
    expect(await room.postGoods('purchase', answer.data)).toMatchObject({ ok: true });
    expect(await stock('PANEL')).toEqual([0, 0, 0]);
  });

  describe("EX-06-216 a customer's return that cannot be taken back: the goods go out again", () => {
    const money = async () => {
      for (const object of MONEY_RECORDS) await room.stack.kernel.getService<any>('objectql').delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
    };
    const inspectWhenReturned = (plan: string | null) =>
      good(room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf('PANEL')}`, { inspect_when_returned: plan && room.idOf(plan) }));
    beforeAll(async () => {
      await chooseDollars(room);
      await inspectWhenReturned('LOOK');
    });
    afterAll(() => inspectWhenReturned(null));
    afterEach(money);
    const good = async (answer: ReturnType<typeof room.press>) => {
      const { ok, message, data } = await answer;
      expect(ok, message).toBe(true);
      return data;
    };

    it.each([false, true])('a replacement was wanted: %s', async (replacement) => {
      await room.receive('MAIN', [{ item: 'PANEL', quantity: 10 }], { reason: 'opening_stock' });
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10, price: 20 }] });
      const [line] = order.lines;
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 10 }] });
      const { drafts: [bill] } = await good(room.press('erp_sales_order', 'erp_bill_sales_orders', order.id, 'accounts'));
      await good(room.press('erp_sales_bill', 'erp_post_sales_bill', bill.id, 'accounts'));

      const back = await room.cameBack('sales', delivery, room.some(delivery, 4, replacement));
      const { hold } = await room.finishedOf(back.lines[0], 4);
      const work = await room.work(4, [['PANEL', 1]], { reserve_stock: 'by_hand' });
      const issue = await reworked(hold, work.id, 4);
      await posted((await returned(work.id))[0]);
      expect(await room.decide(hold, 'use', 4, { note: 'Good enough' })).toMatchObject({ ok: true });
      expect(await room.reverseGoods('sales', back)).toMatchObject(
        { ok: false, status: 409, ...refused('HELD_GOODS_TAKEN', 'can no longer be reversed', await number(issue), 'decided about them since', 'It stays', 'deliver them for the order') },
      );

      const open = async () => Number((await room.rows('erp_sales_order_line', { id: line }))[0].open_quantity);
      expect(await open()).toBe(replacement ? 4 : 0);
      if (!replacement) {
        await room.did('sales', 'reopen', order);
        expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${line}`, { quantity: 14 })).toMatchObject({ ok: true });
        await room.did('sales', 'confirm', order);
      }
      await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 4 }] });
      const [{ delivered_quantity, returned_quantity, to_bill_quantity }] = await room.rows('erp_sales_order_line', { id: line });
      expect([Number(delivered_quantity) - Number(returned_quantity), Number(to_bill_quantity), await open()]).toEqual([10, 0, 0]);
      expect(await stock('PANEL')).toEqual([0, 0, 0]);
    });

    it('goods that came back without an order are issued again', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity: 4 }], { reason: 'returned_by_customer', customer: room.idOf('NORTH') });
      const { hold } = await room.finishedOf(receipt.lines[0], 4);
      const work = await room.work(4, [['PANEL', 1]], { reserve_stock: 'by_hand' });
      await reworked(hold, work.id, 4);
      await posted((await returned(work.id))[0]);
      expect(await room.decide(hold, 'use', 4, { note: 'Good enough' })).toMatchObject({ ok: true });
      expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager')).toMatchObject(refused('HELD_GOODS_TAKEN', 'issue them with the reason Sale'));
      expect(await room.move({ type: 'issue', reason: 'sale', from: 'MAIN', lines: [{ item: 'PANEL', quantity: 4 }], customer: room.idOf('NORTH') })).toMatchObject({ ok: true });
    });
  });

  it('a receipt is only behind the others while each of them can still be reversed', async () => {
    const { receipt, hold, issue, back } = await cameBack();
    const { data } = await room.decide(hold, 'scrap', 4, { note: 'Broken' });
    const reverse = () => room.reverseGoods('purchase', receipt);
    expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', 'cannot be reversed yet'));
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', data.id, 'manager')).toMatchObject({ ok: true });
    await reversed(back);
    await reversed(issue);
    expect(await reverse()).toMatchObject({ ok: true });
  });

  it('one return for two reworks is reversed as a whole, so a decision about a part of it is enough', async () => {
    const { lines: [line] } = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 4 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: line, quantity: 4 }] });
    const { hold } = await room.finishedOf(receipt.lines[0], 4);
    const order = await room.work(4, [['PANEL', 1]], { reserve_stock: 'by_hand' });
    const issues = [await reworked(hold, order.id, 2), await reworked(hold, order.id, 2)];
    const [back] = await returned(order.id);
    await posted(back);
    const reverse = () => room.reverseGoods('purchase', receipt);
    expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', 'cannot be reversed yet'));
    expect(await room.decide(hold, 'use', 1, { note: 'Good enough' })).toMatchObject({ ok: true });
    expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', 'can no longer be reversed', await number(issues[0]), await number(issues[1])));
  });

  describe('a receipt with several reworks', () => {
    const allHeld = async (quantity: number) => {
      const { lines: [line] } = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity }] });
      const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: line, quantity }] });
      const { hold } = await room.finishedOf(receipt.lines[0], quantity);
      return { hold, reverse: () => room.reverseGoods('purchase', receipt) };
    };
    const orderFor = (quantity: number) => room.work(quantity, [['PANEL', 1]], { reserve_stock: 'by_hand' });
    const back = async (order: string, quantity: number) => {
      const [draft] = await returned(order);
      await posted(await lowered(draft, quantity));
      return draft;
    };
    const use = async (hold: string, quantity: number) => expect(await room.decide(hold, 'use', quantity, { note: 'Good enough' })).toMatchObject({ ok: true });

    it('names the one that is lost, although another could be reversed', async () => {
      const { hold, reverse } = await allHeld(14);
      const [a, b] = [await orderFor(4), await orderFor(8)];
      await reworked(hold, a.id, 4);
      const lost = await reworked(hold, b.id, 8);
      await back(a.id, 4);
      await back(b.id, 6);
      await use(hold, 8);
      // 4 are left. Reversing all of the first brings and takes 4, and the return of the second needs 6.
      expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', 'can no longer be reversed', await number(lost)));
    });

    it('calls none lost that is free once another is reversed', async () => {
      const { hold, reverse } = await allHeld(14);
      const [a, b] = [await orderFor(4), await orderFor(8)];
      const [first, second] = [await reworked(hold, a.id, 4), await reworked(hold, b.id, 8)];
      const [firstBack, secondBack] = [await back(a.id, 2), await back(b.id, 5)];
      await use(hold, 6);
      expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', 'cannot be reversed yet'));
      for (const document of [firstBack, first, secondBack, second]) await reversed(document);
    });

    it('calls none lost where only one order of reversing is possible', async () => {
      const { hold, reverse } = await allHeld(21);
      const [a, b] = [await orderFor(7), await orderFor(14)];
      const [first, second] = [await reworked(hold, a.id, 2), await reworked(hold, a.id, 5)];
      const third = await reworked(hold, b.id, 14);
      const ofSecond = await back(a.id, 3);
      const ofBoth = await back(a.id, 4);
      const ofThird = await back(b.id, 4);
      await use(hold, 7);
      // 4 are left, enough for the return that lowered the first two. After it nothing would be left for the others, but the third can go first.
      expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', 'cannot be reversed yet'));
      for (const document of [ofThird, third, ofBoth, ofSecond, second, first]) await reversed(document);
    });
  });

  // Version 0.2.0 had no shelves, so what it posted does not lie on one.
  it.skipIf(ALL_ON_SHELVES)('a return that was posted before it could name a hold stays as it is', async () => {
    const hold = await aside('LEG', 10, 4);
    const order = await room.work(1, [['LEG', 6]], { reserve_stock: 'by_hand' });
    const issue = await reworked(hold.id, order.id);
    // As version 0.2.0 posted it: three came back without a hold.
    const [draft] = await returned(order.id);
    await lowered(draft, 3);
    await posted(draft);
    const [line] = await room.issues.lines(draft);
    await room.asSystem('erp_material_issue_line', { id: line.id, hold: null, taken_off: null });
    await room.asSystem('erp_hold', { id: hold.id, status: 'decided', left_quantity: 0 });
    const [{ id: decision }] = await room.rows('erp_hold_decision', { hold: hold.id });
    await room.asSystem('erp_hold_decision', { id: decision, quantity: 4 });
    const balance = await room.at('LEG');
    await room.asSystem('erp_stock_balance', { id: balance.id, held: 0 });
    expect(await stock('LEG')).toEqual([9, 0, 9]);

    // One is used, so one comes back to the hold, and no more is offered.
    await room.issues.issued(order.id, [{ item: 'LEG', quantity: 2 }]);
    expect(await room.issues.tryReturn(order.id, [{ item: 'LEG', quantity: 1 }])).toMatchObject(refused('OUT_FROM_HOLD'));
    for (const { id } of await room.issues.drafts(order.id)) await room.call('clerk', 'DELETE', `/data/erp_material_issue/${id}`);
    const [back] = await returned(order.id);
    expect(await linesOf(back)).toEqual([[hold.id, 3]]);
    await room.call('clerk', 'DELETE', `/data/erp_material_issue/${back}`);
    // It is reversed as before, and then the issue.
    await reversed(draft);
    await reversed(issue);
    expect(await stock('LEG')).toEqual([8, 4, 4]);
    expect(await used(order.id)).toEqual([2, 4]);
  });
});
