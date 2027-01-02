import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { correcting } from '../correct/acts';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { ledgerDifferences } from '../kit/ledger';
import { runGoods } from '../orders/goods/acts';

const RECEIPT = 'erp_purchase_receipt', MOVEMENT = 'erp_stock_movement', DELIVERY = 'erp_delivery';
const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};

/** Rule 408 of docs/stages/07/design.md, with several people at once and with many lines. */
describe('Correct on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runGoods>> & ReturnType<typeof correcting>;
  let managers: User[];
  beforeAll(async () => {
    const goods = await runGoods();
    room = { ...goods, ...correcting(goods) };
    managers = await room.app.users(6, 'erp_stock_manager');
  });
  afterAll(async () => {
    if (room) expect(await ledgerDifferences(room.app.database, TABLES)).toEqual([]);
    await room?.close();
  });

  it('two people correct, or one reverses meanwhile: one of them does it, and there is one draft at most', async () => {
    for (let round = 0; round < 6; round++) {
      const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      const both = round % 2 === 0;
      const answers = await allAtOnce(managers.slice(0, 2), (manager, i) =>
        both || i ? room.correct(MOVEMENT, movement, undefined, manager) : room.press(MOVEMENT, 'erp_reverse_movement', movement.id, manager));
      expect(outcomes(answers)).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
      expect(await room.rows(MOVEMENT, { reverses: movement.id })).toHaveLength(1);
      const drafts = await room.rows(MOVEMENT, { corrects: movement.id });
      expect(drafts).toHaveLength(both || answers[1].ok ? 1 : 0);
      expect((await room.rows(MOVEMENT, { id: movement.id }))[0].corrected_by).toBe(drafts[0]?.id ?? null);
    }
  });

  it('the goods of a corrected delivery stay with its order while another one is confirmed', async () => {
    for (let round = 0; round < 4; round++) {
      const code = `KEPT-${round}`;
      room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
      await room.receive('MAIN', [{ item: code, quantity: 10 }]);
      const lines = [{ item: code, quantity: 10 }];
      const mine = await room.sold(10, { lines });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: mine.line, quantity: 10 }] });
      const other = await room.draftOrder('sales', { with: 'SOUTH', lines });
      const answers = await Promise.all([room.correct(DELIVERY, delivery), room.act('sales', 'confirm', other)]);
      expect(answers.map(({ ok }) => ok)).toEqual([true, true]);
      const reserved = async (id: string) => Number((await room.rows('erp_sales_order_line', { id }))[0].reserved_quantity ?? 0);
      expect([await reserved(mine.line), await reserved(other.lines[0])]).toEqual([10, 0]);
    }
  });

  // docs/stages/07/design.md, *Speed*.
  it.each([[20, 2_000], [200, 12_000]])('a receipt of %d lines is corrected within %d ms', async (count, limit) => {
    const items = Array.from({ length: count }, (_, i) => `MANY-${count}-${i}`);
    for (let i = 0; i < count; i += 100) {
      const operations = items.slice(i, i + 100).map((code) => ({ object: 'erp_item', action: 'create', data: { code, name: code, base_unit: 'H87', decimals: 0 } }));
      const answer = await room.call('masterData', 'POST', '/batch', { operations, atomic: true });
      expect(answer).toMatchObject({ ok: true });
      answer.data.results.forEach((one: { id?: string; data?: { id: string } }, k: number) => room.know(items[i + k], one.id ?? one.data!.id));
    }
    const order = await room.confirmed('purchase', { with: 'MILL', lines: items.map((item, i) => ({ item, quantity: 5 + i, price: 1 })) });
    const receipt = await room.received({ with: 'MILL', lines: order.lines.map((line, i) => ({ for: line, quantity: 5 + i })) });
    const start = performance.now();
    const answer = await room.correct(RECEIPT, receipt);
    const took = performance.now() - start;
    expect(answer, answer.message).toMatchObject({ ok: true });
    expect(await room.rows(`${RECEIPT}_line`, { purchase_receipt: (await room.rows(RECEIPT, { corrects: receipt.id }))[0].id })).toHaveLength(count);
    expect(took).toBeLessThan(await onThisMachine(limit));
  }, 300_000);
});
