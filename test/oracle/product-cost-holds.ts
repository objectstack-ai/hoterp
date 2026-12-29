/** What must hold for what a product costs once the costing job has run: rules 129 to 133 of docs/stages/04/design.md. On the model; `cost-holds.ts` looks at the value ledger. */
import { formatDecimal, parseDecimal } from './decimal';
import type { Model } from './model';

const number = (value: string) => parseDecimal(value)!;
const LAST_DAY = '9999-12-31';

/** What each item is worth at the end of each day is what its rows of the value ledger come to, and its quantity what the stock ledger says. */
export function brokenDays(model: Model): string[] {
  const [ledger, values] = [model.ledger(), model.costs.valueRows()];
  const itemOf = new Map(ledger.map(({ row, item }) => [row, item]));
  const found: string[] = [];
  for (const day of daysOf(model)) {
    const all = new Map<string, { quantity: bigint; value: bigint }>();
    const add = (item: string, quantity: bigint, value: bigint) => {
      const so = all.get(item) ?? { quantity: 0n, value: 0n };
      all.set(item, { quantity: so.quantity + quantity, value: so.value + value });
    };
    for (const { date, item, quantity } of ledger) if (date <= day) add(item, number(quantity), 0n);
    for (const { date, row, amount } of values) if (date <= day) add(itemOf.get(row)!, 0n, number(amount));
    for (const [item, { quantity, value }] of all) {
      const says = model.costs.onDay(item, day);
      if (number(says.quantity) !== quantity || number(says.value) !== value) {
        found.push(`${says.quantity} ${item} are worth ${says.value} at the end of ${day}, and the ledgers have ${formatDecimal(quantity)} for ${formatDecimal(value)}`);
      }
    }
  }
  return found;
}
/** The days after the last closing: what is posted later with a date before it counts from the day after (rule 82 of stage 3). */
export const daysOf = (model: Model) => [...new Set([...model.ledger(), ...model.costs.valueRows()].map(({ date }) => date))].filter((day) => day > model.accountsClosedThrough()).sort();

/** What does not hold, in words. */
export function brokenProductCosts(model: Model, day = LAST_DAY): string[] {
  const { making: costs } = model.costs;
  const found: string[] = [];
  const [losses, notSettled, inProgress] = [costs.losses(day), costs.notSettled(day), costs.inProgress(day)];
  // Rule 131: all that a settled order cost is on what it made.
  for (const id of model.making.orders()) {
    const { status, finishedOn } = model.making.order(id);
    if (status !== 'finished' || finishedOn! > day || id in losses || id in notSettled) continue;
    const [cost, output] = [costs.cost(id, day), costs.output(id, day)];
    for (const kind of ['material', 'work', 'outside'] as const) if (cost[kind] !== output[kind]) found.push(`${id} cost ${cost[kind]} of ${kind} and what it made carries ${output[kind]}`);
  }
  // Rule 132: what left stock for work orders, with their work, is on what was made or on one of the lists.
  const { returns, reports, takenOff } = costs.beside(day);
  const listed = [...[losses, notSettled, inProgress].flatMap((list) => Object.values(list).map(({ together }) => together)), returns, reports, takenOff].reduce((all, one) => all + number(one), 0n);
  // A stock movement can have the reason *made* or *used in making* too, and is for no work order.
  const isByHand = (document: string) => !model.making.reports().includes(document) && !model.making.issues().includes(document);
  const byHand = new Set(model.ledger().filter(({ reason, document }) => ['made', 'used in making'].includes(reason) && isByHand(document)).map(({ row }) => row));
  const others = model.costs.valueRows().filter((one) => byHand.has(one.row) && one.kind !== 'added' && one.date <= day).reduce((all, { amount }) => all + number(amount), 0n);
  // Rule 293: what suppliers did is on it by their bills, and by what is received and not billed.
  const forOrders = model.orders().flatMap((id) => model.order(id).lines.filter(({ operation }) => operation).map(({ line }) => model.costs.outside.received(id, line, day))).flat();
  const isCounted = model.costs.figures(null, day).outsideWorkNotBilled !== undefined;
  const outside = isCounted ? forOrders.reduce((all, { billed, expected }) => all + number(billed) + number(expected), 0n) : 0n;
  const onAccount = outside + number(costs.work(day)) - number(model.costs.figures(null, day).changes.production ?? '0') + others;
  if (isCounted) {
    const { notBilled } = model.costs.outside.production(day);
    const waiting = forOrders.reduce((all, { expected }) => all + number(expected), 0n);
    if (number(notBilled) !== waiting) found.push(`${notBilled} of outside work is not billed, and the receipts say ${formatDecimal(waiting)}`);
  }
  if (listed !== onAccount) found.push(`${formatDecimal(onAccount)} is on the account of production, and the lists explain ${formatDecimal(listed)}`);
  return found;
}
