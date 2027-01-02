import { FROM_BEFORE, HAS_TAX, ORDER_TOTALS, PRICES_ARE } from '../money/tax-on-prints.js';

/**
 * What every print of stages 2 and 4 is put together from. Card 8 of stage 4 lays its prints out.
 *
 * PLATFORM-CANDIDATE objectstack-ai/objectstack#44078: the company's name and address are asked for as a company profile. Until then an
 * administrator writes them once into the first text of each print, which is the same in every language, and chooses Letter there where A4 is not the paper: src/docs/erp_setup_papers.md.
 */
export const onPaper = {
  print: { paperSize: 'A4' as const, margins: { top: 15, right: 12, bottom: 15, left: 12 }, pageNumbers: true, repeatHeader: true },
};
export const companyHeader = {
  id: 'erp_company_header',
  type: 'element:text' as const,
  properties: { content: 'Your company, street, postcode and city', variant: 'body' as const },
};
/** A paper is in the language of who prints it. `${record.…}` in a text is the field's value. */
interface Text {
  en: string;
  'zh-Hans': string;
}
/** The heading stands on every sheet, so it carries the number of the document. */
export const heading = (content: Text, visibleWhen?: string) => ({
  type: 'element:text' as const, visibleWhen, properties: { content, variant: 'h2' as const },
});
/** A sentence below the lines. */
export const remark = (content: Text, visibleWhen?: string) => ({
  type: 'element:text' as const, visibleWhen, properties: { content, variant: 'body' as const },
});
export const details = (fields: string[], visibleWhen?: string) => ({
  type: 'record:details' as const, visibleWhen, properties: { sections: [{ columns: 3 as const, fields }] },
});
/**
 * The type of the lines. With its prices an order has more columns than the width of a sheet holds at the size of the rest, and a purchase order has the
 * supplier's code besides: there the columns stand closer.
 */
const typeOf = (columns: string[]) => ({
  large: columns.length > 8
    ? { '--text-sm': '0.63rem', '--text-xs': '0.6rem', '--spacing': columns.length > 12 ? '0.07rem' : columns.length > 11 ? '0.1rem' : '0.17rem' }
    : { '--text-sm': '0.72rem', '--text-xs': '0.66rem', '--spacing': '0.2rem' },
});
interface Table {
  childObject: string;
  relationshipField: string;
  /** Lines are those of the record on the page, unless this names another. */
  parentId?: string;
  /** Its Chinese is in src/translations/zh-Hans.translation.ts, under the page and the id of the table: here a title has one language. */
  title: string;
  /** Only lines with more than zero of this are printed. Without it, all of them. */
  above?: string;
  only?: ({ field: string; operator: 'in'; value: string[] } | { field: string; operator: 'equals'; value: boolean } | { field: string; operator: 'is_not_null' })[];
  sort: string[];
  /** Not even the title where there is no line. */
  hideEmpty?: boolean;
}
/** Stage 4 names its tables itself: a work order has two. */
export const table = (id: string, { above, only = [], sort, ...lines }: Table, columns: string[], visibleWhen?: string) => ({
  type: 'page:section' as const,
  id: `${id}_section`,
  visibleWhen,
  responsiveStyles: typeOf(columns),
  properties: {
    children: [{
      type: 'record:line_items' as const,
      id,
      properties: {
        ...lines,
        readonly: true,
        ...(above || only.length ? { filter: [...(above ? [{ field: above, operator: 'greater_than' as const, value: 0 }] : []), ...only] } : {}),
        sort: sort.map((field) => ({ field, order: 'asc' as const })),
        columns: columns.map((name) => ({ name })),
      },
    }],
  },
});
/** The lines of a document. One of a confirmed order that is not wanted any more stays on it with the quantity zero, and is left off (rule 26). */
export const linesOf = (id: string, childObject: string, relationshipField: string, columns: string[], visibleWhen?: string) =>
  table(id, { childObject, relationshipField, title: 'Lines', above: 'quantity', sort: ['line_number'] }, columns, visibleWhen);
/**
 * What is still to come to a customer, on all their orders: a delivery may be made from several of them, and names none itself.
 * In base units, as *open* is kept. What was promised first stands first, then what was ordered first: a line does not store the number of its order.
 */
export const openLinesOf = (customer: string, visibleWhen: string) =>
  table(
    'erp_open_lines',
    { childObject: 'erp_sales_order_line', relationshipField: 'customer', parentId: customer, title: 'Still to Come', above: 'open_quantity', sort: ['promised_on', 'created_at', 'line_number'] },
    ['sales_order', 'line_number', 'item_code', 'item', 'open_quantity', 'base_unit', 'promised_on'],
    visibleWhen,
  );

/**
 * What stands below the lines of an order for who sees prices: the total, how many lines have no price yet, which it leaves out (rule 28), and the tax.
 * It is one block, so that no sheet ends between a label and its figure. The others may not even ask by price.
 */
export const totalOf = (childObject: string, relationshipField: string, visibleWhen: string) => ({
  type: 'page:section' as const,
  id: 'erp_total_section',
  visibleWhen,
  // Not in `responsiveStyles`: there the linter of 19.0.0 takes this property for a typing error (objectstack-ai/objectstack#45073).
  style: { breakInside: 'avoid' },
  properties: {
    children: [
      details([...ORDER_TOTALS], HAS_TAX),
      details(ORDER_TOTALS.slice(0, 1), FROM_BEFORE),
      // Above the number and not its `prefix`, which has one language.
      remark({ en: 'Lines without a price, not in the total:', 'zh-Hans': '没有价格的行数（未计入合计）：' }),
      {
        type: 'element:number' as const,
        id: 'erp_lines_without_price',
        // The platform prints a number as large as on a dashboard.
        responsiveStyles: { large: { '--text-3xl': '0.875rem' } },
        dataSource: {
          object: childObject,
          filter: [
            { field: relationshipField, operator: 'equals' as const, value: '{record_id}' },
            { field: 'quantity', operator: 'greater_than' as const, value: 0 },
            { field: 'price', operator: 'is_null' as const },
          ],
        },
        properties: { aggregate: 'count' as const },
      },
      remark(PRICES_ARE),
    ],
  },
});
