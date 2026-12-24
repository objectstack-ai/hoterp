/** Who is told what: rule 174 of docs/stages/06-equipment/design.md. **Card 7 writes this file**, the function with this signature or with another it says why. */
export interface Notices {
  /**
   * Writes one `erp_maintenance_notice` for each of these people, unless a row with its key is there already; the flow sends it. Someone who is banned, no longer a
   * member or missing is replaced by the administrators, as in rule 25. ⛔ Whatever can refuse comes before the first notice.
   */
  tell(people: (string | null)[], notice: { about: string; title: string; message: string; maintenance_job: string; stock_movement?: string }): Promise<void>;
}
/** The source text for Finish, Cancel and Ask for Parts. A text below that needs it puts it in front of its own. ⛔ Never copy it by hand. */
export const NOTICES = `
// rule 174; the notices card fills this in
const tell = async (people, notice) => {};
`;

/** For the hook of a job, after insert and update: whoever it is given to is told, unless they gave it to themselves. */
export const tellAssigned = `
      // Still to come, by card 7: the notice for whom the job is assigned to.
`;
/** For the maintenance check, after it has written what is overdue: the person the job is assigned to and the one who maintains the machine are told, once for each time. */
export const tellOverdue = `
      // Still to come, by card 7: the notices for what is overdue.
`;
