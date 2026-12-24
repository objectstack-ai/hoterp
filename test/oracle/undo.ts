import type { Answer, Work } from './stock';

export type Undo = ReturnType<typeof createUndo>;

/** Changes that a refusal takes back: `act` gives an answer whose refusal leaves no trace of what was changed with `set`. */
export function createUndo(answer: (work: Work) => Answer) {
  const undo: (() => void)[] = [];
  const set = <T extends object>(target: T, patch: Partial<T>) => {
    const before = Object.fromEntries(Object.keys(patch).map((key) => [key, target[key as keyof T]])) as Partial<T>;
    undo.push(() => void Object.assign(target, before));
    Object.assign(target, patch);
  };
  /** Adds a record to a map, or replaces the one of that key. */
  const put = <K, T>(map: Map<K, T>, key: K, value: T) => {
    const before = map.get(key);
    undo.push(() => void (before === undefined ? map.delete(key) : map.set(key, before)));
    map.set(key, value);
  };
  /** Has something done when the answer is a refusal, for what is changed without the two above. */
  const onRefusal = (back: () => void) => void undo.push(back);
  const act = (work: Work) => answer(() => {
    undo.length = 0;
    try {
      return work();
    } catch (error) {
      for (const back of undo.reverse()) back();
      throw error;
    }
  });
  return { set, put, act, onRefusal };
}
