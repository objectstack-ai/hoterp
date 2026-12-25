import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { MaintenanceJobStep } from '../../objects/maintenance-job-step.object.js';
import { MaintenanceJob } from '../../objects/maintenance-job.object.js';
import { MaintenancePlanStep } from '../../objects/maintenance-plan-step.object.js';
import { Supplier } from '../../objects/supplier.object.js';
import { maintenancePlans } from './plans.js';

// A year of work on the machines of Maple Lane Furniture, in every state: one job is overdue and two wait for parts. The past jobs of a plan end where the plan is next
// due, and the breakdowns are those of standstills.ts. Days are counted back from the day the development server first loads them.
//
// The hooks of a new job do the rest. One that is open gets its fields, its steps and its parts from its plan. One that is done or cancelled gets only its number
// within the plan, and the plan counts on from it, so the jobs of a plan stand here in the order in which they were made.
const env: Seed['env'] = ['dev'];
const day = (ago: number) => (ago < 0 ? cel`daysFromNow(${-ago})` : cel`daysAgo(${ago})`);
const at = (ago: number, time: string) => {
  const [hours, minutes] = time.split(':');
  return cel`daysAgo(${ago}) + duration(${`${Number(hours)}h${Number(minutes)}m`})`;
};
/** By which standstills.ts and company.ts name a job. */
export const jobId = (id: string) => `maple_lane_job_${id}`;

/** Two firms from outside, for what the workshop does not do by itself. */
const firms = defineSeed(Supplier, {
  env,
  externalId: 'code',
  records: [
    { code: 'S-1101', name: 'Harbor Lift Inspection', contact_person: 'Ruth Calloway', phone: '+1 802 555 0121', email: 'office@harborlift.example', currency: 'USD', billing_address: { street: '14 Dockside Lane', city: 'Lakeside', state: 'NH', postalCode: '03999', countryCode: 'US' } },
    { code: 'S-1102', name: 'Hygran Service', contact_person: 'Anton Weiss', phone: '+1 802 555 0122', email: 'service@hygran.example', currency: 'USD', billing_address: { street: '2 Meter Court', city: 'Graniteville', state: 'NY', postalCode: '12999', countryCode: 'US' } },
  ],
});

type Row = Record<string, unknown>;
type Step = [what: string, result: 'ok' | 'put_right' | 'not_ok' | 'does_not_apply' | null, note?: string];
interface DemoJob { id: string; row: Row; steps?: Step[] }

/** The steps of a plan, as they came out: all OK, but for those that are named. */
const planSteps = (plan: string, others: Record<string, [Step[1], string]> = {}): Step[] =>
  (maintenancePlans.find(({ object }) => object === MaintenancePlanStep.name)!.records as { maintenance_plan: string; what: string }[])
    .filter(({ maintenance_plan }) => maintenance_plan === plan)
    .map(({ what }) => (others[what] ? [what, ...others[what]] : [what, 'ok']));

/** One of a plan that was due and done so many days ago. */
const planned = (id: string, equipment: string, plan: string, [due, done]: [number, number], row: Row = {}, others?: Parameters<typeof planSteps>[1]): DemoJob => ({
  id,
  row: { equipment, plan, kind: 'maintenance', subject: plan, status: 'done', due_on: day(due), planned_for: day(due), done_on: day(done), assigned_to: 'Dana Whitfield', ...row },
  steps: planSteps(plan, others),
});
/** A fault that somebody reported, and that was repaired so many days ago. */
const repaired = (id: string, equipment: string, subject: string, by: string, [reported, time]: [number, string], done: number, row: Row): DemoJob => ({
  id,
  row: {
    equipment, subject, kind: 'repair', status: 'done', reported_by: by, reported_at: at(reported, time), planned_for: day(reported), done_on: day(done), assigned_to: 'Dana Whitfield', ...row,
  },
});

