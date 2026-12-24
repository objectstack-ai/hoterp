/**
 * Standstills: rules 169 to 171 of docs/stages/06-equipment/design.md. **Card 5 writes this file**, the functions with these signatures or with others it says why.
 */
export interface Standstills {
  /**
   * Rule 169: begins a standstill unless one is going on, and answers whether it did. For Report a Fault, Start and *Stands Still*. The machine has been taken
   * before. ⛔ Report a Fault calls it before it inserts the repair, so the job is entered on the standstill afterwards.
   */
  beginStandstill(machine: Record<string, unknown>, how: { since: string; cause: 'breakdown' | 'maintenance' | 'other'; note?: string }): Promise<{ id: string; begun: boolean }>;
  /** Rule 170: ends the one that is going on, for Finish, Cancel, *Runs Again* and a machine that is made inactive. One that ends in the minute it began is deleted. */
  endStandstill(machine: Record<string, unknown>, at: string): Promise<void>;
}
/** The source text goes behind `LOCKS`, and a hook text below that needs it puts it in front of its own. ⛔ Never copy it by hand. */
export const STANDSTILLS = `
const beginStandstill = async (machine, how) => { throw { code: 'NOT_BUILT_YET' }; };
const endStandstill = async (machine, at) => { throw { code: 'NOT_BUILT_YET' }; };
`;

/** For the hook of a standstill that a person enters or changes, before insert, update and delete: takes the machine, checks the times, works out the hours. */
export const standstillEntered = `
      // Still to come, by card 5: STANDSTILL_OVERLAPS, STANDSTILL_IN_FUTURE, STANDSTILL_WITHOUT_LENGTH, and the hours.
`;
/** For the same hook, after insert, update and delete: *standing still since* of the machine, and `machine_stands_still` of its unfinished jobs. */
export const machineShowsStandstill = `
      // Still to come, by card 5: what the machine and its unfinished jobs show.
`;
/** For the hook of a machine that is made inactive, after `machineRests`: a standstill that is going on ends (rule 151). */
export const restingMachineRuns = `
      // Still to come, by card 5: the end of a standstill that is going on.
`;
/** For the hook of every new job, before insert and after `jobOfPlan`: `machine_stands_still` as the machine has it. */
export const jobOfStandingMachine = `
      // Still to come, by card 5: machine_stands_still.
`;
/** For the maintenance check: the hours of every standstill that is going on, up to now (rule 171). */
export const hoursSoFar = `
      // Still to come, by card 5: the hours of what still stands still.
`;
