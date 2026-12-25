/**
 * Tax on the prints of orders, for who sees prices: *What changes in stages 1 and 2* of docs/stages/03/design.md. **Card 2 owns this file.** src/pages/on-paper.ts and both prints take it from here.
 */

/** An order from before orders had tax prints as it did then: no column and no line for tax (*Upgrading* there). */
export const HAS_TAX = '!isBlank(record.total_with_tax)';
export const FROM_BEFORE = 'isBlank(record.total_with_tax)';
/** Columns of the lines, between the discount and the amount. */
export const TAX_ON_LINES: readonly string[] = ['tax_rate'];
/** The fields of the order that stand below its lines. Of an order from before, the first. */
export const ORDER_TOTALS: readonly string[] = ['total', 'tax', 'total_with_tax'];
/** The last sentence below them. */
export const PRICES_ARE = { en: 'Prices are without tax.', 'zh-Hans': '价格不含税。' };
