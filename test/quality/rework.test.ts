import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openReworkRoom } from './rework-room';

// *Rework* of rules 213 and 214 of docs/stages/06-quality/design.md, with the issue of materials that it makes: rules 110 to 113 and 124 of docs/stages/04/design.md.
describe('Rework of held goods', () => {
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
    await room.ordersAddUp();
  });

  const refused = (code: string, ...says: string[]) => ({ ok: false, code, message: expect.stringMatching(new RegExp(says.join('.*') || '.')) });
  /** The buttons of issues answer their refusals without `ok`. */
  const refusedIssue = (code: string, ...says: string[]) => ({ code, message: expect.stringMatching(new RegExp(says.join('.*') || '.')) });
  /** A change that a hook refuses has the words of the hook, and the code of the platform. */
  const stays = (...says: string[]) => ({ ok: false, status: 409, message: expect.stringMatching(new RegExp(says.join('.*'))) });
  const stock = async (item: string, warehouse = 'MAIN', batch?: string) => {
    const { on_hand, held, usable } = await room.at(item, warehouse, batch);
    return [on_hand, held, usable];
  };
  /** MAIN holds so many, and so many of them are put aside. Answers the hold. */
  const aside = async (item: string, quantity: number, held: number, batch?: string) => {
    await room.holds(item, quantity, batch);
    const { ok, message, data } = await room.hold(item, held, { batch });
    expect(ok, message).toBe(true);
    return data.id as string;
  };
  const numberOf = async (hold: string) => (await room.heldAs(hold)).hold_number;
  const lineOf = async (issue: string) => (await room.issues.lines(issue))[0];
  const editIssue = (id: string, values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/erp_material_issue/${id}`, values);
  const editLine = (id: string, values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${id}`, values);
  /** Makes the draft, and fails the test when it is refused. Answers its id. */
  const drafted = async (...asked: Parameters<typeof room.rework>) => {
    const { ok, message, data } = await room.rework(...asked);
    expect(ok, message).toBe(true);
    return data.id as string;
  };

  // The inspection of what is made again comes with the inspection of pieces.
  it('taken apart and made again (EX-06-153)', async () => {
    const inspectedWhenMade = async (plan: string | null) =>
      expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { inspect_when_made: plan })).toMatchObject({ ok: true });
    await inspectedWhenMade(room.idOf('LOOK'));
    const hold = await aside('DESK', 3, 3);
    const order = await room.work(3, [['DESK', 1]]);
    const answer = await room.rework(hold, order.id, undefined, { note: 'The legs are loose' });
    expect(answer).toMatchObject({ ok: true, data: { id: expect.any(String), issue_number: expect.stringMatching(/^MI-/) } });
    const { id, issue_number } = answer.data;
    // Held until it is posted, and nothing is decided.
    expect(await stock('DESK')).toEqual([3, 3, 0]);
    expect(await room.decisionsOn(hold)).toEqual([]);
    expect(await room.issues.issue(id)).toMatchObject({ kind: 'issue', status: 'draft', work_order: order.id, warehouse: room.idOf('MAIN'), issue_date: expect.stringContaining(day()), note: 'The legs are loose' });
    expect(await room.issues.lines(id)).toMatchObject([{ line_number: 1, item: room.idOf('DESK'), batch: null, unit: UNITS.piece, hold, material: null }]);

    expect(await room.issues.post(id)).not.toHaveProperty('code');
    expect(await stock('DESK')).toEqual([0, 0, 0]);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0, not_ok: 3 });
    expect(await room.materialsOf(order.id)).toEqual([['DESK', 3, 0, 0]]);
    // Whoever made the draft has decided, whoever posts it.
    expect(await room.decisionsOn(hold)).toMatchObject([
      { decision: 'rework', quantity: 3, decided_on: day(), decided_by: room.people.Ana, note: 'The legs are loose', document_object: 'erp_material_issue', document_record: id, document_number: issue_number, taken_back: false },
    ]);

    // Made again, they are inspected as any others.
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order.id });
    expect(await room.press('erp_work_order_operation', 'erp_report_operation', operation.id, 'production', { good_quantity: 3 })).toMatchObject({ ok: true });
    expect(await stock('DESK')).toEqual([0, 0, 0]);
    const [inspection] = await room.inspections({ operation: operation.id });
    expect(inspection).toMatchObject({ status: 'open', quantity: 3 });
    expect(await room.finish(inspection.id)).toMatchObject({ ok: true });
    expect(await stock('DESK')).toEqual([3, 0, 3]);
    await inspectedWhenMade(null);
  });

  it('an item that nobody planned becomes a material of the order when the draft is posted', async () => {
    const hold = await aside('DESK', 5, 2);
    const order = await room.work(2, [['LEG', 4]]);
    const id = await drafted(hold, order.id);
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 0, 8, 0]]);
    expect(await room.issues.post(id)).not.toHaveProperty('code');
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 0, 8, 0], ['DESK', 2, 0, 0]]);
    expect(await stock('DESK')).toEqual([3, 0, 3]);
  });

  it('only for a released work order of the company', async () => {
    const hold = await aside('LEG', 10, 6);
    const draft = await room.work(1, [['LEG', 4]], { release: false });
    expect(await room.rework(hold, draft.id)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED', draft.number, 'has not been released yet'));
    const order = await room.work(1, [['LEG', 4]]);
    await room.reopen(order.id);
    expect(await room.rework(hold, order.id)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED', order.number, 'is being changed'));
    expect(await room.rework(hold, hold)).toMatchObject({ ok: false });
    expect(await room.rework(hold, undefined)).toMatchObject({ ok: false, status: 400 });
    expect(await room.rows('erp_material_issue')).toEqual([]);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 6 });
  });

  it('its drafts and those of Return to Supplier share what is left', async () => {
    const hold = await aside('LEG', 10, 6);
    const order = await room.work(1, [['LEG', 4]]);
    const back = (await room.decide(hold, 'back', 4, { supplier: room.idOf('BOARDMILL') })).data;
    expect(await room.rework(hold, order.id, 3)).toMatchObject(refused('HOLD_HAS_LESS', '6 LEG are left', '4 are on these drafts already', back.document_number));
    const { data: { id, issue_number } } = await room.rework(hold, order.id);
    expect(await lineOf(id)).toMatchObject({ quantity: 2 });
    for (const again of [await room.rework(hold, order.id), await room.decide(hold, 'back', undefined, { supplier: room.idOf('BOARDMILL') })])
      expect(again).toMatchObject(refused('HOLD_HAS_LESS', '6 LEG are left', '6 are on these drafts already', back.document_number, issue_number));
    expect(await room.rework(hold, order.id, 7)).toMatchObject(refused('HOLD_HAS_LESS', 'Only 6 LEG are left'));
    // A line that somebody has lowered leaves room for another draft.
    expect(await editLine((await lineOf(id)).id, { quantity: 1 })).toMatchObject({ ok: true });
    expect(await lineOf(await drafted(hold, order.id))).toMatchObject({ quantity: 1 });
    // The drafts keep nothing from the decisions that make none.
    expect(await room.decide(hold, 'good', 6)).toMatchObject({ ok: true });
    expect(await room.issues.post(id)).toMatchObject(refusedIssue('HELD_GOODS_GONE', 'Line 1: nothing is left on', await numberOf(hold)));
    expect(await room.post(back.id)).toMatchObject(refused('HELD_GOODS_GONE'));
  });

  it('a draft that comes too late is lowered and posted', async () => {
    const hold = await aside('LEG', 10, 6);
    const order = await room.work(2, [['LEG', 4]]);
    const id = await drafted(hold, order.id);
    expect(await room.decide(hold, 'scrap', 4)).toMatchObject({ ok: true });
    expect(await room.issues.post(id)).toMatchObject(refusedIssue('HELD_GOODS_GONE', 'Line 1: only 2 LEG are left on', await numberOf(hold)));
    expect(await room.issues.issue(id)).toMatchObject({ status: 'draft' });
    expect(await editLine((await lineOf(id)).id, { quantity: 2 })).toMatchObject({ ok: true });
    expect(await room.issues.post(id)).not.toHaveProperty('code');
    expect(await stock('LEG')).toEqual([4, 0, 4]);
    // What is reserved stays.
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 2, 6, 4]]);
  });

  it('what is reserved stays, and is the same after the reversal (EX-06-189)', async () => {
    const hold = await aside('LEG', 10, 2);
    const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 4 }] });
    const order = await room.work(1, [['LEG', 6]]);
    const now = async () => {
      const { on_hand, held, usable } = await room.at('LEG');
      const [, , needed, ours] = (await room.materialsOf(order.id))[0].map(Number);
      const theirs = Number((await room.rows('erp_sales_order_line', { id: sold.lines[0] }))[0].reserved_quantity);
      return { on_hand, held, needed, ours, theirs, free: usable - ours - theirs };
    };
    expect(await now()).toEqual({ on_hand: 10, held: 2, needed: 6, ours: 4, theirs: 4, free: 0 });
    const issue = await drafted(hold, order.id, 2);
    expect(await room.issues.post(issue)).not.toHaveProperty('code');
    expect(await now()).toEqual({ on_hand: 8, held: 0, needed: 4, ours: 4, theirs: 4, free: 0 });
    expect(await room.issues.reverse(issue)).not.toHaveProperty('code');
    expect(await now()).toEqual({ on_hand: 10, held: 2, needed: 6, ours: 4, theirs: 4, free: 0 });
  });

  it('what is reserved is cut to what the material still needs', async () => {
    const hold = await aside('LEG', 10, 4);
    const order = await room.work(1, [['LEG', 6]]);
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 0, 6, 6]]);
    expect(await room.issues.post(await drafted(hold, order.id))).not.toHaveProperty('code');
    expect(await room.materialsOf(order.id)).toEqual([['LEG', 4, 2, 2]]);
  });

  it('the draft keeps its order, its warehouse, its item and its batch, and is only lowered', async () => {
    await room.batch('GLUE', 'L1');
    await room.batch('GLUE', 'L2');
    await room.holds('GLUE', 5, 'L2');
    await room.holds('LEG', 20);
    const hold = await aside('GLUE', 10, 5, 'L1');
    const [order, other] = [await room.work(1, [['GLUE', 5], ['LEG', 4]]), await room.work(1, [['GLUE', 5]])];
    const id = await drafted(hold, order.id);
    const line = await lineOf(id);
    const hold_number = await numberOf(hold);
    for (const values of [{ work_order: other.id }, { warehouse: room.idOf('SHOP') }, { kind: 'return' }])
      expect(await editIssue(id, values), JSON.stringify(values)).toMatchObject(stays('Line 1 takes its goods from', hold_number, 'the work order and the warehouse'));
    expect(await editLine(line.id, { item: room.idOf('LEG'), unit: null, batch: null })).toMatchObject(stays('Line 1', hold_number, 'its item, batch and document stay'));
    expect(await editLine(line.id, { batch: room.idOf('L2') })).toMatchObject(stays('its item, batch and document stay'));
    expect(await editLine(line.id, { quantity: 6 })).toMatchObject(stays('takes 5.000 GLUE from', hold_number, 'can only be less', 'press Rework'));
    // Two pails hold 5 kilograms, and three more than the decision gave.
    expect(await editLine(line.id, { quantity: 3, unit: UNITS.pail })).toMatchObject(stays('can only be less'));
    const elsewhere = await room.issues.draftIssue(other.id, { lines: [] });
    expect(await editLine(line.id, { material_issue: elsewhere })).toMatchObject({ ok: false });
    // Nobody names a hold on a line of their own.
    expect(await room.call('clerk', 'POST', '/data/erp_material_issue_line', { material_issue: elsewhere, item: room.idOf('GLUE'), batch: room.idOf('L1'), quantity: 1, hold })).toMatchObject({ ok: true });
    expect((await lineOf(elsewhere)).hold).toBeNull();
  });

  it('its note, unit and material are free to change, and a line without a hold is added', async () => {
    await room.batch('GLUE', 'L1');
    await room.holds('LEG', 20);
    const hold = await aside('GLUE', 10, 5, 'L1');
    const order = await room.work(1, [['GLUE', 5], ['LEG', 4]]);
    const id = await drafted(hold, order.id);
    const line = await lineOf(id);
    const [glue] = (await room.rows('erp_work_order_material', { work_order: order.id, item: room.idOf('GLUE') }));
    expect(await editIssue(id, { note: 'With the legs' })).toMatchObject({ ok: true });
    expect(await editLine(line.id, { quantity: 1, unit: UNITS.pail, material: glue.id })).toMatchObject({ ok: true });
    expect(await room.issues.addIssueLine(id, { item: 'LEG', quantity: 3 })).toMatchObject({ ok: true });
    expect(await room.issues.addIssueLine(id, { item: 'GLUE', batch: 'L1', quantity: 1 })).toMatchObject({ ok: true });
    expect(await room.issues.post(id)).not.toHaveProperty('code');
    expect(await stock('GLUE', 'MAIN', 'L1')).toEqual([6.5, 2.5, 4]);
    expect(await stock('LEG')).toEqual([17, 0, 17]);
    expect(await room.decisionsOn(hold)).toMatchObject([{ decision: 'rework', quantity: 2.5, note: 'With the legs' }]);
    expect((await room.materialsOf(order.id)).map(([item, issued, needed]) => [item, issued, needed])).toEqual([['GLUE', 3.5, 1.5], ['LEG', 3, 1]]);
  });

  // The hooks refuse these changes. Post looks once more, for whoever saves one at the moment when somebody else posts.
  it('Post refuses a line that is not what the decision made any more', async () => {
    for (const batch of ['L1', 'L2']) {
      await room.batch('GLUE', batch);
      await room.holds('GLUE', 5, batch);
    }
    await room.receive('SHOP', [{ item: 'GLUE', batch: 'L1', quantity: 5 }], { reason: 'opening_stock' });
    await room.holds('LEG', 20);
    const hold = (await room.hold('GLUE', 4, { batch: 'L1' })).data.id;
    const order = await room.work(1, [['GLUE', 5], ['LEG', 4]]);
    const changes: [on: 'head' | 'line', values: Record<string, unknown>, says: string][] = [
      ['head', { warehouse: room.idOf('SHOP') }, 'the work order and the warehouse'],
      ['head', { kind: 'return' }, 'the work order and the warehouse'],
      ['line', { item: room.idOf('LEG'), batch: null, unit: UNITS.piece, base_unit: UNITS.piece }, 'its item, batch and document stay'],
      ['line', { batch: room.idOf('L2') }, 'its item, batch and document stay'],
    ];
    await room.issues.issued(order.id, [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
    for (const [on, values, says] of changes) {
      const id = await drafted(hold, order.id, 1);
      const line = await lineOf(id);
      await room.asSystem(on === 'head' ? 'erp_material_issue' : 'erp_material_issue_line', { id: on === 'head' ? id : line.id, ...values });
      expect(await room.issues.post(id), JSON.stringify(values)).toMatchObject(refusedIssue('HELD_LINE_STAYS', says));
      expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue/${id}`)).toMatchObject({ ok: true });
    }
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 4 });
    expect(await room.decisionsOn(hold)).toEqual([]);
  });

  it('a clerk deletes its line or all of it, and the goods stay held', async () => {
    const hold = await aside('LEG', 10, 6);
    const order = await room.work(2, [['LEG', 4]]);
    const id = await drafted(hold, order.id);
    expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue_line/${(await lineOf(id)).id}`)).toMatchObject({ ok: true });
    const second = await drafted(hold, order.id);
    expect(await lineOf(second)).toMatchObject({ quantity: 6 });
    expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue/${second}`)).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 6 });
    expect(await room.rework(hold, order.id, 6)).toMatchObject({ ok: true });
  });

  it('held goods leave only by a line that names their hold', async () => {
    const hold = await aside('LEG', 10, 6);
    const order = await room.work(3, [['LEG', 4]]);
    const by = await room.issues.draftIssue(order.id, { lines: [{ item: 'LEG', quantity: 5 }] });
    expect(await room.issues.post(by)).toMatchObject(refusedIssue('NOT_ENOUGH_STOCK', 'LEG'));
    expect(await room.issues.post(await drafted(hold, order.id, 5))).not.toHaveProperty('code');
    // The draft that names no hold takes from what is usable, and not from the one that is left on the hold.
    expect(await room.issues.post(by)).toMatchObject(refusedIssue('NOT_ENOUGH_STOCK', 'LEG'));
    expect(await stock('LEG')).toEqual([5, 1, 4]);
  });

  it('is reversed: the goods are held again on the same hold, and nothing is reserved', async () => {
    const hold = await aside('LEG', 10, 6);
    const order = await room.work(2, [['LEG', 4]]);
    const id = await drafted(hold, order.id);
    await room.issues.addIssueLine(id, { item: 'LEG', quantity: 1 });
    expect(await room.issues.post(id)).not.toHaveProperty('code');
    expect(await stock('LEG')).toEqual([3, 0, 3]);
    expect(await room.materialsOf(order.id)).toMatchObject([['LEG', 7, 1, expect.any(Number)]]);
    const reversal = await room.issues.reverse(id);
    expect(reversal).toMatchObject({ issue_number: expect.any(String) });
    expect(await stock('LEG')).toEqual([10, 6, 4]);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 6 });
    expect(await room.decisionsOn(hold)).toMatchObject([{ decision: 'rework', quantity: 6, taken_back: true }]);
    expect((await room.materialsOf(order.id)).map(([item, issued, needed]) => [item, issued, needed])).toEqual([['LEG', 0, 8]]);
    // The reversal is no decision, and names no hold: only its original took from it.
    expect((await room.issues.lines(reversal.id)).map(({ hold: named }) => named)).toEqual([null, null]);
    expect(await room.rework(hold, order.id)).toMatchObject({ ok: true });
  });

  it('what came with a receipt is not taken back by its reversal while a rework has it', async () => {
    const receipt = await room.receipt('PANEL', 10);
    const { hold } = await room.finishedOf(receipt.lines[0], 4);
    const order = await room.work(4, [['PANEL', 1]], { reserve_stock: 'by_hand' });
    const { data: { id, issue_number } } = await room.rework(hold, order.id, 1);
    expect(await room.issues.post(id)).not.toHaveProperty('code');
    const reverse = () => room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager');
    expect(await reverse()).toMatchObject(refused('HELD_GOODS_TAKEN', issue_number));
    const late = await drafted(hold, order.id);
    expect(await room.issues.reverse(id)).toHaveProperty('issue_number');
    expect(await reverse()).toMatchObject({ ok: true });
    expect(await room.issues.post(late)).toMatchObject(refusedIssue('HELD_GOODS_GONE', 'is cancelled'));
    expect(await room.rework(hold, order.id)).toMatchObject(refused('HOLD_CLOSED'));
    expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue/${late}`)).toMatchObject({ ok: true });
  });

  it('a batch that is blocked or has expired is not issued, also from a hold (rules 16 and 215)', async () => {
    await room.batch('GLUE', 'L1', day(5));
    const hold = await aside('GLUE', 10, 6, 'L1');
    const order = await room.work(1, [['GLUE', 4]]);
    const id = await drafted(hold, order.id, 2);
    const block = (button: string, params = {}) => room.press('erp_batch', button, room.idOf('L1'), 'qualityManager', params);
    expect(await block('erp_block_batch', { why: 'It does not dry' })).toMatchObject({ ok: true });
    expect(await room.issues.post(id)).toMatchObject(refusedIssue('BATCH_BLOCKED'));
    expect(await room.decide(hold, 'scrap', 1)).toMatchObject({ ok: true });
    expect(await block('erp_unblock_batch')).toMatchObject({ ok: true });
    await room.asSystem('erp_batch', { id: room.idOf('L1'), expires_on: day(-1) });
    expect(await room.issues.post(id)).toMatchObject(refusedIssue('BATCH_EXPIRED'));
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 5 });
  });

  it('a draft of it takes nothing that is free, and is on its way to its material (rule 112)', async () => {
    const hold = await aside('LEG', 10, 6);
    const [order, other] = [await room.work(1, [['LEG', 5]], { reserve_stock: 'by_hand' }), await room.work(1, [['LEG', 5]], { reserve_stock: 'by_hand' })];
    await drafted(hold, order.id, 2);
    // The other order is offered all four that are free.
    const theirs = await room.issues.issueMaterials(other.id);
    expect(await room.issues.linesOf(theirs.id)).toEqual([[1, 'LEG', null, 4]]);
    expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue/${theirs.id}`)).toMatchObject({ ok: true });
    // Its own needs five less the two that are on their way.
    const own = await room.issues.issueMaterials(order.id);
    expect(await room.issues.linesOf(own.id)).toEqual([[1, 'LEG', null, 3]]);
  });

  it('Fill in Batches leaves the line of a hold as it is', async () => {
    await room.batch('GLUE', 'L1');
    const hold = await aside('GLUE', 10, 4, 'L1');
    const order = await room.work(1, [['GLUE', 10]]);
    const id = await drafted(hold, order.id);
    await room.issues.addIssueLine(id, { item: 'GLUE', quantity: 6 });
    expect(await room.issues.fillIn(id)).not.toHaveProperty('code');
    expect((await room.issues.lines(id)).map(({ batch, quantity, hold: named }) => [room.codeOf(batch), Number(quantity), named])).toEqual([['L1', 4, hold], ['L1', 6, null]]);
    expect(await room.issues.post(id)).not.toHaveProperty('code');
    expect(await stock('GLUE', 'MAIN', 'L1')).toEqual([0, 0, 0]);
  });

  it('a draft of it takes nothing of the receipt line that Return to Supplier offers (rule 213)', async () => {
    await room.receive('MAIN', [{ item: 'PANEL', quantity: 20 }], { reason: 'opening_stock' });
    const bought = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: bought.lines[0], quantity: 10 }] });
    const { hold } = await room.finishedOf(receipt.lines[0], 8);
    // While the eight are scrapped, six others go back. Then the scrapping is reversed: eight are held, and four are left of the receipt line.
    const scrap = await room.decide(hold, 'scrap');
    const early = await room.draftReturn('purchase', receipt, { lines: [{ of: receipt.lines[0], quantity: 6 }] });
    expect(await room.postGoods('purchase', early)).toMatchObject({ ok: true });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', scrap.data.id, 'manager')).toMatchObject({ ok: true });
    const order = await room.work(8, [['PANEL', 1]], { reserve_stock: 'by_hand' });
    const issue = await drafted(hold, order.id, 3);
    const back = await room.decide(hold, 'back');
    expect(await room.goodsLines('purchase', back.data)).toMatchObject([{ quantity: 4 }]);
    // Eight less the three and the four: one is on no draft.
    expect((await lineOf(await drafted(hold, order.id))).quantity).toBe(1);
    expect(await room.issues.post(issue)).not.toHaveProperty('code');
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 1 });
  });

  it('drafts that have more than what is left are named, by Rework and by Return to Supplier (EX-06-125)', async () => {
    const hold = await aside('LEG', 97, 97);
    const order = await room.work(1, [['LEG', 97]], { reserve_stock: 'by_hand' });
    const back = await room.decide(hold, 'back', 45, { supplier: room.idOf('BOARDMILL') });
    const issue = await drafted(hold, order.id, 40);
    expect(await room.decide(hold, 'use', 67, { note: 'Good enough' })).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'scrap', 10)).toMatchObject({ ok: true });
    const onDrafts = refused('HOLD_HAS_LESS', '20 LEG are left on ' + (await numberOf(hold)), '85 are on these drafts already', back.data.document_number, (await room.rows('erp_material_issue', { id: issue }))[0].issue_number);
    for (const quantity of [undefined, 1]) {
      expect(await room.rework(hold, order.id, quantity)).toMatchObject(onDrafts);
      expect(await room.decide(hold, 'back', quantity, { supplier: room.idOf('BOARDMILL') })).toMatchObject(onDrafts);
    }
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 20 });
  });

  it('pieces at an operation are repaired there', async () => {
    const order = await room.work(5, [['LEG', 4]]);
    const operation = await room.create('production', 'erp_work_order_operation', { work_order: (await room.work(1, [], { release: false })).id, operation_number: 10, name: 'Weld' });
    const { id } = await room.asSystem('erp_hold', { kind: 'pieces', status: 'open', item: room.idOf('DESK'), unit: UNITS.piece, work_order: order.id, operation: operation.id, quantity: 2, left_quantity: 2, reason: 'work', responsible: room.people.Ana });
    expect(await room.rework(id, order.id)).toMatchObject(refused('DECISION_NOT_FOR_PIECES', 'Repair them there'));
    await room.asSystem('erp_hold', { id, status: 'decided', left_quantity: 0 });
  });
});
