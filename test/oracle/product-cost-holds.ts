/** What must hold for what a product costs once the costing job has run: rules 129 to 133 of docs/stages/04/design.md. On the model; `cost-holds.ts` looks at the value ledger. */
import { formatDecimal, parseDecimal } from './decimal';
import type { Model } from './model';

const number = (value: string) => parseDecimal(value)!;
const LAST_DAY = '9999-12-31';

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
  const onAccount = number(costs.work(day)) - number(model.costs.figures(null, day).changes.production ?? '0') + others;
  if (listed !== onAccount) found.push(`${formatDecimal(onAccount)} is on the account of production, and the lists explain ${formatDecimal(listed)}`);
  return found;
}
