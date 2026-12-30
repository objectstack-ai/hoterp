import { expect } from 'vitest';
import { ReturnDelivery, ReturnReceipt } from '../../../src/actions/return-goods.action';
import { refusedWith, type Acts, type Stage } from '../../movements/storyteller';
import { DOCUMENTS, documentOf, know } from '../storyteller';

const BUTTON = { sales: 'erp_return_delivery', purchase: 'erp_return_receipt' } as const;
const CODES = [...new Set([ReturnDelivery, ReturnReceipt].flatMap(({ refusals }) => Object.keys(refusals!))), 'PERMISSION_DENIED'];

const press = ({ room }: Stage, of: string, by: string) => {
  const { id, side } = documentOf(of);
  return room.call(by as 'clerk', 'POST', `/actions/${DOCUMENTS[side].object}/${BUTTON[side]}/${id}`, { params: {} });
};

/**
 * A return as a person makes it: they press Return, delete the lines that stay, and enter quantities and where others are wanted. The story also sends
 * back what the button leaves out, a service or a line that is back already. Post has to refuse those, so they are put on the draft past the app.
 */
export const returnActs: Acts = {
  async 'propose return'({ of, as, by }, stage) {
    const answer = await press(stage, of, by);
    // The second calculation answers that it made nothing, and does not refuse it. After the step both have the same drafts.
    if (answer.code === 'NOTHING_TO_RETURN') return { ok: true };
    if (!answer.ok) return refusedWith(answer, CODES);
    const { side } = documentOf(of);
    know(stage, as, side, answer.data.id);
    // The app writes what comes out in the unit of the original line in that unit, the second calculation all of it in the base unit, and the design leaves it open.
    const line = `${DOCUMENTS[side].object}_line`;
    for (const { id, unit, base_unit, base_quantity } of await stage.room.rows(line, { [DOCUMENTS[side].field]: answer.data.id })) {
      if (unit === base_unit) continue;
      // Not the quantity times what the unit holds: 0.2 rolls of 30.455 m are 6.09 m, because metres have two decimals.
      const values = { quantity: base_quantity, unit: base_unit };
      expect(await stage.room.call(by as 'clerk', 'PATCH', `/data/${line}/${id}`, values)).toMatchObject({ ok: true });
    }
    return answer;
  },
  async 'save return'({ back: { id: name, of, warehouse, date, lines }, by }, stage) {
    const { room, unitOf } = stage;
    const { id: original, side } = documentOf(of);
    const { object, field, party, date: dated } = DOCUMENTS[side];
    const call = async (method: 'PATCH' | 'DELETE', path: string, values?: Record<string, unknown>) =>
      expect(await room.call(by as 'clerk', method, `/data/${path}`, values)).toMatchObject({ ok: true });
    const engine = room.stack.kernel.getService<any>('objectql');
    const system = { context: { isSystem: true } };

    const [head] = await room.rows(object, { id: original });
    const old = stage.documents.get(name);
    const answer = old ? { ok: true as const, data: old } : await press(stage, of, by);
    if (!answer.ok && answer.code !== 'NOTHING_TO_RETURN') return refusedWith(answer, CODES);
    const id: string = answer.ok ? answer.data.id : ((await room.stack.seed(object, [{ kind: 'return', [party]: head[party], warehouse: head.warehouse }]))[0] as { id: string }).id;
    await call('PATCH', `${object}/${id}`, { ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}), ...(date ? { [dated]: date } : {}) });

    const sent = await room.rows(`${object}_line`, { [field]: original });
    const drafted = await room.rows(`${object}_line`, { [field]: id });
    const last = old ? Math.max(0, ...drafted.map(({ line_number }) => line_number)) : 0;
    let next = last;
    const wanted = lines.map((line) => ({ ...line, number: line.line ?? ++next, from: sent.find(({ line_number }) => line_number === line.returns)! }));
    for (const row of drafted) if (!wanted.some(({ from }) => from.id === row.returned_line)) await call('DELETE', `${object}_line/${row.id}`);
    for (const { from, number, quantity, unit, replacement = false } of wanted) {
      const values = { quantity: Number(quantity), unit: unit ? unitOf(unit) : from.base_unit, replacement_wanted: replacement };
      const row = drafted.find(({ returned_line }) => returned_line === from.id);
      if (row) await call('PATCH', `${object}_line/${row.id}`, values);
      // A line that is changed keeps its number. The second calculation counts the others from one, and on after those of a draft that it had. Here those that were deleted leave their numbers empty.
      if (row) await engine.update(`${object}_line`, { id: row.id, line_number: number }, system);
      else await room.stack.seed(`${object}_line`, [{
        [field]: id, line_number: number, order_line: from.order_line, ...(from.sales_order ? { sales_order: from.sales_order } : { purchase_order: from.purchase_order }), document_status: 'draft', item: from.item, batch: from.batch, base_unit: from.base_unit, returned_line: from.id, ...values,
      }]);
    }
    know(stage, name, side, id);
    return { ok: true };
  },
};
