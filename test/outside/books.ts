import type { OutsideBooks } from '../oracle/outside-story';
import type { Shop } from './shop';

const text = (quantity: unknown) => String(Number(quantity ?? 0));
const dayOf = (value: unknown) => (value instanceof Date ? value.toLocaleDateString('sv') : String(value).slice(0, 10));

/** What the app's database has for `brokenOutside` of the second calculation (test/oracle/README.md, *Checking work done outside*). Everything goes by its id. */
export const outsideBooks = async ({ rows }: Pick<Shop, 'rows'>): Promise<OutsideBooks> => {
  const operations = (await rows('erp_work_order_operation')).sort((a, b) => a.operation_number - b.operation_number);
  const numberOf = new Map(operations.map(({ id, operation_number }) => [id, Number(operation_number)]));
  const workOf = new Map(operations.map(({ id, work_order }) => [id, work_order as string]));
  const statusOf = new Map((await rows('erp_work_order')).map(({ id, status }) => [id, status as string]));
  const orderLines = (await rows('erp_purchase_order_line')).sort((a, b) => a.line_number - b.line_number);
  const receiptLines = (await rows('erp_purchase_receipt_line')).sort((a, b) => a.line_number - b.line_number);
  const lineOf = new Map(receiptLines.map(({ id, purchase_receipt, line_number }) => [id, [purchase_receipt as string, line_number] as const]));
  const receipts = (await rows('erp_purchase_receipt')).filter(({ status }) => status !== 'draft');
  const reversalOf = new Map(receipts.filter(({ reverses }) => reverses).map(({ id, reverses }) => [reverses as string, id as string]));
  // The second calculation names a report by its receipt and line. A report that takes one back keeps the line of the first receipt here, and belongs to the reversal of that receipt.
  const reports = (await rows('erp_production_report')).filter(({ status }) => status !== 'draft');
  const nameOf = new Map(reports.map(({ id, status, receipt_line }) => {
    const [receipt, line] = lineOf.get(receipt_line) ?? [];
    return [id, receipt ? `${status === 'reversal' ? reversalOf.get(receipt) : receipt}/${line}` : (id as string)];
  }));
  const warehouses = new Map((await rows('erp_warehouse')).map(({ id, code }) => [id, code as string]));
  return {
    operations: operations.map((one) => {
      const before = operations.filter(({ work_order, reported }) => work_order === one.work_order && reported).filter(({ operation_number }) => operation_number < one.operation_number).at(-1);
      return {
        order: one.work_order, status: statusOf.get(one.work_order)!, number: one.operation_number, service: one.service, good: text(one.good_quantity), scrapped: text(one.scrapped_quantity),
        before: before ? text(before.good_quantity) : null, onOrder: text(one.on_order_quantity), sent: text(one.service && one.sent_quantity), atSupplier: text(one.at_supplier_quantity),
      };
    }),
    purchases: (await rows('erp_purchase_order')).map(({ id, status, revision }) => ({
      id, status, confirmedOnce: Number(revision ?? 0) > 0,
      lines: orderLines.filter(({ purchase_order }) => purchase_order === id).map((line) => ({
        line: line.line_number, ...(line.work_order_operation ? { operation: { order: workOf.get(line.work_order_operation)!, number: numberOf.get(line.work_order_operation) ?? null } } : {}),
        paysScrap: Boolean(line.scrapped_is_paid), ordered: text(line.ordered_quantity ?? line.quantity), delivered: text(line.delivered_quantity), open: text(line.open_quantity),
      })),
    })),
    receipts: receipts.map(({ id, status, receipt_date, warehouse, reverses }) => ({
      id, status, date: dayOf(receipt_date), warehouse: warehouses.get(warehouse)!, reverses: reverses ?? null,
      lines: receiptLines.filter(({ purchase_receipt }) => purchase_receipt === id).map((line) => {
        const ordered = orderLines.find((one) => one.id === line.order_line)!;
        return { line: line.line_number, order: ordered.purchase_order, orderLine: ordered.line_number, good: text(line.quantity), scrapped: text(line.scrapped_quantity) };
      }),
    })),
    reports: reports.map(({ id, work_order, operation, status, report_date, good_quantity, scrapped_quantity, reverses }) => ({
      id: nameOf.get(id)!, order: work_order, operation: numberOf.get(operation)!, status, date: dayOf(report_date), good: text(good_quantity), scrapped: text(scrapped_quantity), reverses: reverses ? nameOf.get(reverses)! : null,
    })),
    issues: (await rows('erp_material_issue')).map(({ kind, work_order, work_order_operation, status, pieces_quantity }) => ({
      kind, order: work_order, operation: work_order_operation ? numberOf.get(work_order_operation)! : null, status, pieces: text(pieces_quantity),
    })),
  };
};
