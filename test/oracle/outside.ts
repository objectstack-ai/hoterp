/**
 * Work done outside, where purchase orders and work orders meet: rules 273 and 278 of docs/stages/05/design.md, written from the design
 * alone. What a purchase order line and a receipt do is in `trade.ts`, what a work order and an issue do in `making.ts`. ⛔ A card that
 * writes posting code does not edit it.
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { Making } from './making';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import type { Stock } from './stock';
import type { OrderLine, Trade } from './trade';
import type { Undo } from './undo';

/** An outside operation as the lists *Outside work* show it. */
export interface OutsideWork {
  order: string; operation: number; service: string; supplier: string | null;
  onOrder: string; sent: string; good: string; scrapped: string; atSupplier: string; ready: string; leftToDo: string;
  /** The pieces that can still go: what is ready and not there yet. None for the first operation. */
  toSend: string;
  /** Pieces or materials. */
  somethingToSend: boolean;
  /** What is on order and *not needed any more*. */
  notNeeded: string;
  /** The earliest day of the purchase order lines that have something open. */
  expectedOn: string | null;
  /** Rule 271. */
  supplierName: string | null;
}
export interface TickedWork { order: string; operation: number }

const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);

export function createOutside(stock: Stock['inside'], trade: Trade['inside'], making: Making['inside'], { act }: Undo) {
  const { orderOf, operationOf, progress, isToHandOut, sentFor } = making;
  type WorkOrder = ReturnType<typeof orderOf>;
  type Operation = WorkOrder['operations'][number];

  const linesOf = (order: WorkOrder, { line }: Operation) => stock.outside.lines(order.id, line);
  const onOrder = (order: WorkOrder, operation: Operation) => linesOf(order, operation).reduce((sum, { open }) => sum + open, 0n);
  /** *Left to do* is zero for an order that is not released, as stage 4 shows it. */
  const stepOf = (order: WorkOrder, { line }: Operation) => progress(order).find(({ operation }) => operation.line === line)!;

  /**
   * Rule 278: what stands on the list *not needed any more*. For a reopened order, which is being changed, it goes by what was left while
   * it was last released. An operation that was not reported then has what would be left for the quantity to make.
   */
  const notNeeded = (order: WorkOrder, operation: Operation) => {
    const ordered = onOrder(order, operation);
    switch (order.status) {
      case 'released': return notBelowZero(ordered - stepOf(order, operation).leftToDo);
      case 'draft': return notBelowZero(ordered - (order.revision === 0 ? order.quantity : order.leftWhenReopened!.get(operation.line) ?? stepOf(order, operation).leftToDo));
      default: return ordered;
    }
  };
  const show = (order: WorkOrder, operation: Operation): OutsideWork => {
    const { good, scrapped, ready, leftToDo } = stepOf(order, operation);
    const isReleased = order.status === 'released';
    const { sent, atSupplier } = sentFor(order, operation);
    const toSend = isReleased && progress(order)[0].operation !== operation ? notBelowZero(ready - atSupplier) : 0n;
    return {
      order: order.id, operation: operation.number, service: operation.service!, supplier: operation.supplier, onOrder: formatDecimal(onOrder(order, operation)),
      sent: formatDecimal(sent), good: formatDecimal(good), scrapped: formatDecimal(scrapped), atSupplier: formatDecimal(atSupplier),
      ready: formatDecimal(isReleased ? ready : 0n), leftToDo: formatDecimal(isReleased ? leftToDo : 0n),
      toSend: formatDecimal(toSend), somethingToSend: isReleased && (toSend > 0n || isToHandOut(order, operation)),
      notNeeded: formatDecimal(notNeeded(order, operation)), supplierName: operation.supplierName,
      expectedOn: linesOf(order, operation).flatMap(({ open, due }) => (open > 0n && due !== null ? [due] : [])).sort()[0] ?? null,
    };
  };
  const all = () => [...making.orders.values()].flatMap((order) => order.operations.filter(({ service }) => service !== null).map((operation) => show(order, operation)));

  /** Rule 273: **Order Outside Work**. The drafts are named `as-1`, `as-2` and so on. */
  const orderWork = (ticked: TickedWork[], as: string, by: PermissionSet[]) => {
    stock.allow(by, 'order outside work');
    const bySupplier = new Map<string, OrderLine[]>();
    const drafts = new Set<string>();
    const partly = new Set<string>();
    const left: TickedWork[] = [];
    for (const { order: id, operation: number } of ticked) {
      const order = orderOf(id);
      const operation = operationOf(order, number);
      if (order.status !== 'released' || operation.service === null) {
        left.push({ order: id, operation: number });
        continue;
      }
      const { leftToDo } = stepOf(order, operation);
      const lines = linesOf(order, operation);
      const rest = lines.reduce((sum, { open, waiting }) => sum - open - waiting, leftToDo);
      // Up to the decimals of the product and not of the service: half a piece could never be received.
      const step = stock.stepOf(stock.itemOf(order.product));
      const quantity = rest > 0n ? (rest + step - 1n) / step * step : 0n;
      if (quantity <= 0n) {
        for (const line of lines) if (line.open + line.waiting > 0n) drafts.add(line.order);
        continue;
      }
      for (const line of lines) if (line.isPart) partly.add(line.order);
      const isLast = progress(order).at(-1)!.operation === operation;
      const today = stock.dayOf(stock.now());
      const due = isLast && order.due !== null ? (order.due > today ? order.due : today) : undefined;
      const line: OrderLine = { item: operation.service, quantity: formatDecimal(quantity), operation: { order: id, number }, due };
      bySupplier.set(operation.supplier!, [...(bySupplier.get(operation.supplier!) ?? []), line]);
    }
    const made = [...bySupplier].map(([partner, lines], index) => trade.saveOrder({ id: `${as}-${index + 1}`, kind: 'purchase', partner, lines }, by).id);
    return { made, ...trade.named({ drafts, partly }), ...(left.length > 0 ? { notReleased: left } : {}) };
  };

  return {
    order: (ticked: TickedWork[], as: string, by = ADMINISTRATOR) => act(() => orderWork(ticked, as, by)),
    /** An outside operation with what is on order, sent and at the supplier. */
    of: (order: string, operation: number) => show(orderOf(order), operationOf(orderOf(order), operation)),
    /** The four lists *Outside work*. */
    lists: () => {
      const work = all();
      const has = (value: string) => parseDecimal(value)! > 0n;
      return {
        toOrder: work.filter(({ leftToDo, onOrder: ordered }) => parseDecimal(leftToDo)! > parseDecimal(ordered)!),
        toSend: work.filter(({ somethingToSend }) => somethingToSend),
        atSupplier: work.filter(({ atSupplier }) => has(atSupplier)),
        notNeeded: work.filter((one) => has(one.notNeeded)),
      };
    },
  };
}
