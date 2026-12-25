/**
 * When the hook of a job's steps or parts runs. Lines that the system copies pass it by, which saves a sandbox of 30 ms for each: it says so in `copied` and gives them
 * their places. A link that the system writes passes too, and so does the platform when it empties the link of a part whose draft is deleted, also on a done job
 * (rule 172). A person cannot pass: these fields are read-only, and the platform takes them out of what a person writes before it evaluates the condition.
 */
export const jobLineWrittenByHand = (link: 'repair' | 'movement_line') =>
  `previous == null ? !(has(record.copied) && record.copied == true) : (has(record.${link}) ? record.${link} : null) == (has(previous.${link}) ? previous.${link} : null)`;

/**
 * The same for the steps and parts of a plan, which *Copy to Other Equipment* copies: a plan with 20 steps goes to 100 machines in one press. The plan they come from has
 * room for them, and so has the copy. The demo plans bring their steps and parts so too.
 */
export const planLineWrittenByHand = 'previous != null || !(has(record.copied) && record.copied == true)';
