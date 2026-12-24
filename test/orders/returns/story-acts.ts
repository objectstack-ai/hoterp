import { expect } from 'vitest';
import { ReturnDelivery, ReturnReceipt } from '../../../src/actions/return-goods.action';
import { refusedWith, type Acts } from '../../movements/storyteller';
import { DOCUMENTS, documentOf, know } from '../storyteller';

const BUTTON = { sales: 'erp_return_delivery', purchase: 'erp_return_receipt' } as const;
const CODES = [...new Set([ReturnDelivery, ReturnReceipt].flatMap(({ refusals }) => Object.keys(refusals!))), 'PERMISSION_DENIED'];

/**
 * A return as a person makes it: they press Return, delete the lines that stay, and enter quantities and where others are wanted. The story also sends
 * back what the button leaves out, a service or a line that is back already. Post has to refuse those, so they are put on the draft past the app.
 */
export const returnActs: Acts = {
  async 'save return'({ back: { id: name, of, warehouse, date, lines }, by }, stage) {
    const { room, unitOf } = stage;
    const { id: original, side } = documentOf(of);
    const { object, field, party, date: dated } = DOCUMENTS[side];
    const call = async (method: 'PATCH' | 'DELETE', path: string, values?: Record<string, unknown>) =>
      expect(await room.call(by as 'clerk', method, `/data/${path}`, values)).toMatchObject({ ok: true });
    const engine = room.stack.kernel.getService<any>('objectql');
    const system = { context: { isSystem: true } };

    const [head] = await room.rows(object, { id: original });
    const answer = await room.call(by as 'clerk', 'POST', `/actions/${object}/${BUTTON[side]}/${original}`, { params: {} });
    if (!answer.ok && answer.code !== 'NOTHING_TO_RETURN') return refusedWith(answer, CODES);
    const id: string = answer.ok ? answer.data.id : ((await room.stack.seed(object, [{ kind: 'return', [party]: head[party], warehouse: head.warehouse }]))[0] as { id: string }).id;
    await call('PATCH', `${object}/${id}`, { ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}), ...(date ? { [dated]: date } : {}) });

    const sent = await room.rows(`${object}_line`, { [field]: original });
    const drafted = await room.rows(`${object}_line`, { [field]: id });
    const wanted = lines.map((line) => ({ ...line, from: sent.find(({ line_number }) => line_number === line.returns)! }));
    for (const row of drafted) if (!wanted.some(({ from }) => from.id === row.returned_line)) await call('DELETE', `${object}_line/${row.id}`);
    for (const [i, { from, quantity, unit, replacement = false }] of wanted.entries()) {
      const values = { quantity: Number(quantity), unit: unit ? unitOf(unit) : from.base_unit, replacement_wanted: replacement };
      const row = drafted.find(({ returned_line }) => returned_line === from.id);
      if (row) await call('PATCH', `${object}_line/${row.id}`, values);
      // The second calculation counts the lines from one, and here those that were deleted leave their numbers empty.
      if (row) await engine.update(`${object}_line`, { id: row.id, line_number: i + 1 }, system);
      else await room.stack.seed(`${object}_line`, [{
        [field]: id, line_number: i + 1, order_line: from.order_line, item: from.item, batch: from.batch, base_unit: from.base_unit, returned_line: from.id, ...values,
      }]);
    }
    know(stage, name, side, id);
    return { ok: true };
  },
};
