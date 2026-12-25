import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { DELIVERY, PURCHASE_ORDER, PURCHASE_RECEIPT, SALES_ORDER } from '../drafts.js';
import { inChunks, rowsById } from '../records.js';

/**
 * What a receipt and a delivery differ in, for Post, Reverse and Return. The two orders behind them have the same fields, and so have the
 * two documents, but for the names of these.
 */
export const GOODS = {
  receipt: { ...PURCHASE_RECEIPT, kind: 'receipt', date: 'receipt_date', party: 'supplier', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase', returned: 'returned_to_supplier', sign: 1 },
  delivery: { ...DELIVERY, kind: 'delivery', date: 'delivery_date', party: 'customer', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale', returned: 'returned_by_customer', sign: -1 },
} as const;
export type GoodsKind = keyof typeof GOODS;
type GoodsDocument = (typeof GOODS)[GoodsKind];
export type GoodsContext = ActionContext<GoodsDocument['object'], unknown>;

/** A line of a receipt or a delivery, or of the return of one. */
export type GoodsLine = Row & {
  line_number: number;
  order_line: string;
  returned_line: string | null;
  item: string;
  batch: string | null;
  quantity: number;
  unit: string;
  base_unit: string;
  base_units_per_unit: number;
  base_quantity: number;
  replacement_wanted?: boolean | null;
  /** On a receipt only, of outside work. */
  scrapped_quantity?: number | null;
  scrap_reason?: string | null;
  batch_number?: string | null;
};

/** The document that a button is on. */
export const documentOf = (ctx: GoodsContext, kind: GoodsKind) => {
  const DOC: GoodsDocument = GOODS[kind];
  /** A return is one by its field, which only Return writes and nobody changes. What a receipt brings in, its return takes out. */
  const isReturn = ctx.record?.kind === 'return';
  return {
    DOC, isReturn, comesIn: DOC.sign > 0 !== isReturn, id: ctx.recordId!,
    Document: rowsOf(ctx, DOC.object), Line: rowsOf(ctx, `${DOC.object}_line`), linesOfOrders: `${DOC.order}_line` as const,
  };
};

/** The lines of posted returns that bring back something of these lines, each with the number of its document. Read them after the orders are taken. */
export const postedReturnsOf = async (ctx: Ctx, DOC: GoodsDocument, lineIds: string[]) => {
  const found: Row[] = [];
  for (const some of inChunks([...new Set(lineIds)], 100)) {
    // Drafts and what was reversed name these lines too, so there is no limit to how many do.
    let page: Row[] | undefined;
    do {
      page = await rowsOf(ctx, `${DOC.object}_line`).find({
        where: { returned_line: { $in: some }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', 'returned_line', 'base_quantity', DOC.field], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000,
      }) as Row[];
      found.push(...page);
    } while (page.length === 5000);
  }
  const documents = await rowsById(ctx, DOC.object, found.map((line) => line[DOC.field]), [DOC.number, 'status']);
  return found.filter((line) => documents.get(line[DOC.field])!.status === 'posted').map((line) => ({ ...line, number: documents.get(line[DOC.field])![DOC.number] }) as Row & { number: string });
};

/** Their numbers in a refusal, ten at most. */
export const numbersOf = (returns: { number: string }[]) => {
  const numbers = [...new Set(returns.map(({ number }) => number))].sort();
  return [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ');
};
