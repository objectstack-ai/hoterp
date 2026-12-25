/**
 * Every refusal of stage 6, part 6E-1, by rule of docs/stages/06-equipment/design.md: the one place where their sentences are written. `refusals.ts` puts them
 * together with those of stages 1 and 2, which hold here too: the quantity of a part (rule 1), a day in the future, a warehouse that is not active. Its head
 * says what a body passes. Besides that:
 *
 * - `machine`: name and code, as in 'Panel Saw (SAW)'; `job`: its number, as in 'MJ-000012'; `jobs`: several numbers, separated by commas; `plan`: its name;
 * - days as YYYY-MM-DD, moments as 'YYYY-MM-DD HH:MM' where the company is;
 * - `steps`: several steps as one text, as in '2. Grease the mast, 5. Check the chain'.
 *
 * Rules 156, 157, 158, 160, 165, 171, 173 and 174 decide what happens and refuse nothing. What a plan may look like needs nothing but its record: the limits of
 * rule 155 are on its fields and in its `validations`.
 */
export const MAINTENANCE_REFUSALS = {
  // 151: equipment that rests
  MACHINE_INACTIVE: {
    message: '{{machine}} is inactive, so it gets no jobs. Make it active first.',
    status: 409,
    params: ['machine', 'job'],
    reasons: {
      report: { message: '{{machine}} is inactive, so no fault is reported on it.' },
      reopen: { message: '{{job}} cannot be reopened, because {{machine}} is inactive. Make it active first.' },
      standstill: { message: '{{machine}} is inactive, so it does not count as standing still.' },
    },
  },
  MACHINE_HAS_JOBS: {
    message: '{{machine}} cannot be made inactive, because these jobs are not finished: {{jobs}}. Finish or cancel them first.',
    status: 409,
    params: ['machine', 'jobs'],
  },

  // How long a plan is
  PLAN_TOO_LONG: {
    message: '{{plan}} already has 100 steps, and a plan has no more than that.',
    status: 409,
    params: ['plan'],
    reasons: { parts: { message: '{{plan}} already has 50 parts, and a plan has no more than that.' } },
  },

  // 159, 161: the jobs of a plan
  PLAN_INACTIVE: { message: '{{plan}} is inactive, so it makes no job. Make the plan active first.', status: 409, params: ['plan'] },
  PLAN_HAS_JOB: {
    message: '{{plan}} on {{machine}} already has a job that is not finished: {{job}}, due on {{due_on}}.',
    status: 409,
    params: ['plan', 'machine', 'job', 'due_on'],
  },
  // Only the maintenance check meets it, when somebody was faster and changed the plan. It goes on to the next plan.
  PLAN_NOT_DUE: { message: '{{plan}} on {{machine}} is next due on {{due_on}}, so its job is not made yet.', status: 409, params: ['plan', 'machine', 'due_on'] },
  PLAN_KEEPS_JOBS: { message: '{{plan}} has jobs, so it is not deleted. Make it inactive instead.', status: 409, params: ['plan'] },

  // 162: Report a Fault. A picture has to be a file that the caller uploaded.
  PICTURE_NOT_FOUND: { message: 'The picture could not be found, or somebody else uploaded it. Upload it again.', status: 400 },

  // 163 to 167: the states of a job, who comes too late, and what goes with which state
  JOB_JUST_CLOSED: {
    message: '{{job}} has just been finished or cancelled, so your change was not saved.',
    status: 409,
    params: ['job'],
  },
  JOB_ALREADY_STARTED: { message: '{{job}} is already in progress.', status: 409, params: ['job'] },
  JOB_ALREADY_DONE: { message: '{{job}} is already done.', status: 409, params: ['job'] },
  JOB_IS_CANCELLED: { message: '{{job}} is cancelled. A maintenance manager can reopen it.', status: 409, params: ['job'] },
  // Thrown with every reason that holds, so that the answer names everything that is missing.
  JOB_INCOMPLETE: {
    message: '{{job}} is not finished yet.',
    status: 409,
    params: ['job', 'steps'],
    reasons: {
      result: { message: 'Enter a result for {{steps}}.' },
      note: { message: 'Write a note on {{steps}}: what was put right, or what is not OK.' },
      work_done: { message: 'Write what was done.' },
      certificate: { message: 'Attach the certificate that the plan asks for.' },
    },
  },
  DONE_TOO_EARLY: {
    message: '{{job}} cannot be done on {{date}}, because the job of its plan before it, {{other}}, was done on {{other_date}}.',
    status: 409,
    params: ['job', 'date', 'other', 'other_date'],
    reasons: {
      cancelled: { message: '{{job}} cannot be done on {{date}}, because the job of its plan before it, {{other}}, was cancelled on {{other_date}}.' },
      reported: { message: '{{job}} cannot be done on {{date}}, because it was reported on {{other_date}}.' },
    },
  },
  CANCEL_REASON_MISSING: { message: 'Write why {{job}} is cancelled.', status: 400, params: ['job'] },
  CANCEL_NOT_ALLOWED: {
    message: '{{job}} belongs to the plan {{plan}}, so only a maintenance manager cancels it.',
    status: 403,
    params: ['job', 'plan'],
  },
  JOB_NOT_CLOSED: { message: '{{job}} is neither done nor cancelled, so it does not need to be reopened.', status: 409, params: ['job'] },
  PLAN_HAS_LATER_JOB: {
    message: '{{job}} cannot be reopened, because its plan has a later job: {{later}}, due on {{due_on}}.',
    status: 409,
    params: ['job', 'later', 'due_on'],
  },

  // Document states: a job is never deleted, and what stays on it
  JOB_STAYS: { message: '{{job}} is part of the history of its machine and cannot be deleted. If nobody is to do it, press Cancel Job.', status: 409, params: ['job'] },
  STEP_STAYS: {
    message: 'The step "{{step}}" came with the job, so it stays. When it is not done, enter the result Does Not Apply.',
    status: 409,
    params: ['step', 'repair'],
    reasons: {
      to_repair: { message: 'The step "{{step}}" says what is to be repaired, so it stays.' },
      repair: { message: 'The step "{{step}}" has gone into the repair {{repair}}, so it stays.' },
    },
  },

  // 162 and 170: an answer of a dialog that would otherwise be dropped in silence
  TIME_WITHOUT_ANSWER: {
    message: 'You entered since when, but not that {{machine}} stands still. Say so too, or leave the time empty.',
    status: 400,
    params: ['machine'],
    reasons: { runs_again: { message: 'You entered since when, but not that {{machine}} runs again. Say so too, or leave the time empty.' } },
  },

  // 168: the cost of outside work
  COST_NOT_POSSIBLE: {
    message: 'The cost of outside work is zero or more.',
    status: 400,
    params: ['cost', 'currency', 'decimals'],
    reasons: {
      decimals: { message: '{{cost}} has more decimals than the {{decimals}} of {{currency}}.' },
      whole: { message: '{{currency}} has no decimals, so {{cost}} is not possible.' },
      too_high: { message: '{{cost}} is too high for a cost.' },
      two_decimals: { message: '{{cost}} has more than two decimals.' }, // the company has chosen no currency
    },
  },

  // 169, 170: standstills
  STANDSTILL_OVERLAPS: {
    message: '{{machine}} already stood still from {{from}} to {{to}}. Two standstills cannot overlap.',
    status: 409,
    params: ['machine', 'from', 'to'],
    reasons: { going_on: { message: '{{machine}} has been standing still since {{from}}. Two standstills cannot overlap.' } },
  },
  STANDSTILL_IN_FUTURE: { message: '{{moment}} is later than now.', status: 400, params: ['moment'] },
  STANDSTILL_WITHOUT_LENGTH: { message: 'The standstill of {{machine}} from {{from}} cannot end at {{to}}. It has to end later than it begins.', status: 400, params: ['machine', 'from', 'to'] },
  STANDS_STILL_ALREADY: { message: '{{machine}} has been standing still since {{from}}.', status: 409, params: ['machine', 'from'] },
  RUNS_ALREADY: { message: '{{machine}} is not standing still.', status: 409, params: ['machine'] },
  RUNS_SINCE_MISSING: {
    message: 'Enter since when {{machine}} has been running again, because the work was done on {{date}}.',
    status: 400,
    params: ['machine', 'date'],
  },

  // 172: parts
  NOTHING_TO_ASK_FOR: {
    message: 'Every part of {{job}} has already been asked for.',
    status: 409,
    params: ['job'],
    reasons: { no_parts: { message: '{{job}} has no parts yet. Add them, then ask for them.' } },
  },
  PART_ASKED_FOR: {
    message: 'Line {{line}}: {{item}} has been asked for on {{document}}, so it stays as it is. Delete it from that draft first.',
    status: 409,
    params: ['line', 'item', 'document'],
    reasons: { handed_out: { message: 'Line {{line}}: {{item}} was handed out with {{document}}, so it stays as it is. Add another line for more.' } },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
