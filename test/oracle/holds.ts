/**
 * What must hold after every step, from *For the test kit* in docs/stages/02/design.md. It looks at plain data, so a test of the app
 * can fill in `Books` from its database and call the same checks; `booksOf` fills them in from the model. That on hand equals the
 * sum of the ledger is in `test/kit/ledger.ts`.
 */
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Model } from './model';

export interface BookLine {
  line: number;
  item: string;
  ordered: string;
  delivered: string;
  returned: string;
  toBeReplaced: string;
  open: string;
  reserved: string;
  /** The request line that a purchase order line names. */
  request?: { request: string; line: number } | null;
}
export interface Books {
  /** `revision` 0: never confirmed. */
  orders: { id: string; kind: 'sales' | 'purchase'; status: string; revision: number; lines: BookLine[] }[];
  /** `baseQuantity` once it is posted. */
  documents: {
    id: string;
    kind: 'receipt' | 'delivery' | 'return';
    status: string;
    lines: { order: string; orderLine: number; baseQuantity?: string; replacement?: boolean }[];
  }[];
  /**
   * The highest percentages the item has had for receipts and for deliveries, as one that is lowered makes nothing wrong that was posted
   * before. The one percentage from before there were two counts for both.
   */
  items: { code: string; decimals: number; mayExceed: string; mayBeDeliveredAbove: string }[];
  /** Purchase requests; `baseQuantity` from Submit on, `null` without an item. */
  requests?: { id: string; status: string; lines: { line: number; item: string | null; baseQuantity: string | null; ordered: string; open: string }[] }[];
  /** Free stock, for every item and warehouse that has any or is on an order line or a material of a work order. */
  free: { item: string; warehouse: string; free: string }[];
}

const number = (value: string) => parseDecimal(value)!;

/** What does not hold, in words. Empty when all is well. */
export function broken({ orders, documents, items, requests = [] }: Books): string[] {
  const found: string[] = [];
  const inForce = documents.filter(({ status }) => status === 'posted');
  for (const order of orders) {
    const live = order.status === 'confirmed' || (order.status === 'draft' && order.revision > 0);
    for (const line of order.lines) {
      const where = `${order.id} line ${line.line}`;
      const say = (holds: boolean, what: string) => {
        if (!holds) found.push(`${where}: ${what}`);
      };
      const sum = { delivered: 0n, returned: 0n, toBeReplaced: 0n };
      for (const { kind, lines } of inForce) {
        for (const one of lines) {
          if (one.order !== order.id || one.orderLine !== line.line) continue;
          const quantity = number(one.baseQuantity!);
          sum[kind === 'return' ? 'returned' : 'delivered'] += quantity;
          if (kind === 'return' && one.replacement) sum.toBeReplaced += quantity;
        }
      }
      for (const name of ['delivered', 'returned', 'toBeReplaced'] as const) {
        say(number(line[name]) === sum[name], `${name} is ${line[name]}, and ${formatDecimal(sum[name])} by the documents in force`);
      }
      const [ordered, delivered, returned, toBeReplaced, open, reserved] =
        [line.ordered, line.delivered, line.returned, line.toBeReplaced, line.open, line.reserved].map(number);
      const rest = ordered - delivered + toBeReplaced;
      say(open === (live && rest > 0n ? rest : 0n), `open is ${line.open}`);
      say(reserved >= 0n && reserved <= open, `reserved is ${line.reserved} of ${line.open} open`);
      say(live || reserved === 0n, `reserved is ${line.reserved} on an order that is not live`);
      say(toBeReplaced >= 0n && toBeReplaced <= returned, `to be replaced is ${line.toBeReplaced} of ${line.returned} returned`);
      say(returned <= delivered, `returned is ${line.returned} of ${line.delivered} delivered`);

      const { decimals, ...item } = items.find(({ code }) => code === line.item)!;
      const percent = number(order.kind === 'sales' ? item.mayBeDeliveredAbove : item.mayExceed);
      const step = 10n ** BigInt(PLACES - decimals);
      const hundred = number('100');
      const most = (ordered * (hundred + percent)) / hundred / step * step;
      say(delivered - toBeReplaced <= most, `rule 35: ${line.delivered} delivered, ${line.toBeReplaced} to be replaced, at most ${formatDecimal(most)}`);
    }
  }
  for (const { id, lines } of inForce) {
    for (const { order: name } of lines) {
      const order = orders.find((one) => one.id === name);
      if (!order || order.status === 'cancelled' || order.revision === 0) found.push(`${id} is in force and names ${name}, ${order?.status ?? 'which is gone'}`);
    }
  }
  for (const { id, status, lines } of requests) {
    for (const line of lines) {
      const naming = orders.filter((order) => order.kind === 'purchase')
        .flatMap((order) => order.lines.filter(({ request }) => request?.request === id && request.line === line.line).map((one) => ({ order, one })));
      const ordered = naming.reduce((sum, { order, one }) => {
        if (order.status === 'closed') return sum + number(one.delivered) - number(one.returned);
        return order.status === 'cancelled' || order.revision === 0 ? sum : sum + number(one.ordered);
      }, 0n);
      const rest = number(line.baseQuantity ?? '0') - ordered;
      const open = status === 'submitted' && rest > 0n ? rest : 0n;
      const where = `${id} line ${line.line}`;
      if (number(line.ordered) !== ordered) found.push(`${where}: ordered is ${line.ordered}, and ${formatDecimal(ordered)} by the orders that name it`);
      if (number(line.open) !== open) found.push(`${where}: open is ${line.open}, not ${formatDecimal(open)}`);
      const stray = naming.find(({ order }) => status === 'draft' && order.status !== 'cancelled');
      if (stray) found.push(`${stray.order.id} is ${stray.order.status} and names ${where}, a draft`);
    }
  }
  return found;
}

/**
 * The goods whose free stock went below zero, or further below it, between two looks. Only a count, scrap and a batch that expires,
 * by midnight or by a corrected expiry, may do that: do not ask after one of these.
 */
export const takenFromReserved = (before: Books, after: Books): string[] => after.free.flatMap(({ item, warehouse, free }) => {
  const was = before.free.find((one) => one.item === item && one.warehouse === warehouse)?.free ?? '0';
  return number(free) < 0n && number(free) < number(was) ? [`${item} in ${warehouse}: free ${was}, then ${free}`] : [];
});

export function booksOf(model: Model): Books {
  const orders = model.orders().map((id) => model.order(id));
  const goods = new Map([
    ...model.balances(),
    ...orders.flatMap(({ lines }) => lines.flatMap(({ item, warehouse }) => (warehouse === null ? [] : [{ item, warehouse }]))),
    ...model.making.orders().flatMap((id) => model.making.order(id).materials.flatMap(({ item, warehouse }) => (warehouse === null ? [] : [{ item, warehouse }]))),
  ].map(({ item, warehouse }) => [JSON.stringify([item, warehouse]), { item, warehouse }]));
  return {
    orders,
    documents: model.documents().map((id) => model.document(id)),
    requests: model.requests().map((id) => model.request(id)),
    items: [...new Set(orders.flatMap(({ lines }) => lines.map(({ item }) => item)))].map((code) => (
      { code, decimals: model.item(code).decimals, ...model.highestExceed(code) }
    )),
    free: [...goods.values()].map(({ item, warehouse }) => ({ item, warehouse, free: model.available(item, warehouse).free })),
  };
}
