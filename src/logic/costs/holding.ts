import { rowsOf, type Ctx } from '../context.js';
import { inParts, rowsBy } from './reading.js';

/** The documents behind goods, in the order in which *How it is posted* of docs/stages/03/design.md takes them. Nobody posts, reverses or changes one that is held before this transaction ends. */
const ORDER = ['erp_purchase_bill', 'erp_purchase_receipt', 'erp_stock_movement', 'erp_stock_count', 'erp_conversion', 'erp_purchase_order'] as const;
export type Behind = (typeof ORDER)[number];

/** Holds documents by writing the status that each has, of one kind after the other and by id. That write waits for whoever holds one, so ⛔ read again afterwards what it says. `document`: the number of what somebody works on. */
export const holdBehind = async (ctx: Ctx, document: string, documents: Partial<Record<Behind, Iterable<string>>>) => {
  for (const object of ORDER) {
    const Documents = rowsOf(ctx, object);
    for (const some of inParts([...new Set(documents[object] ?? [])].sort(), 200)) {
      const statuses = new Map((await rowsBy(ctx, object, 'id', some, ['status'])).map(({ id, status }) => [id, status]));
      for (const id of some) {
        for (let tries = 1, status = statuses.get(id); (await Documents.update({ status }, { multi: true, where: { id, status } })) !== 1; tries++) {
          // Somebody else was faster and changed it.
          if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
          ({ status } = (await Documents.findOne({ where: { id }, fields: ['id', 'status'] }))!);
        }
      }
    }
  }
};
