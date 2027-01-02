import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { openApprovalRoom, type ApprovalRoom } from './approval-room';

/** Rules 341, 345 and 346 of docs/stages/07/design.md where the examples say nothing: each of these would go on if one comparison were left out. */
describe('What does not count as approved', () => {
  let room: ApprovalRoom;
  beforeAll(async () => {
    room = await openApprovalRoom();
    for (const name of ['BOSS', 'CHIEF']) await room.person(name, []);
    await room.person('ANNA', ['erp_purchasing'], false);
    await room.person('CARL', ['erp_stock_clerk'], false);
    room.know('YARD', (await room.create('masterData', 'erp_warehouse', { code: 'YARD', name: 'Yard', keeper: room.personId('BOSS') })).id);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.approvalsAreInStep();
    await room.addsUp();
  });
  const saved = async (answer: Promise<{ ok: boolean; message?: string; data?: any }>): Promise<any> => {
    const { ok, message, data } = await answer;
    expect(ok, message).toBe(true);
    return data?.record ?? data;
  };

  it('rule 346: an approved transfer asks again when it goes to another warehouse', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.rules({ transfer: [{ approvers: ['BOSS'] }] });
    const { id } = await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 3 }] }, 'CARL' as Role);
    expect(await room.pressed('transfer', id, 'CARL')).toBe('asks BOSS');
    await room.approve('transfer', id);
    await saved(room.call('CARL' as Role, 'PATCH', `/data/erp_stock_movement/${id}`, { to_warehouse: room.idOf('YARD') }));
    expect(await room.pressed('transfer', id, 'CARL')).toBe('asks BOSS');
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
  });

  it('rule 345: the approval of somebody whose position Approver has ended does not count, and they are not asked', async () => {
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS', 'CHIEF'] }] });
    const { id } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS, CHIEF');
    await room.approve('purchase_order', id);
    const engine = room.stack.kernel.getService<any>('objectql');
    const until = (valid_until: string | null) => engine.update('sys_user_position', { valid_until }, { where: { user_id: room.personId('BOSS'), position: 'erp_approver' }, multi: true, context: { isSystem: true } });
    await until(new Date(Date.now() - 60_000).toISOString());
    try {
      expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks CHIEF (again_no_approver: BOSS)');
    } finally {
      await until(null);
    }
  });

  it('rule 345: an approval by whoever asked does not count, also where the platform would let it through', async () => {
    await room.person('DAN', ['erp_purchasing']);
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
    const { id } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
    expect(await room.pressed('purchase_order', id, 'DAN')).toBe('asks BOSS');
    await room.answered('purchase_order', id, 'DAN', 'recall');
    // What the flow writes after an answer, as if the platform had let DAN decide.
    const { asked_version } = await room.head('purchase_order', id);
    await room.write('erp_purchase_order', { id, approval: 'approved', approved_version: asked_version, approved_by: room.personId('DAN'), approved_at: new Date().toISOString(), to_go_on: true });
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS (again_writer: DAN)');
    // An approval that nobody was asked for is what the check after each test looks for.
    await room.empty();
  });

  it('rule 346: an approved order asks again when a line names another item', async () => {
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
    const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS');
    await room.approve('purchase_order', id);
    await saved(room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { item: room.idOf('TOP') }));
    // Another item empties the price, so it is entered again: the same quantity at the same price.
    await saved(room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { price: 100 }));
    const [now] = await room.rows('erp_purchase_order_line', { purchase_order: id });
    expect([now.item, Number(now.quantity), Number(now.price)]).toEqual([room.idOf('TOP'), 20, 100]);
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS');
  });

  it('rule 345: Their Own Documents Too is for the approvers of the row, not for a writer who the request was handed on to', async () => {
    await room.person('WILL', ['erp_purchasing']);
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
    await room.ownDocumentsToo(true);
    const { id } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'WILL' as Role);
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS');
    const [request] = await room.requests('purchase_order', id);
    await saved(room.call('BOSS' as Role, 'POST', `/approvals/requests/${request.id}/reassign`, { to: room.personId('WILL') }));
    await room.answered('purchase_order', id, 'WILL', 'approve');
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS (again_writer: WILL)');
  });

  describe('rule 345: an administrator of the organization who wrote the order', () => {
    beforeAll(async () => {
      await room.person('ADA', ['erp_purchasing']);
      await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('ADA'), permission_set: 'organization_admin' }]);
      await room.person('DEAN', []);
    });
    const withSwitch = async (on: boolean, approvers = ['ADA', 'BOSS']) => {
      await room.rules({ purchase_order: [{ above: 1000, approvers }] });
      await room.ownDocumentsToo(on);
    };
    /** An order that ADA wrote, or somebody else, and that ANNA has asked about. */
    const asked = async (of: string, by = 'ADA') => {
      const { id } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, by as Role);
      expect(await press(id)).toBe(`asks ${of}`);
      return id;
    };
    const press = (id: string) => room.pressed('purchase_order', id, 'ANNA');
    /** Hands on a place of the open request: their own, or that of somebody else. */
    const handOn = async (id: string, by: string, to: string, from?: string) => {
      const [{ id: request }] = (await room.requests('purchase_order', id)).filter(({ status }) => status === 'pending');
      await saved(room.call(by as Role, 'POST', `/approvals/requests/${request}/reassign`, { to: room.personId(to), ...(from ? { from: room.personId(from) } : {}) }));
    };
    /** ADA is no Approver while this runs. */
    const withoutPosition = async (run: () => Promise<void>) => {
      await room.stopApprover('ADA');
      try {
        await run();
      } finally {
        await room.makeApprover('ADA');
      }
    };

    it('approves it as Approver of the row, with the switch on', async () => {
      await withSwitch(true);
      const id = await asked('ADA, BOSS');
      await room.approve('purchase_order', id, 'ADA');
      expect(await press(id)).toBe('went on');
    });

    it('does not approve it without the position, and approves what others wrote', async () => {
      await withSwitch(true);
      await withoutPosition(async () => {
        const id = await asked('BOSS');
        await room.approve('purchase_order', id, 'ADA');
        expect(await press(id)).toBe('asks BOSS (again_writer: ADA)');
        const other = await asked('BOSS', 'ANNA');
        await room.approve('purchase_order', other, 'ADA');
        expect(await press(other)).toBe('went on');
      });
    });

    it('does not approve it either when the position is given back before the next press', async () => {
      await withSwitch(true);
      let id = '';
      await withoutPosition(async () => {
        id = await asked('BOSS');
        await room.approve('purchase_order', id, 'ADA');
      });
      expect(await press(id)).toBe('asks ADA, BOSS (again_writer: ADA)');
    });

    it('has approved it, and the position ends after that', async () => {
      await withSwitch(true);
      const id = await asked('ADA, BOSS');
      await room.approve('purchase_order', id, 'ADA');
      await withoutPosition(async () => expect(await press(id)).toBe('asks BOSS (again_no_approver: ADA)'));
    });

    it('hands the request on without the position', async () => {
      await withSwitch(true);
      await withoutPosition(async () => {
        const id = await asked('BOSS');
        await handOn(id, 'ADA', 'CHIEF');
        await room.approve('purchase_order', id, 'CHIEF');
        expect(await press(id)).toBe('asks BOSS (again_handed_on: CHIEF)');
      });
    });

    it('hands on their own place, which counts, and then that of somebody else, which does not', async () => {
      await withSwitch(true);
      const own = await asked('ADA, BOSS');
      await handOn(own, 'ADA', 'CHIEF');
      await room.approve('purchase_order', own, 'CHIEF');
      expect(await press(own)).toBe('went on');
      const both = await asked('ADA, BOSS');
      await handOn(both, 'ADA', 'DEAN');
      await handOn(both, 'ADA', 'CHIEF', 'BOSS');
      await room.approve('purchase_order', both, 'CHIEF');
      expect(await press(both)).toBe('asks ADA, BOSS (again_handed_on: CHIEF)');
    });

    it.each([false, true])('hands on the place of somebody else while they have one themselves, with the switch %s', async (on) => {
      await withSwitch(on, ['BOSS', 'CHIEF']);
      const id = await asked('BOSS, CHIEF');
      await handOn(id, 'BOSS', 'ADA');
      await handOn(id, 'ADA', 'DEAN', 'CHIEF');
      await room.approve('purchase_order', id, 'DEAN');
      expect(await press(id)).toBe('asks BOSS, CHIEF (again_handed_on: DEAN)');
    });
  });

  describe('rule 345: an approval that did not count at a press does not count later either', () => {
    beforeAll(async () => {
      await room.person('DORA', ['erp_purchasing']);
      await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('DORA'), permission_set: 'organization_admin' }]);
    });
    const press = (id: string) => room.pressed('purchase_order', id, 'ANNA');
    const approvalOf = async (id: string) => {
      const { status, approval, approved_by, approved_at, approved_version } = await room.head('purchase_order', id);
      return { status, approval, approved_by, approved_at, approved_version };
    };
    const NONE = { approved_by: null, approved_at: null, approved_version: null };

    it.each(['after it was asked about again', 'after it went on without a question'])('%s', async (when) => {
      await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
      const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
      const quantity = (value: number) => saved(room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { quantity: value }));
      await saved(room.call('DORA' as Role, 'PATCH', `/data/erp_purchase_order/${id}`, { note: 'soon' }));
      expect(await press(id)).toBe('asks BOSS');
      await room.approve('purchase_order', id, 'DORA');
      if (when === 'after it was asked about again') {
        expect(await press(id)).toBe('asks BOSS (again_writer: DORA)');
        expect(await approvalOf(id)).toEqual({ status: 'draft', approval: 'pending', ...NONE });
        await room.answered('purchase_order', id, 'ANNA', 'recall');
      }
      await quantity(9);
      expect(await press(id)).toBe('went on');
      expect(await approvalOf(id)).toEqual({ status: 'confirmed', approval: when === 'after it was asked about again' ? 'recalled' : null, ...NONE });
      await saved(room.press('erp_purchase_order', 'erp_reopen_purchase_order', id, 'ANNA' as Role));
      await quantity(20);
      expect(await press(id)).toBe('asks BOSS');
    });

    it.each(['asked for', 'given by pressing'])('and who gave it stays on an order that has gone on by it: %s', async (how) => {
      await room.rules({ purchase_order: [{ above: 1000, approvers: ['DORA', 'BOSS'] }] });
      const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
      const quantity = (value: number) => saved(room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { quantity: value }));
      const reopen = () => saved(room.press('erp_purchase_order', 'erp_reopen_purchase_order', id, 'ANNA' as Role));
      if (how === 'asked for') {
        expect(await press(id)).toBe('asks BOSS, DORA');
        await room.approve('purchase_order', id, 'DORA');
      }
      expect(await room.pressed('purchase_order', id, how === 'asked for' ? 'ANNA' : 'DORA')).toBe('went on');
      const before = await approvalOf(id);
      expect(before).toMatchObject({ status: 'confirmed', approval: how === 'asked for' ? 'approved' : null, approved_by: room.personId('DORA') });
      await reopen();
      await quantity(15);
      await saved(room.call('DORA' as Role, 'PATCH', `/data/erp_purchase_order/${id}`, { note: 'soon' }));
      expect(await press(id)).toBe('went on');
      expect(await approvalOf(id)).toEqual({ ...before, approved_version: null });
      // Within what was approved then, and more than what went on last.
      await reopen();
      await quantity(18);
      expect(await press(id)).toBe('asks BOSS, DORA');
      expect(await approvalOf(id)).toEqual({ status: 'draft', approval: 'pending', ...NONE });
    });

    it('also where an assistant presses, which approves nothing by that', async () => {
      await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
      const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
      await saved(room.call('DORA' as Role, 'PATCH', `/data/erp_purchase_order/${id}`, { note: 'soon' }));
      expect(await press(id)).toBe('asks BOSS');
      await room.approve('purchase_order', id, 'DORA');
      await saved(room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { quantity: 9 }));
      const engine = room.stack.kernel.getService<any>('objectql');
      const { createContext } = engine;
      engine.createContext = (context: Record<string, unknown>) => createContext.call(engine, context?.isSystem ? { ...context, performedBy: { agentId: 'assistant' } } : context);
      try {
        expect(await press(id)).toBe('went on');
      } finally {
        engine.createContext = createContext;
      }
      expect(await approvalOf(id)).toEqual({ status: 'confirmed', approval: null, ...NONE });
    });
  });

  describe('rule 345: the same for a purchase request and an issue', () => {
    beforeAll(async () => {
      await room.person('DREW', ['erp_purchasing', 'erp_stock_clerk'], false);
      await room.person('HAL', []);
      await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('DREW'), permission_set: 'organization_admin' }]);
    });
    const shownOf = async (kind: 'purchase_request' | 'issue', id: string) => {
      const { status, approval, approved_by, approved_at, approved_version } = await room.head(kind, id);
      return { status, approval, approved_by, approved_at, approved_version };
    };
    const NONE = { approved_by: null, approved_at: null, approved_version: null };

    it('a request that is withdrawn and submitted again', async () => {
      await room.rules({ purchase_request: [{ approvers: ['BOSS', 'CHIEF'] }] });
      const { id, lines } = await room.wanted([['DESK', 1]], 'DREW' as Role);
      const submit = () => room.pressed('purchase_request', id, 'DREW');
      const withdraw = () => saved(room.ask('withdraw', id, {}, 'DREW' as Role));
      expect(await submit()).toBe('asks BOSS, CHIEF');
      const [request] = await room.requests('purchase_request', id);
      await saved(room.call('DREW' as Role, 'POST', `/approvals/requests/${request.id}/reassign`, { to: room.personId('HAL'), from: room.personId('BOSS') }));
      await room.approve('purchase_request', id, 'HAL');
      expect(await submit()).toBe('asks BOSS, CHIEF (again_handed_on: HAL)');
      expect(await shownOf('purchase_request', id)).toEqual({ status: 'draft', approval: 'pending', ...NONE });
      await room.approve('purchase_request', id);
      expect(await submit()).toBe('went on');
      const before = await shownOf('purchase_request', id);
      expect(before).toMatchObject({ status: 'submitted', approval: 'approved', approved_by: room.personId('BOSS') });
      await withdraw();
      await room.stopApprover('BOSS');
      try {
        expect(await submit()).toBe('went on');
      } finally {
        await room.makeApprover('BOSS');
      }
      expect(await shownOf('purchase_request', id)).toEqual({ ...before, approved_version: null });
      await withdraw();
      await saved(room.call('DREW' as Role, 'PATCH', `/data/erp_purchase_request_line/${lines[0]}`, { quantity: 2 }));
      expect(await submit()).toBe('asks BOSS, CHIEF');
      expect(await shownOf('purchase_request', id)).toEqual({ status: 'draft', approval: 'pending', ...NONE });
    });

    it.each(['is asked about again', 'goes on without a question'])('an issue that %s', async (then) => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      await room.rules({ issue: [{ approvers: ['BOSS'] }] });
      const { id } = await room.draft({ type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ item: 'DESK', quantity: 2 }] }, 'DREW' as Role);
      const post = () => room.pressed('issue', id, 'CARL');
      expect(await post()).toBe('asks BOSS');
      await room.approve('issue', id, 'DREW');
      if (then === 'is asked about again') {
        expect(await post()).toBe('asks BOSS (again_writer: DREW)');
        expect(await shownOf('issue', id)).toEqual({ status: 'draft', approval: 'pending', ...NONE });
        await room.approve('issue', id);
      } else await room.changeRule({ kind: 'issue' }, { active: false });
      expect(await post()).toBe('went on');
      expect(await shownOf('issue', id)).toMatchObject(then === 'is asked about again' ? { status: 'posted', approval: 'approved', approved_by: room.personId('BOSS') } : { status: 'posted', approval: null, ...NONE });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 8 });
    });
  });

  it('rule 346: an approved issue asks again when the same number is in a larger unit', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 1000 }]);
    await room.rules({ issue: [{ approvers: ['BOSS'] }] });
    const { id, lines } = await room.draft({ type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ item: 'SCREW', quantity: 2 }] }, 'CARL' as Role);
    expect(await room.pressed('issue', id, 'CARL')).toBe('asks BOSS');
    await room.approve('issue', id);
    await saved(room.call('CARL' as Role, 'PATCH', `/data/erp_stock_movement_line/${lines[0]}`, { unit: 'XBX' }));
    expect(await room.pressed('issue', id, 'CARL')).toBe('asks BOSS');
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 1000 });
  });

  it('rule 341: the position Approver of another organization does not count', async () => {
    await room.person('OTTO', [], false);
    await room.stack.seed('sys_user_position', [{ user_id: room.personId('OTTO'), position: 'erp_approver', organization_id: 'org_of_somebody_else' }]);
    const answer = await room.rule('purchase_order', { above: 1000, approvers: ['OTTO'] });
    expect([answer.ok, answer.message]).toEqual([false, 'otto cannot approve yet. Give them the position Approver first, or choose somebody else.']);
  });

  it('rule 346: an approved request asks again when it gets another line in words', async () => {
    await room.person('EVE', [], false);
    await room.rules({ purchase_request: [{ approvers: ['BOSS'] }] });
    const { id } = await room.wanted([[null, 2, { description: 'desk lamp' }]], 'EVE' as Role);
    expect(await room.pressed('purchase_request', id, 'EVE')).toBe('asks BOSS');
    await room.approve('purchase_request', id);
    await room.create('EVE' as Role, 'erp_purchase_request_line', { purchase_request: id, quantity: 40, description: 'office chair' });
    expect(await room.pressed('purchase_request', id, 'EVE')).toBe('asks BOSS');
  });
});
