import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openApprovalRoom, type ApprovalRoom } from '../approvals/approval-room';
import type { Role } from '../fixtures/stock-company';
import { correcting } from './acts';

const MOVEMENT = 'erp_stock_movement';

/** Rule 408 of docs/stages/07/design.md: where approvals are switched on, the draft asks for one anew. */
describe('Correct, on a document that was approved', () => {
  let room: ApprovalRoom & ReturnType<typeof correcting>;
  beforeAll(async () => {
    const approvals = await openApprovalRoom();
    room = { ...approvals, ...correcting(approvals) };
    await room.person('BOSS', []);
    await room.person('CARL', ['erp_stock_clerk'], false);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.approvalsAreInStep();
    await room.addsUp();
  });

  it.each([['issue', { type: 'issue', from: 'MAIN' }], ['transfer', { type: 'transfer', from: 'MAIN', to: 'SHOP' }]] as const)('the draft of an %s asks anew', async (kind, movement) => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.rules({ [kind]: [{ approvers: ['BOSS'] }] });
    const { id } = await room.draft({ ...movement, lines: [{ item: 'DESK', quantity: 4 }] }, 'CARL' as Role);
    expect(await room.pressed(kind, id, 'CARL')).toBe('asks BOSS');
    await room.approve(kind, id);
    expect(await room.pressed(kind, id, 'CARL')).toBe('went on');
    const { draft } = await room.corrected(MOVEMENT, { id });
    expect(draft.approval ?? null).toBeNull();
    expect(await room.pressed(kind, draft.id, 'CARL')).toBe('asks BOSS');
    expect((await room.rows(MOVEMENT, { id: draft.id }))[0].status).toBe('draft');
    await room.approve(kind, draft.id);
    expect(await room.pressed(kind, draft.id, 'CARL')).toBe('went on');
  });
});
