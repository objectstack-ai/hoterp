import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences } from '../kit/ledger';
import { runStockroom } from '../movements/stockroom';
import { askOverMcp, reversing } from '../reverse/reversing';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};

describe('Reversing and copying with several people at once', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let managers: User[];
  let reverse: ReturnType<typeof reversing>['reverse'];
  let copy: ReturnType<typeof reversing>['copy'];
  beforeAll(async () => {
    room = await runStockroom();
    managers = await room.app.users(20, 'erp_stock_manager');
    ({ reverse, copy } = reversing(room));
  });
  afterAll(async () => {
    if (room) expect(await ledgerDifferences(room.app.database, TABLES)).toEqual([]);
    await room?.close();
  });

  /** An item of its own for each story, so that it starts with empty stock. */
  let items = 0;
  const newDesk = async (inMain = 0) => {
    const code = `DESK-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  const onHand = async (item: string, warehouse = 'MAIN') => (await room.onHand())[`${item} ${warehouse}`] ?? 0;
  const rowsOf = async (item: string) => (await room.ledger()).filter((row) => row.item === item).map(({ quantity }) => quantity);

  it('EX-01-38 One movement reversed by two people', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk(50);
      const issue = await room.issue('MAIN', [{ item: desk, quantity: 12 }]);
      const answers = await allAtOnce(managers.slice(0, 2), (manager) => reverse(issue.id, {}, manager));
      expect(outcomes(answers)).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
      expect(answers.find(({ ok }) => !ok)!.message).toBe(`${issue.number} has already been reversed.`);
      expect(await onHand(desk)).toBe(50);
      expect(await rowsOf(desk)).toEqual([50, -12, 12]);
      expect(await room.rows('erp_stock_movement', { reverses: issue.id })).toHaveLength(1);
    }
  });

  it('reversals and issues of the same goods at once take out no more than there is', async () => {
    const desk = await newDesk();
    const receipts = await Promise.all(managers.slice(0, 10).map(() => room.receive('MAIN', [{ item: desk, quantity: 5 }])));
    const issues = await Promise.all(managers.slice(10).map(() => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: desk, quantity: 5 }] })));
    const answers = await allAtOnce(managers, (manager, i) => (i < 10 ? reverse(receipts[i].id, {}, manager) : room.post(issues[i - 10].id, manager)));
    expect(outcomes(answers)).toEqual({ ok: 10, NOT_ENOUGH_STOCK: 10 });
    expect(await onHand(desk)).toBe(0);
  });

  it('transfers there and reversals back do not block each other', async () => {
    const pair = [await newDesk(100), await newDesk(100)];
    const lines = (i: number) => (i % 2 ? pair : [...pair].reverse()).map((item) => ({ item, quantity: 1 }));
    const transfer = (i: number) => ({ type: 'transfer' as const, from: 'MAIN', to: 'SHOP', lines: lines(i) });
    const done = await Promise.all(managers.slice(0, 10).map((_, i) => room.moved(transfer(i))));
    const drafts = await Promise.all(managers.slice(10).map((_, i) => room.draft(transfer(i))));
    const answers = await allAtOnce(managers, (manager, i) => (i < 10 ? reverse(done[i].id, {}, manager) : room.post(drafts[i - 10].id, manager)));
    expect(outcomes(answers)).toEqual({ ok: 20 });
    expect([await onHand(pair[0]), await onHand(pair[1], 'SHOP')]).toEqual([90, 10]);
  });

  it('a draft copied while its lines change is copied with numbers that are all different', async () => {
    const desk = await newDesk();
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 1 }] });
    const answers = await allAtOnce(managers, (manager, i) => (i % 2 ? copy(draft.id, manager) : room.addLine(draft.id, { item: desk, quantity: 1 }, manager)));
    expect(outcomes(answers)).toEqual({ ok: 20 });
    for (const { data } of answers.filter((_, i) => i % 2)) {
      const numbers = (await room.rows('erp_stock_movement_line', { stock_movement: data.id })).map((line) => Number(line.line_number));
      expect(numbers.sort((a, b) => a - b)).toEqual(numbers.map((_, i) => i + 1));
    }
  });

  it('nothing comes back into a warehouse that is inactive by now', async () => {
    const [{ keeper }] = await room.rows('erp_warehouse', { id: room.idOf('MAIN') });
    room.know('YARD', (await room.create('masterData', 'erp_warehouse', { code: 'YARD', name: 'Yard', keeper })).id);
    const desk = await newDesk();
    await room.receive('YARD', [{ item: desk, quantity: 5 }]);
    const issue = await room.issue('YARD', [{ item: desk, quantity: 5 }]);
    // Beneath the app, which does not make a warehouse inactive yet: https://github.com/objectstack-ai/hoterp/issues/11.
    const active = (yes: boolean) => room.app.database.query(`update erp_warehouse set active = ${yes} where id = '${room.idOf('YARD')}'`);
    await active(false);
    expect(await reverse(issue.id)).toMatchObject({ code: 'WAREHOUSE_INACTIVE', message: 'YARD is inactive. Make it active again, then reverse the movement.' });
    expect(await room.status(issue.id)).toBe('posted');
    await active(true);
    expect(await reverse(issue.id)).toMatchObject({ ok: true });
    expect(await onHand(desk, 'YARD')).toBe(5);
  });

  it('an AI agent finds Reverse over MCP, but does not reverse in the place of a person', async () => {
    const issue = await room.issue('MAIN', [{ item: await newDesk(5), quantity: 1 }]);
    const ask = (user: User, name: string, args: object) => askOverMcp(room.app.origin, user, name, args);
    expect(await ask(room.users.manager, 'list_actions', {})).toContain('erp_reverse_movement');
    expect(await ask(room.users.clerk, 'list_actions', {})).not.toContain('erp_reverse_movement');
    const run = { objectName: 'erp_stock_movement', actionName: 'erp_reverse_movement', recordId: issue.id };
    expect(await ask(room.users.manager, 'run_action', run)).toContain('ACTION_CONFIRMATION_REQUIRED');
    expect(await room.status(issue.id)).toBe('posted');
  });
});
