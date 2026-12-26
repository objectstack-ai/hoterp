/** What posting a report can say, in this order in the name of an outcome: `to_inspect_and_count_again`. */
const SAID = ['to_inspect', 'count_again', 'expiry'] as const;

/**
 * The messages for whatever comes together, made from one sentence for each: that the good pieces wait (rule 211 of docs/stages/06-quality/design.md), what is to be counted again
 * (rule 22a), and an expiry that was replaced (rule 118). They are read in the order in which they are given.
 */
export const outcomesOf = (posted: string, sentences: Record<(typeof SAID)[number], string>, space: string) => {
  const inOrder = Object.keys(sentences) as (typeof SAID)[number][];
  const messages: Record<string, string> = {};
  for (let some = 1; some < 2 ** SAID.length; some++) {
    const said = SAID.filter((_, i) => some & (1 << i));
    messages[said.join('_and_')] = [posted, ...inOrder.filter((one) => said.includes(one)).map((one) => sentences[one])].join(space);
  }
  return messages;
};

/** `report` is how the message names the report. */
export const reportOutcomes = (report: string) =>
  outcomesOf(`${report} is posted.`, {
    to_inspect: 'Its good pieces wait to be inspected: {{ result.inspection }}.',
    expiry: 'Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}.',
    count_again: 'What the report moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  }, ' ');
