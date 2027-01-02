import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { turn } from '../../src/data/turn';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { openApprovalRoom, type ApprovalRoom } from './approval-room';

/** What an asking button does when the platform opens no request, and when an AI agent presses it: rules 343 and 345 of docs/stages/07/design.md, and *Screens*. */
describe('Asking for an approval', () => {
  let room: ApprovalRoom;
  /** Whether the assistant of the platform makes the calls, for the person whose rights they have. */
  let assistant = false;
  beforeAll(async () => {
    // A customer can switch a flow off, and then nobody is asked.
    room = await openApprovalRoom({ ...config, flows: (config.flows as { name: string }[]).filter(({ name }) => name !== 'erp_purchase_order_approval') } as unknown as typeof config);
    const engine = room.stack.kernel.getService<any>('objectql');
    const createContext = engine.createContext.bind(engine);
    engine.createContext = (context: Record<string, unknown>) => createContext(assistant && context?.isSystem ? { ...context, performedBy: { agentId: 'assistant' } } : context);
    for (const name of ['BOSS', 'CHIEF']) await room.person(name, ['erp_sales']);
    await room.person('SAM', ['erp_sales'], false);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    assistant = false;
    await room.empty();
  });
  const sold = () => room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 6000 }] }, 'SAM' as Role);

  it('says that nobody could be asked, and leaves the order as it was', async () => {
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
    const { id, number } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] });
    for (const _ of ['first', 'second'])
      expect(await room.confirm('purchase_order', id, 'purchasing')).toMatchObject({ ok: false, code: 'APPROVAL_NOT_STARTED', message: `Nobody could be asked to approve ${number}, and it is as it was before. Press again. If that does not help, tell your administrator.` });
    expect(await room.head('purchase_order', id)).toMatchObject({ status: 'draft', approval: null, to_go_on: false });
    expect(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order/${id}`, { note: 'still a draft' })).toMatchObject({ ok: true });
  });

  it('whoever had Settings open before a row of Approvals was saved saves it afterwards, and is not told that it was changed', async () => {
    await room.stack.seed('erp_turn', turn[0].records); // as every installation has it
    const [{ id, updated_at: expectedVersion }] = await room.rows('erp_settings');
    await room.rules({ sales_order: [{ above: 5000, approvers: ['BOSS'] }] });
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_settings/${id}`, { own_documents_too: false, expectedVersion })).toMatchObject({ ok: true });
  });

  it('a company whose row for the turns is not there takes its Settings for it, so that two still come one after another', async () => {
    const engine = room.stack.kernel.getService<any>('objectql');
    await engine.delete('erp_turn', { where: { key: 'closing' }, multi: true, context: { isSystem: true } });
    const settings = async () => new Date((await room.rows('erp_settings'))[0].updated_at).getTime();
    const before = await settings();
    await room.rules({ sales_order: [{ above: 5000, approvers: ['BOSS'] }] });
    expect(await settings()).toBeGreaterThan(before);
  });

  it('an assistant of an approver asks somebody else, and never approves by pressing', async () => {
    await room.rules({ sales_order: [{ above: 5000, approvers: ['BOSS', 'CHIEF'] }] });
    const { id } = await sold();
    assistant = true;
    expect(await room.pressed('sales_order', id, 'BOSS')).toBe('asks CHIEF');
    expect(await room.head('sales_order', id)).toMatchObject({ status: 'draft', approved_by: null, asked_by: room.personId('BOSS') });
  });

  it('an assistant asks also without the window of a page, and where an approval no longer covers the order', async () => {
    await room.rules({ sales_order: [{ above: 5000, approvers: ['BOSS', 'CHIEF'] }] });
    const { id, lines } = await sold();
    expect(await room.pressed('sales_order', id, 'SAM')).toBe('asks BOSS, CHIEF');
    await room.approve('sales_order', id, 'CHIEF');
    expect(await room.call('SAM' as Role, 'PATCH', `/data/erp_sales_order_line/${lines[0]}`, { quantity: 2 })).toMatchObject({ ok: true });
    assistant = true;
    expect(await room.pressed('sales_order', id, 'BOSS', {})).toBe('asks CHIEF');
  });

  it('is refused where nobody else can approve, and the person presses the button', async () => {
    await room.rules({ sales_order: [{ above: 5000, approvers: ['BOSS'] }] });
    const { id, number } = await sold();
    assistant = true;
    expect(await room.confirm('sales_order', id, 'BOSS')).toMatchObject({ ok: false, code: 'NO_OTHER_APPROVER', message: expect.stringContaining(number) });
    assistant = false;
    expect(await room.pressed('sales_order', id, 'BOSS')).toBe('went on');
    expect(await room.head('sales_order', id)).toMatchObject({ status: 'confirmed', approved_by: room.personId('BOSS') });
  });

  it('an assistant confirms what needs no approval', async () => {
    const { id } = await sold();
    assistant = true;
    expect(await room.pressed('sales_order', id, 'SAM')).toBe('went on');
  });
});
