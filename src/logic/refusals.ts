/** One thing that was found wrong. */
export interface Finding {
  /** One of the code's `reasons`. Its sentence is a line. */
  reason: string;
  params?: Record<string, string>;
}

/**
 * Throws all that was found wrong, which is one thing at least, each by a reason of the code.
 *
 * The reader gets a line for each, at most five and then how many more, and at the end the code's own `message`, which says what follows
 * and is filled from `params`:
 *
 *     Not enough DESK in MAIN: 11 asked, 10 on hand.
 *     Not enough GLUE of batch L1 in SHOP: 6.000 asked, 5.000 on hand.
 *     Nothing was posted.
 *
 * One thing alone is thrown as its `reason`, and the reader gets that one sentence. Where the line does not say enough by itself, `alone` names the
 * reason that does. Where no sentence is written for one, `alone` is null: the line and the `message` say it together.
 *
 * A code that is thrown so has the reason `more` and the param `count`.
 */
export const refuseAll = (code: string, found: Finding[], params: Record<string, string> = {}, alone: string | null = found[0].reason): never => {
  if (found.length === 1 && alone) throw { code, reason: alone, params: { ...params, ...found[0].params } };
  const lines: Finding[] = found.slice(0, 5).map((one) => ({ reason: one.reason, params: { ...params, ...one.params } }));
  if (found.length > 5) lines.push({ reason: 'more', params: { count: String(found.length - 5) } });
  throw { code, params, reasons: lines };
};
