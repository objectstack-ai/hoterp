/** What docs/stages/06-equipment/design.md says under *Document states* about a step of a job, in the hook of the steps. **Card 4 writes this text.** */

/**
 * For the hook of a job's step, after `lineOf`, before insert, update and delete: a step that a person added may be deleted while the job is unfinished. One that the system put
 * there (`copied`) stays, and so does one that has gone into a repair (STEP_STAYS). Its words are kept by the field itself,
 * and its place may change, because the grid numbers every row again when one is added, deleted or dragged.
 */
export const stepOfJob = `
      // Still to come, by card 4: STEP_STAYS.
`;
