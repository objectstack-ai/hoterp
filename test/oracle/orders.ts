/**
 * What may happen when several people act at the same moment: the same as if they had acted one after the other, in some order.
 * So the allowed outcomes are those of every order, and a test on the running app checks that it got one of them.
 */
import type { Model } from './model';

/** One person's act; `person` counts from 0 and tells apart people who do the same thing. */
export type Deed = (model: Model, person: number) => void;

/** Every different order of the deeds. The same function given several times is one kind of deed: 40 equal ones have one order. */
function* orders(deeds: Deed[]): Generator<Deed[]> {
  if (deeds.length === 0) yield [];
  for (const first of new Set(deeds)) {
    const rest = [...deeds];
    rest.splice(rest.indexOf(first), 1);
    for (const order of orders(rest)) yield [first, ...order];
  }
}

/** The different outcomes of all orders. `start` makes the model anew each time; `read` picks what counts as the outcome. */
export function allowedOutcomes<T>(start: () => Model, deeds: Deed[], read: (model: Model) => T): T[] {
  const found = new Map<string, T>();
  for (const order of orders(deeds)) {
    const model = start();
    order.forEach((deed, person) => deed(model, person));
    const outcome = read(model);
    found.set(JSON.stringify(outcome), outcome);
  }
  return [...found.values()];
}
