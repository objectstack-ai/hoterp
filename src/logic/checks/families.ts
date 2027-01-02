import { dayOf } from '../days.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { take } from '../locks.js';
import { holdDocument, takeOrders } from '../goods/orders.js';
import { takeOpenItems } from '../money/behind.js';
import { changesOf, writeBalances } from '../stock/posting.js';
import type { KindName } from '../../objects/kept-numbers.js';
import { DOCUMENTS, lookAtBlanketLines, lookAtCosts, lookAtDocumentLines, lookAtMovementLines, lookAtOpenItems, lookAtOrderLines, lookAtStock, SOMETHING_BILLED, type DocumentWithRows, type Looked, type Own, type Which } from './looking.js';

/**
 * What a check goes over, one after the other, and how it takes one record before it looks at that once more: rules 401 and 404 of docs/stages/07/design.md.
 */
export interface Family {
  /** Whose ids it goes by, a page at a time. */
  pages: string;
  /** Only these of them. */
  where?: Record<string, unknown>;
  size: number;
  /** A line of a document is looked at when its document is new, or when all of them are. What is read of it comes with the page. */
  lines?: DocumentWithRows;
  look(ctx: Ctx, own: Own, which: Which, more: { currency: string | null; page?: Row[]; isWhole?: boolean }): Promise<Looked[]>;
  /** By which id `look` finds the number again. */
  idOf(one: Pick<Looked, 'key' | 'item'>): string;
  /** Takes the record as posting does, or as the costing job does, until the transaction ends. ⛔ Before it is looked at. False when it is not there any more. */
  hold(ctx: Ctx, one: Pick<Looked, 'key' | 'record' | 'item' | 'warehouse' | 'batch' | 'shelf' | 'unit'>): Promise<boolean>;
}

const byKey = ({ key }: Pick<Looked, 'key'>) => key;
const byItem = ({ item }: Pick<Looked, 'item'>) => item!;
const holdOrderOf = (line: 'erp_sales_order_line' | 'erp_purchase_order_line', order: 'erp_sales_order' | 'erp_purchase_order'): Family['hold'] => async (ctx, { key }) => {
  const found = await rowsOf(ctx, line).findOne({ where: { id: key } });
  if (!found) return false;
  await takeOrders(ctx, [{ object: order, ids: [found[order.slice('erp_'.length)]] }]);
  return true;
};
const holdOpenItem = (object: 'erp_receivable' | 'erp_payable'): Family['hold'] => async (ctx, { key }) => (await takeOpenItems(ctx, object, [key]), true);
const holdDocumentOf = ({ line, document, link }: Pick<(typeof DOCUMENTS)[number], 'line' | 'document' | 'link'>): Family['hold'] => async (ctx, { key }) => {
  const found = await rowsOf(ctx, line).findOne({ where: { id: key }, fields: ['id', link] });
  return Boolean(found && (await take(ctx, document, found[link], 'status')));
};

const holdBlanketOf = (object: 'erp_blanket_sales_order' | 'erp_blanket_purchase_order'): Family['hold'] => async (ctx, { key }) => {
  const order = object.slice('erp_'.length);
  const found = await rowsOf(ctx, `${object}_line`).findOne({ where: { id: key }, fields: ['id', order] });
  return Boolean(found && (await holdDocument(ctx, object, found[order])));
};

export const FAMILIES = {
  erp_stock_balance: {
    pages: 'erp_item', size: 500, look: (ctx, own, which) => lookAtStock(ctx, own, which), idOf: byItem,
    // Where there is no balance row there is nothing to take, and none is made (rule 404).
    hold: async (ctx, { item, warehouse, batch, shelf, unit }) => (await writeBalances(ctx, changesOf([{ item: item!, warehouse: warehouse!, batch: batch ?? null, shelf: shelf ?? null, unit: unit!, quantity: 0 }]), dayOf(ctx, new Date())), true),
  },
  erp_sales_order_line: { pages: 'erp_sales_order_line', size: 1000, look: (ctx, own, which) => lookAtOrderLines(ctx, own, 'sales', which), idOf: byKey, hold: holdOrderOf('erp_sales_order_line', 'erp_sales_order') },
  erp_purchase_order_line: { pages: 'erp_purchase_order_line', size: 1000, look: (ctx, own, which) => lookAtOrderLines(ctx, own, 'purchase', which), idOf: byKey, hold: holdOrderOf('erp_purchase_order_line', 'erp_purchase_order') },
  erp_blanket_sales_order_line: { pages: 'erp_blanket_sales_order_line', size: 1000, look: (ctx, own, which) => lookAtBlanketLines(ctx, own, 'sales', which), idOf: byKey, hold: holdBlanketOf('erp_blanket_sales_order') },
  erp_blanket_purchase_order_line: { pages: 'erp_blanket_purchase_order_line', size: 1000, look: (ctx, own, which) => lookAtBlanketLines(ctx, own, 'purchase', which), idOf: byKey, hold: holdBlanketOf('erp_blanket_purchase_order') },
  erp_stock_movement_line: {
    pages: 'erp_stock_movement_line', where: SOMETHING_BILLED, size: 1000, look: (ctx, own, which) => lookAtMovementLines(ctx, own, which), idOf: byKey, hold: holdDocumentOf(DOCUMENTS[0]),
  },
  erp_receivable: { pages: 'erp_receivable', size: 1000, look: (ctx, own, which) => lookAtOpenItems(ctx, own, 'sales', which), idOf: byKey, hold: holdOpenItem('erp_receivable') },
  erp_payable: { pages: 'erp_payable', size: 1000, look: (ctx, own, which) => lookAtOpenItems(ctx, own, 'purchase', which), idOf: byKey, hold: holdOpenItem('erp_payable') },
  erp_item_cost: {
    pages: 'erp_item', size: 500, look: (ctx, own, which, { currency }) => lookAtCosts(ctx, own, which, currency), idOf: byItem,
    hold: async (ctx, { key }) => {
      const Costs = ctx.api.object('erp_item_cost');
      for (let tries = 1; tries <= 100; tries++) {
        const cost = await Costs.findOne({ where: { id: key }, fields: ['id', 'item', 'valued_through'] });
        if (!cost) return false;
        if ((await Costs.update({ item: cost.item }, { multi: true, where: { id: key, valued_through: cost.valued_through ?? null } })) === 1) return true;
      }
      return false;
    },
  },
} satisfies Record<string, Family>;
/** The lines of documents beside their rows of the ledger, by the object of the line. */
export const LINES: Record<string, Family> = Object.fromEntries(DOCUMENTS.map((of): [string, Family] => [of.line, {
  pages: of.line, size: 2000, lines: of, look: (ctx, own, which, { page, isWhole }) => lookAtDocumentLines(ctx, own, of, which, page, isWhole), idOf: byKey, hold: holdDocumentOf(of),
}]));
/** That of a difference. */
export const familyOf = ({ kind, object }: { kind: KindName | string; object: string }): Family => (kind === 'document_line' ? LINES : (FAMILIES as Record<string, Family>))[object];
