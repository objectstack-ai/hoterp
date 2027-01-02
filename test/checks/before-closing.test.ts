import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openClosing, type Closingroom } from '../costs/closing-room';
import { correcting } from '../correct/acts';
import { day } from '../fixtures/stock-company';

/** Rule 403 of docs/stages/07/design.md: what a closing asks of the check. */
describe('Before a closing', () => {
  let room: Closingroom;
  beforeAll(async () => { room = await openClosing(); });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.start();
    for (const object of ['erp_difference', 'erp_check_notice', 'erp_check']) await room.remove(object);
  });
  const closeStock = (through: number, closed_anyway?: boolean) => room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(through), ...(closed_anyway && { closed_anyway }) });
  const closeAccounts = (through: number, close_anyway?: boolean) => room.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: day(through), ...(close_anyway && { close_anyway }) } });
  const work = async () => expect(await room.run('erp_work_on_checks')).toBeUndefined();
  const pressed = async () => expect(await room.call('manager', 'POST', '/actions/erp_stock_closing/erp_check_before_closing', { params: {} })).toMatchObject({ ok: true });
  const newest = async (object: string) => (await room.rows(object)).sort((a, b) => Number(b.turn) - Number(a.turn))[0];
  // A save that a hook refuses comes back with the platform's code.
  const NOT = (code: string, message: string) => ({ ok: false, status: 409, code, message: expect.stringContaining(message) });
  const older = async (hours: number, values = {}) => {
    const [check] = await room.rows('erp_check');
    const at = (value: unknown) => new Date(Number(new Date(value as string)) - hours * 3_600_000).toISOString();
    await room.write('erp_check', { id: check.id, asked_at: at(check.asked_at), ...(check.ended_at && { ended_at: at(check.ended_at) }), ...values });
  };

  it('stock is closed when a check was done in the last 24 hours, and reopened without one', async () => {
    expect(await closeStock(-5, true)).toMatchObject(NOT('RESOURCE_CONFLICT', 'Press Check Now'));
    expect(await room.rows('erp_check')).toEqual([]);
    await pressed();
    expect(await closeStock(-5, true)).toMatchObject(NOT('RESOURCE_CONFLICT', 'is being compared'));
    await work();
    expect(await closeStock(-5, true)).toMatchObject({ ok: true });
    // Nothing was passed over, so nothing is kept of the tick.
    expect(await newest('erp_stock_closing')).toMatchObject({ closed_anyway: false, open_differences: 0, open_corrections: 0, not_checked: false });
    await older(25);
    expect(await closeStock(-4)).toMatchObject(NOT('RESOURCE_CONFLICT', 'Press Check Now'));
    expect(await closeStock(-6)).toMatchObject({ ok: true });
    // Whoever reopens passes nothing over, whatever is sent.
    expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(-7), closed_anyway: true, open_differences: 99, open_corrections: 99, not_checked: true })).toMatchObject({ ok: true });
    expect(await newest('erp_stock_closing')).toMatchObject({ closed_anyway: false, open_differences: 0, open_corrections: 0, not_checked: false });
  });

  it('a check of the last 24 hours counts, also when a newer one failed (EX-07-283)', async () => {
    await pressed();
    await work();
    await older(3);
    await room.stack.seed('erp_check', [{ status: 'failed', failed_because: 'stopped', why: 'button', all_lines: true, tries: 3, attempt: 4, asked_at: new Date(Date.now() - 3_600_000).toISOString(), ended_at: new Date().toISOString() }]);
    expect(await closeStock(-5)).toMatchObject({ ok: true });
    expect(await newest('erp_stock_closing')).toMatchObject({ closed_anyway: false, not_checked: false });
  });

  it('accounts ask for the check themselves', async () => {
    await pressed();
    await work();
    expect(await closeStock(-2)).toMatchObject({ ok: true });
    await older(25);
    expect(await closeAccounts(-3)).toMatchObject(NOT('ACCOUNTS_NOT_CLOSED', 'Try again in some minutes'));
    expect(await room.rows('erp_check', { slot: 'now' })).toMatchObject([{ why: 'closing', status: 'waiting' }]);
    expect(await closeAccounts(-3)).toMatchObject(NOT('ACCOUNTS_NOT_CLOSED', 'is being compared'));
    await work();
    expect(await closeAccounts(-3)).toMatchObject({ ok: true });
    await older(25);
    expect(await closeAccounts(-4)).toMatchObject({ ok: true, data: { reopened: day(-4) } });
  });

  it('a check that failed or does not end, and differences, ask for Close Anyway, which is kept', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date: day(-9) });
    await room.valued();
    await pressed();
    await older(3);
    expect(await closeStock(-5)).toMatchObject(NOT('RESOURCE_CONFLICT', 'does not end'));
    expect(await closeStock(-5, true)).toMatchObject({ ok: true });
    expect(await newest('erp_stock_closing')).toMatchObject({ closed_anyway: true, open_differences: 0, not_checked: true });
    await older(0, { status: 'failed', slot: null });
    expect(await closeStock(-4)).toMatchObject(NOT('RESOURCE_CONFLICT', 'failed'));

    const [cost] = await room.rows('erp_item_cost');
    await room.write('erp_item_cost', { id: cost.id, value: 51 });
    await pressed();
    await work();
    // Of money, so it is nothing to stock.
    expect(await closeStock(-4)).toMatchObject({ ok: true });
    expect(await closeAccounts(-5)).toMatchObject(NOT('ACCOUNTS_NOT_CLOSED', 'not what the ledger gives: 1'));
    expect(await closeAccounts(-5, true)).toMatchObject({ ok: true });
    expect(await newest('erp_accounts_closing')).toMatchObject({ closed_anyway: true, open_differences: 1, not_checked: false });
  });

  it('EX-07-281: corrections that are not posted are named, and passed over with Close Anyway only', async () => {
    const { corrected } = correcting(room);
    const { receipt } = await room.bought(10, 100, -3);
    const { draft } = await corrected('erp_purchase_receipt', receipt);
    // Its own day says nothing: the goods are missing since the day of the reversal.
    expect(await room.call('manager', 'PATCH', `/data/erp_purchase_receipt/${draft.id}`, { receipt_date: day(0) })).toMatchObject({ ok: true });
    await room.valued();
    await pressed();
    await work();
    expect(await closeStock(-4)).toMatchObject({ ok: true });
    expect(await closeStock(-1)).toMatchObject(NOT('RESOURCE_CONFLICT', `Corrections that are not posted: ${draft.receipt_number}.`));
    expect(await closeStock(-1, true)).toMatchObject({ ok: true });
    expect(await newest('erp_stock_closing')).toMatchObject({ closed_anyway: true, open_differences: 0, open_corrections: 1, not_checked: false });
    expect(await closeAccounts(-1)).toMatchObject(NOT('ACCOUNTS_NOT_CLOSED', `Corrections that are not posted: ${draft.receipt_number}.`));
    expect(await closeAccounts(-1, true)).toMatchObject({ ok: true });
    expect(await newest('erp_accounts_closing')).toMatchObject({ closed_anyway: true, open_differences: 0, open_corrections: 1, not_checked: false });
  });

  it('a correction of a bill is asked for by the accounts alone', async () => {
    const { corrected } = correcting(room);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date: day(-9) });
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, price: 110 }] });
    await room.delivered({ with: 'NORTH', date: day(-6), lines: [{ for: order.lines[0], quantity: 2 }] });
    const [bill] = await room.made(room.bill(order));
    expect(await room.editBill(bill, { bill_date: day(-5) })).toMatchObject({ ok: true });
    await room.posted(bill);
    const { draft } = await corrected('erp_sales_bill', bill);
    await room.valued();
    await pressed();
    await work();
    expect(await closeStock(-1)).toMatchObject({ ok: true });
    expect(await closeAccounts(-6)).toMatchObject({ ok: true });
    expect(await closeAccounts(-1)).toMatchObject(NOT('ACCOUNTS_NOT_CLOSED', `Corrections that are not posted: ${draft.bill_number}.`));
    await room.posted(draft as never);
    expect(await closeAccounts(-1)).toMatchObject({ ok: true });
    expect(await newest('erp_accounts_closing')).toMatchObject({ closed_anyway: false, open_corrections: 0 });
  });

  it('an open item that is wrong is told with its amounts only to whoever works with money, and a source that cannot be right is not taken over', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date: day(-9) });
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, price: 110 }] });
    await room.delivered({ with: 'NORTH', date: day(-6), lines: [{ for: order.lines[0], quantity: 2 }] });
    const [bill] = await room.made(room.bill(order));
    await room.posted(bill);
    await room.valued();
    const [item] = await room.rows('erp_receivable');
    await room.write('erp_receivable', { id: item.id, open_amount: 219 });
    await pressed();
    await work();
    const notices = (await room.rows('erp_check_notice')).map(({ message }) => String(message));
    expect(notices.filter((message) => message.includes('219.00'))).not.toEqual([]);
    const silent = notices.filter((message) => !message.includes('219.00'));
    // The owner of the organization only administers.
    expect(silent).toEqual([expect.stringContaining('Open')]);
    expect(silent[0]).not.toContain('220.00');

    // More open than the bill asks for.
    const [entry] = await room.rows('erp_receivable_entry');
    await room.write('erp_receivable_entry', { id: entry.id, amount: 300 });
    const _selectedIds = (await room.rows('erp_difference', { status: 'open' })).map(({ id }) => id);
    const answer = await room.call('accountsManager', 'POST', '/actions/erp_difference/erp_rebuild', { params: { _selectedIds, note: 'Asked' } });
    expect(answer.data).toMatchObject({ rebuilt: 0, not_rebuilt: [{ why: expect.stringContaining('cannot be right') }] });
    expect(Number((await room.rows('erp_receivable'))[0].open_amount)).toBe(219);
    await room.write('erp_receivable_entry', { id: entry.id, amount: entry.amount });
    await room.write('erp_receivable', { id: item.id, open_amount: item.open_amount });
  });
});
