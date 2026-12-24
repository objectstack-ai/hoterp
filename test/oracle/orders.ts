/**
 * What may happen when several people act at the same moment: the same as if they had acted one after the other, in some order.
 * So the allowed outcomes are those of every order, and a test on the running app checks that it got one of them.
 */
import type { Model } from './model';

/** One person's act; `person` counts from 0 and tells apart people who do the same thing. */
export type Deed<M = Model> = (model: M, person: number) => void;

/**
 * The different outcomes of all orders. `start` makes the model anew each time; `read` picks what counts as the outcome. The same
 * function given several times is one kind of deed: 40 equal ones have one order. With `same`, two beginnings that did the same
 * number of each kind and leave the same `same(model)` are gone on with only once: it has to hold everything that the rest depends on.
 */
export function allowedOutcomes<T, M = Model>(start: () => M, deeds: Deed<M>[], read: (model: M) => T, same?: (model: M) => unknown): T[] {
  const found = new Map<string, T>();
  const seen = new Set<string>();
  const kinds = [...new Set(deeds)];
  const goOn = (done: Deed<M>[]) => {
    const left = kinds.map((kind) => deeds.filter((deed) => deed === kind).length - done.filter((deed) => deed === kind).length);
    const isEnd = done.length === deeds.length;
    if (isEnd || same) {
      const model = start();
      done.forEach((deed, person) => deed(model, person));
      if (isEnd) {
        const outcome = read(model);
        found.set(JSON.stringify(outcome), outcome);
        return;
      }
      const reached = JSON.stringify([left, same!(model)]);
      if (seen.has(reached)) return;
      seen.add(reached);
    }
    kinds.forEach((kind, index) => {
      if (left[index] > 0) goOn([...done, kind]);
    });
  };
  goOn([]);
  return [...found.values()];
}
