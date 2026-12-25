/** One thing that is in the way: its reason, and what fills the sentence of that reason. */
export interface Finding {
  reason: string;
  params?: Record<string, string>;
}

/**
 * Refuses for several things at once, each with a sentence of its own. How the reader sees it is told at `REFUSE_ALL` in src/posting/refusals.ts, the same as a text for the
 * bodies that are still texts. test/shared-code.test.ts holds the two together.
 */
export const refuseAll = (code: string, found: Finding[], params: Record<string, string> = {}, alone: string | null = found[0].reason): never => {
  if (found.length === 1 && alone) throw { code, reason: alone, params: { ...params, ...found[0].params } };
  const lines = found.slice(0, 5).map((one) => ({ reason: one.reason, params: { ...params, ...one.params } }));
  if (found.length > 5) lines.push({ reason: 'more', params: { count: String(found.length - 5) } });
  throw { code, params, reasons: lines };
};
