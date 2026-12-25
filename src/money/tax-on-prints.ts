/**
 * Tax on the prints of orders, for who sees prices: *What changes in stages 1 and 2* of docs/stages/03/design.md. **Card 2 owns this file.** src/pages/on-paper.ts and both prints take it from here.
 */

/** Columns of the lines, between the discount and the amount. */
export const TAX_ON_LINES: readonly string[] = [];
/** The fields of the order that stand below its lines. */
export const ORDER_TOTALS: readonly string[] = ['total'];
/** The last sentence below them. */
export const PRICES_ARE = { en: 'Prices are without tax.', 'zh-Hans': '价格不含税。' };