const JOBS: DemoJob[] = [
  planned('lift_inspection', 'LIFT-1', 'Yearly Inspection of the Forklift', [341, 344], { assigned_to: 'Marcus Reyes', supplier: 'S-1101', outside_cost: 385, work_done: 'Passed. The certificate is in the binder in the office.' }),
  planned('meter_calibration', 'METER-1', 'Calibration of the Moisture Meter', [346, 339], { assigned_to: 'Marcus Reyes', supplier: 'S-1102', outside_cost: 142.5, work_done: 'It showed 0.4 % too much and was set right.' }),
  planned('compressor_service', 'COMP-1', 'Compressor Service', [174, 171], { hours_worked: 1.5, work_done: 'All as planned.' }, { 'Check and change the belts': ['put_right', 'One was worn. Both are new.'] }),
  repaired('saw_belt', 'SAW-1', 'The saw stopped with a bang, and it smells of rubber', 'Owen Castellano', [168, '9:25'], 168, { hours_worked: 3.75, work_done: 'The drive belt had broken. Put on a new one and set its tension.' }),
  {
    id: 'van_tyres',
    row: { equipment: 'VAN-1', subject: 'Put on the winter tyres', kind: 'maintenance', status: 'done', planned_for: day(151), done_on: day(151), assigned_to: 'Marcus Reyes', hours_worked: 2, work_done: 'The summer tyres are above the goods in, 5 mm left.' },
  },
  planned('press_hydraulics', 'PRESS-1', 'Check the Hydraulics', [146, 142], { hours_worked: 1 }),
  repaired('edge_glue', 'EDGE-1', 'The glue pot stays cold', 'Greta Lindholm', [139, '14:10'], 138, { hours_worked: 2.5, work_done: 'Replaced the heating rod.' }),
  planned('saw_blade_1', 'SAW-1', 'Change the Saw Blade', [113, 113], { hours_worked: 0.75 }),
  repaired('saw_chipped', 'SAW-1', 'Cuts are frayed at the lower edge', 'Priya Nair', [96, '11:50'], 96, { hours_worked: 0.75, work_done: 'Two teeth were chipped, probably by a staple. New blade, and set the fence again.' }),
  planned('dust_bags', 'DUST-1', 'Change the Filter Bags', [89, 89], { hours_worked: 1.25 }),
  planned('lift_chain', 'LIFT-1', 'Chain and Battery of the Forklift', [85, 85], { assigned_to: 'Marcus Reyes', hours_worked: 0.5 }, { 'Check the tyres': ['does_not_apply', 'New ones last week.'] }),
  repaired('press_hose', 'PRESS-1', 'Oil under the press', 'Owen Castellano', [71, '10:05'], 69, { hours_worked: 2, outside_cost: 96.4, work_done: 'A hose of the hydraulics leaked. Fitted a new one, filled up the oil and let the press run for an hour.' }),
  planned('edge_trimming', 'EDGE-1', 'Check the Trimming Units', [65, 65], { hours_worked: 1 }, { 'Check the copying wheels': ['not_ok', 'The front one has a flat spot and leaves marks.'] }),
  // The step that was not OK became a repair.
  {
    id: 'edge_wheel',
    row: {
      equipment: 'EDGE-1', subject: 'Check the copying wheels', kind: 'repair', status: 'done', found_by: jobId('edge_trimming'), reported_by: 'Dana Whitfield', reported_at: at(65, '15:30'),
      planned_for: day(65), done_on: day(60), assigned_to: 'Dana Whitfield', hours_worked: 0.5, work_done: 'New front copying wheel.',
    },
    steps: [['Check the copying wheels', 'put_right', 'Replaced. No marks any more.']],
  },
  repaired('lift_battery', 'LIFT-1', 'The forklift does not start', 'Marcus Reyes', [58, '8:15'], 58, { hours_worked: 0.25, work_done: 'The charger had not been plugged in. A note hangs above it now.' }),
  {
    id: 'lift_twice',
    row: {
      equipment: 'LIFT-1', subject: 'Forklift dead', kind: 'repair', status: 'cancelled', reported_by: 'Greta Lindholm', reported_at: at(58, '8:40'), planned_for: day(58), cancelled_on: day(58),
      cancellation_reason: 'Marcus has reported it already.', assigned_to: 'Dana Whitfield',
    },
  },
  planned('van_monthly_1', 'VAN-1', 'Tyres, Oil and Lights of the Van', [53, 53], { assigned_to: 'Marcus Reyes', hours_worked: 0.5 }, { 'Oil level': ['put_right', 'Filled up half a litre.'] }),
  planned('saw_blade_2', 'SAW-1', 'Change the Saw Blade', [52, 52], { hours_worked: 0.5 }),
  repaired('drill_chuck', 'DRILL-2', 'The chuck is stuck, the bit does not come out', 'Owen Castellano', [33, '9:00'], 33, { hours_worked: 0.5, work_done: 'Got it loose with oil, cleaned it and greased it.' }),
  {
    id: 'saw_cleaning_skipped',
    row: {
      equipment: 'SAW-1', plan: 'Weekly Cleaning of the Saw', kind: 'maintenance', subject: 'Weekly Cleaning of the Saw', status: 'cancelled', due_on: day(29), planned_for: day(29), cancelled_on: day(29),
      cancelled_when_due: true, cancellation_reason: 'The workshop was closed that week.', assigned_to: 'Dana Whitfield',
    },
    steps: planSteps('Weekly Cleaning of the Saw').map(([what]) => [what, null]),
  },
  planned('glue_pot_1', 'EDGE-1', 'Clean the Glue Pot', [25, 25], { hours_worked: 0.75 }),
  {
    id: 'edge_rollers',
    row: { equipment: 'EDGE-1', subject: 'Fit the new pressure rollers', kind: 'maintenance', status: 'done', planned_for: day(24), done_on: day(24), assigned_to: 'Dana Whitfield', hours_worked: 4, work_done: 'All six replaced and set to 19 mm.' },
    steps: [['Take off the old rollers', 'ok'], ['Clean the axles', 'ok'], ['Fit the new ones', 'ok'], ['Run a test strip', 'ok']],
  },
  planned('saw_cleaning_1', 'SAW-1', 'Weekly Cleaning of the Saw', [22, 22], { hours_worked: 0.5 }),
  planned('van_monthly_2', 'VAN-1', 'Tyres, Oil and Lights of the Van', [22, 22], { assigned_to: 'Marcus Reyes', hours_worked: 0.25 }),
  planned('saw_cleaning_2', 'SAW-1', 'Weekly Cleaning of the Saw', [15, 15], { hours_worked: 0.5 }, { 'Check the blade guard': ['put_right', 'A screw was loose.'] }),
  planned('condensate_1', 'COMP-1', 'Drain the Condensate', [14, 14], { hours_worked: 0.25 }),
  repaired('saw_fuse', 'SAW-1', 'No power on the saw, the main fuse is out', 'Priya Nair', [12, '10:50'], 12, { hours_worked: 1, work_done: 'The cable of the extraction was worn through and blew the fuse. New cable.' }),
  planned('glue_pot_2', 'EDGE-1', 'Clean the Glue Pot', [11, 11], { hours_worked: 0.5 }),
  planned('saw_cleaning_3', 'SAW-1', 'Weekly Cleaning of the Saw', [8, 8], { hours_worked: 0.5 }),
  planned('condensate_2', 'COMP-1', 'Drain the Condensate', [7, 7], { hours_worked: 0.25 }),

  // What is to be done now. That of a plan is as the maintenance check makes it.
  {
    id: 'lift_inspection_now',
    row: { equipment: 'LIFT-1', plan: 'Yearly Inspection of the Forklift', subject: '-', status: 'open', waiting_for: 'outside_firm', supplier: 'S-1101' },
  },
  { id: 'meter_calibration_now', row: { equipment: 'METER-1', plan: 'Calibration of the Moisture Meter', subject: '-', status: 'open', supplier: 'S-1102' } },
  { id: 'compressor_service_now', row: { equipment: 'COMP-1', plan: 'Compressor Service', subject: '-', status: 'in_progress', started_at: at(1, '13:00'), waiting_for: 'parts' } },
  { id: 'saw_blade_now', row: { equipment: 'SAW-1', plan: 'Change the Saw Blade', subject: '-', status: 'open' } },
  { id: 'lift_chain_now', row: { equipment: 'LIFT-1', plan: 'Chain and Battery of the Forklift', subject: '-', status: 'open' } },
  {
    id: 'drill_guard',
    row: { equipment: 'DRILL-1', subject: 'Fit the new chip guard', kind: 'maintenance', status: 'in_progress', started_at: at(2, '10:15'), planned_for: day(2), assigned_to: 'Dana Whitfield' },
    steps: [['Take off the old guard', 'ok'], ['Drill the holes for the new one', 'put_right', 'They did not match. Drilled two new ones.'], ['Fit the switch', null], ['Check that the drill stops when the guard is open', null]],
  },
  {
    id: 'press_pressure',
    row: {
      equipment: 'PRESS-1', subject: 'The press does not reach its pressure', kind: 'repair', status: 'in_progress', reported_by: 'Owen Castellano', reported_at: at(1, '7:40'), started_at: at(1, '8:20'),
      planned_for: day(1), assigned_to: 'Dana Whitfield', waiting_for: 'parts', details: 'The seal set of the pump is ordered. It comes the day after tomorrow.',
    },
  },
  { id: 'saw_cleaning_now', row: { equipment: 'SAW-1', plan: 'Weekly Cleaning of the Saw', subject: '-', status: 'open', overdue: true, overdue_since: at(0, '0:15') } },
  { id: 'van_light', row: { equipment: 'VAN-1', subject: 'The left indicator blinks too fast', kind: 'repair', status: 'open', reported_by: 'Marcus Reyes', reported_at: at(0, '7:10'), planned_for: day(0), assigned_to: 'Marcus Reyes' } },
  // Nobody has it yet: whoever presses Start gets it.
  { id: 'floor_marks', row: { equipment: 'SAW-1', subject: 'Paint new safety lines around the saw', kind: 'maintenance', status: 'open', due_on: day(-20), planned_for: day(-10) }, steps: [['Clean the floor', null], ['Tape and paint', null]] },
];
/** A step that was not OK names the repair it became (rule 165). */
const REPAIR_OF: Record<string, string> = { 'edge_trimming Check the copying wheels': 'edge_wheel' };

export const maintenanceJobs: Seed[] = [
  firms,
  defineSeed(MaintenanceJob, { env, externalId: 'id', records: JOBS.map(({ id, row }) => ({ id: jobId(id), ...row })) }),
  defineSeed(MaintenanceJobStep, {
    env,
    externalId: ['maintenance_job', 'position'],
    records: JOBS.flatMap(({ id, row, steps = [] }) => steps.map(([what, result, note], position) => {
      const repair = REPAIR_OF[`${id} ${what}`];
      return { maintenance_job: jobId(id), position, what, result, note, copied: Boolean(row.plan || row.found_by), ...(repair ? { repair: jobId(repair) } : {}) };
    })),
  }),
];
