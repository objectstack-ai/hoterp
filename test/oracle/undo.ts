import type { Stock } from './stock';

export type Undo = ReturnType<typeof createUndo>;

/** Changes that a refusal takes back: `act` gives an answer whose refusal leaves no trace of what was changed with `set`. */
export function createUndo(answer: Stock['inside']['answer']) {
  const undo: (() => void)[] = [];
  const set = <T extends object>(target: T, patch: Partial<T>) => {
    const before = Object.fromEntries(Object.keys(patch).map((key) => [key, target[key as keyof T]])) as Partial<T>;
    undo.push(() => void Object.assign(target, before));
    Object.assign(target, patch);
  };
  /** Has something done when the answer is a refusal, for what is changed without `set`. */
  const onRefusal = (back: () => void) => void undo.push(back);
  const act = (work: Parameters<typeof answer>[0]) => answer(() => {
    undo.length = 0;
    try {
      return work();
    } catch (error) {
      for (const back of undo.reverse()) back();
      throw error;
    }
  });
  return { set, act, onRefusal };
}
