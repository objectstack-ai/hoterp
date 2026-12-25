import { UNITS } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { runOrderroom } from '../../orders/orderroom';
import { inspectionRoom } from '../../quality/inspection-room';

const CONFIG = 'test/trials/quality/objectstack.config.ts';
type Row = Record<string, any>;

/** The built app with the probes, on PostgreSQL: orders, plans, inspections and holds. */
export const runProbes = async () => {
  const orders = await runOrderroom(CONFIG);
  const room = { ...orders, ...(await inspectionRoom(orders, async (role) => (await orders.rows('sys_user', { email: orders.users[role].email }))[0].id)) };
  let next = 0;
  const [{ id: MAIN }] = await room.rows('erp_warehouse', { code: 'MAIN' });
  /** A confirmed order. */
  const confirmed = async (side: 'sales' | 'purchase', order: Parameters<typeof room.draftOrder>[1]) => {
    const saved = await room.draftOrder(side, order);
    const answer = await room.press(`erp_${side}_order`, `erp_confirm_${side}_order`, saved.id, side === 'sales' ? 'sales' : 'purchasing');
    if (!answer.ok) throw new Error(`the ${side} order: ${answer.code} ${answer.message}`);
    return saved;
  };
  return {
    ...room,
    confirmed,
    /** A new item for each round, so that one round leaves nothing to the next. */
    async item({ plan = 'LOOK', batches = [] as string[] }: { plan?: string | null; batches?: string[] } = {}) {
      const code = `Q${++next}`;
      const { id } = await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0, batch_tracked: batches.length > 0, preferred_supplier: room.idOf('MILL') });
      room.know(code, id);
      if (plan) await room.users.qualityManager.call('PATCH', `/data/erp_item/${id}`, { inspect_when_received: room.idOf(plan) });
      for (const batch of batches) await room.batch(code, `${code}-${batch}`);
      return code;
    },
    /** Goods that came with a posted receipt for a confirmed order, for a line of a sales order when one is named. Answers the receipt and its inspections. */
    async received(lines: { item: string; quantity: number; batch?: string; sales_order_line?: string }[]) {
      const order = await confirmed('purchase', { with: 'MILL', lines: lines.map(({ batch: _, ...line }) => line) });
      const { id } = await room.create('clerk', 'erp_purchase_receipt', { supplier: room.idOf('MILL'), warehouse: MAIN });
      for (const [i, { quantity, batch }] of lines.entries())
        await room.create('clerk', 'erp_purchase_receipt_line', { purchase_receipt: id, order_line: order.lines[i], quantity, ...(batch ? { batch: room.idOf(batch) } : {}) });
      const posted = await room.press('erp_purchase_receipt', 'erp_post_receipt', id, 'clerk');
      if (!posted.ok) throw new Error(`the receipt: ${posted.code} ${posted.message}`);
      return { id: id as string, inspections: (await room.rows('erp_inspection', { source_record: id })).sort((a, b) => a.source_line_number - b.source_line_number) };
    },
    /** Goods in stock, with a plan that has no checks. Answers the id of the hold with what was rejected. */
    async finish(inspection: string, by: User, rejected = 0) {
      const answer = await room.press('erp_inspection', 'erp_finish_inspection', inspection, by, rejected ? { rejected, reason: 'material' } : {});
      return answer.ok && rejected ? { ...answer, data: { hold: (await room.rows('erp_hold', { inspection }))[0].id as string } } : answer;
    },
    /** Pieces of an operation. */
    finishPieces: (inspection: string, by: User, rejected = 0) => room.press('erp_inspection', 'probe_finish_pieces', inspection, by, { rejected }),
    accept: (ids: string[], by: User) => room.pressTicked('erp_inspection', 'erp_accept_inspections', ids, by),
    /** What is on hand, waits and is held of an item in all warehouses, and what its open inspections and holds say of it. */
    async stateOf(item: string) {
      const sum = (rows: Row[], field: string) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
      const where = { item: room.idOf(item) };
      const [balances, inspections, holds] = [await room.rows('erp_stock_balance', where), await room.rows('erp_inspection', where), await room.rows('erp_hold', where)];
      return {
        on_hand: sum(balances, 'on_hand'), waiting: sum(balances, 'waiting'), held: sum(balances, 'held'),
        inspected: sum(inspections.filter(({ status, kind }) => ['open', 'in_progress'].includes(status) && kind !== 'made'), 'quantity'),
        left: sum(holds.filter(({ kind }) => kind === 'goods'), 'left_quantity'), balances, inspections, holds,
      };
    },
  };
};
export type Probes = Awaited<ReturnType<typeof runProbes>>;
