import { divided } from '../amounts.js';
import { decimalsOf } from '../currencies.js';

/** *Set cost* of rule 75 of docs/stages/03/design.md: what one of the base unit costs, by a cost entry. Several about one line are in the order in which they were posted. */
export interface SetCost {
  day: string;
  /** The day from which its reversal counts. */
  reversed: string | null;
  /** In hundred-thousandths of the company's currency. */
  unit_cost: bigint;
}

/** The one that holds on a day: with the latest date, and of one day the one posted last. A reversed one counts until the date of its reversal. */
const inForce = (costs: SetCost[], day: string) =>
  costs.reduce<SetCost | null>((latest, cost) => (cost.day <= day && !(cost.reversed && cost.reversed <= day) && (!latest || cost.day >= latest.day) ? cost : latest), null);

/** What a line that keeps `kept` costs on that day, in coins of the company's currency, or null when no cost is set then. */
export const costSet = (costs: SetCost[], kept: bigint, company: string, day: string): bigint | null => {
  const cost = inForce(costs, day);
  return cost && divided(kept * cost.unit_cost, 10n ** BigInt(10 - decimalsOf(company)));
};
