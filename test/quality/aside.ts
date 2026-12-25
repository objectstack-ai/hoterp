import assert from 'node:assert/strict';
import { countroom } from '../counts/countroom';
import { day, type Role } from '../fixtures/stock-company';
import { confirming } from '../orders/confirming/acts';
import { delivering } from '../orders/delivering/acts';
import { goods } from '../orders/goods/acts';
import { orderroom } from '../orders/orderroom';
import { returning } from '../orders/returns/acts';
import { withProbe } from '../posting/probe';
import { requesting } from '../requests/acts';
import { holding } from './held-room';
import { openInspectionRoom, type GoodsOf } from './inspection-room';

/**
 * Goods that wait for inspection and goods that are held, for the rules of card 5. Goods are held and scrapped with the buttons. What a receipt and Finish would post is posted
 * here through the shared routine itself, with the row of the inspection or the hold beside it.
 */
export const openAside = async () => {
  const inspections = await openInspectionRoom(withProbe);
  const orders = { ...inspections, ...orderroom(inspections) };
  const room = { ...orders, ...confirming(orders), ...goods(orders), ...delivering(orders), ...countroom(orders) };
  const all = { ...room, ...returning(room as never), ...requesting(room) };

  type Change = GoodsOf & { waiting?: number; held?: number; reason?: string };
  const { hold: put, decide } = holding(all);
  const post = async (...rows: Change[]) => {
    const { id } = await all.draft({ type: 'issue', from: 'MAIN', lines: [] });
    const items = new Map((await all.rows('erp_item')).map((item) => [item.id, item.base_unit]));
    const posting = {
      today: day(), date: day(),
      rows: rows.map(({ item, warehouse = 'MAIN', batch, reason, ...row }) => ({
        item: all.idOf(item), warehouse: all.idOf(warehouse), batch: batch ? all.idOf(batch) : null, unit: items.get(all.idOf(item)), date: day(), reason: reason ?? 'scrap',
        source: { object: 'erp_stock_movement', record: id, line: id, line_number: 1, document_number: 'PROBE' }, ...row,
      })),
    };
    return all.call('manager', 'POST', `/actions/erp_stock_movement/erp_probe_posting/${id}`, { params: { posting: JSON.stringify(posting) } });
  };
  const posted = async (...rows: Change[]) => {
    const answer = await post(...rows);
    assert.ok(answer.ok, answer.message);
  };
  return {
    ...all,
    /** What QUICKBOARDS sends of this item is received without inspection, as it is for PANEL. */
    trusted: async (item: string) => {
      const base = (await all.rows('erp_item', { id: all.idOf(item) }))[0].base_unit;
      const { id } = await all.create('purchasing', 'erp_supplier_item', { item: all.idOf(item), supplier: all.idOf('QUICKBOARDS'), unit: base });
      assert.ok((await all.call('qualityManager', 'PATCH', `/data/erp_supplier_item/${id}`, { received_without_inspection: true })).ok);
    },
    /** Hands rows to the posting routine, as an action would. */
    postRows: post,
    /** Some of what is usable waits for an inspection. */
    async waits(of: GoodsOf & { plan?: string }) {
      const inspection = await inspections.inspectionRow(of);
      const { item, warehouse, batch, quantity } = of;
      await posted({ item, warehouse, batch, quantity: 0, waiting: quantity });
      return { ...of, id: inspection.id, number: inspection.inspection_number as string };
    },
    /** Some of what is usable is held. */
    async held(of: GoodsOf) {
      const answer = await put(of.item, of.quantity, { warehouse: of.warehouse, batch: of.batch });
      assert.ok(answer.ok, answer.message);
      const { id, hold_number: number } = answer.data as { id: string; hold_number: string };
      return { ...of, id, number };
    },
    /** Finish of an inspection. Answers the hold, if anything is rejected. */
    async finished({ id, item, warehouse, batch, quantity }: GoodsOf & { id: string }, rejected = 0) {
      await posted({ item, warehouse, batch, quantity: 0, waiting: -quantity, held: rejected });
      await inspections.asSystem('erp_inspection', { id, status: 'done' });
      const hold = rejected ? await inspections.holdRow({ item, warehouse, batch, quantity: rejected }) : undefined;
      return hold && { item, warehouse, batch, quantity: rejected, id: hold.id, number: hold.hold_number as string };
    },
    /** Scrap of held goods. */
    async scrapped({ id }: { id: string }, some: number) {
      const answer = await decide(id, 'scrap', some, { note: 'They were not there' });
      assert.ok(answer.ok, answer.message);
    },
    block: (batch: string, why = 'It does not dry', by: Role = 'qualityManager') => all.call(by, 'POST', `/actions/erp_batch/erp_block_batch/${all.idOf(batch)}`, { params: { why } }),
    unblock: (batch: string) => all.call('qualityManager', 'POST', `/actions/erp_batch/erp_unblock_batch/${all.idOf(batch)}`, { params: {} }),
  };
};
export type Aside = Awaited<ReturnType<typeof openAside>>;
