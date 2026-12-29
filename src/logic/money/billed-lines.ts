import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { allOf, byId, inChunks } from '../records.js';

type BillLine = AppRecord<'erp_sales_bill_line'>;

/** The lines of posted bills that name these lines of sales orders, with their bills, and by the line of a bill the lines of posted credits that credit it. */
export const billedLines = async (ctx: Ctx, orderLines: string[]) => {
  const naming: BillLine[] = [];
  for (const some of inChunks(orderLines, 100))
    naming.push(...(await allOf(ctx, 'erp_sales_bill_line', { order_line: { $in: some } }, [
      'sales_bill', 'order_line', 'credited_line', 'line_number', 'quantity', 'base_units_per_unit', 'base_quantity', 'price', 'discount', 'tax_rate', 'amount', 'tax', 'price_only',
    ])));
  const bills = await byId(ctx, 'erp_sales_bill', naming.map((line) => line.sales_bill), ['status', 'kind', 'bill_number', 'bill_date', 'currency']);
  const billed: BillLine[] = [];
  const credits = new Map<string, BillLine[]>();
  for (const line of naming.filter(({ sales_bill }) => bills.get(sales_bill)!.status === 'posted')) {
    if (bills.get(line.sales_bill)!.kind !== 'credit') billed.push(line);
    else if (line.credited_line) credits.set(line.credited_line, [...(credits.get(line.credited_line) ?? []), line]);
  }
  return { bills, billed, credits };
};
