import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { EquipmentStandstill } from '../../objects/equipment-standstill.object.js';
import { jobId } from './jobs.js';

// Half a year of standstills at Maple Lane Furniture, so that Standstills by Month has something to compare, and one that is going on: the press. The hook of a
// standstill works out the hours and writes on the machine that it stands still. One that began with a job of jobs.ts names it. Days are counted back from the day the
// development server first loads them.
const env: Seed['env'] = ['dev'];

/** `[days before, hour, minute]`, in UTC. */
type Moment = [ago: number, hour: number, minute?: number];
const moment = ([ago, hour, minute = 0]: Moment) => cel`daysAgo(${ago}) + duration(${`${hour}h${minute}m`})`;

const stood: [id: string, equipment: string, cause: 'breakdown' | 'maintenance' | 'other', from: Moment, to: Moment | null, note: string, job?: string][] = [
  ['saw-belt', 'SAW-1', 'breakdown', [168, 9, 20], [168, 13, 45], 'The drive belt broke. A new one was on the shelf.', 'saw_belt'],
  ['van-tyres', 'VAN-1', 'maintenance', [151, 7], [151, 9, 30], 'Winter tyres.', 'van_tyres'],
  ['edge-glue', 'EDGE-1', 'breakdown', [139, 14, 10], [138, 10, 40], 'The glue pot did not heat. The heating rod was replaced the next morning.', 'edge_glue'],
  ['compressor-oil', 'COMP-1', 'maintenance', [117, 6, 30], [117, 8], 'Oil and both filters.'],
  ['saw-blade', 'SAW-1', 'maintenance', [96, 12], [96, 12, 50], 'New blade, and the fence set again.', 'saw_chipped'],
  ['dust-bags', 'DUST-1', 'maintenance', [83, 15], [83, 16, 10], ''],
  ['press-hose', 'PRESS-1', 'breakdown', [71, 10, 5], [69, 11, 30], 'A hydraulic hose leaked. The new one took two days to come.', 'press_hose'],
  ['lift-battery', 'LIFT-1', 'breakdown', [58, 8, 15], [58, 11], 'The battery was empty: the charger had not been plugged in.', 'lift_battery'],
  ['power-cut', 'SAW-1', 'other', [44, 13, 30], [44, 15, 15], 'No power in the whole street.'],
  ['drill-chuck', 'DRILL-2', 'breakdown', [33, 9], [33, 9, 40], 'The chuck was stuck.', 'drill_chuck'],
  ['edge-rollers', 'EDGE-1', 'maintenance', [24, 7], [24, 11, 30], 'New pressure rollers.', 'edge_rollers'],
  ['saw-fuse', 'SAW-1', 'breakdown', [12, 10, 50], [12, 12], 'The main fuse blew twice. The cable of the extraction was worn.', 'saw_fuse'],
  ['press-pressure', 'PRESS-1', 'breakdown', [1, 7, 40], null, 'It does not reach its pressure. The pump is being looked at.', 'press_pressure'],
];

export const standstills: Seed[] = [
  defineSeed(EquipmentStandstill, {
    env,
    externalId: 'id',
    records: stood.map(([id, equipment, cause, from, to, note, job]) => ({
      id: `maple_lane_${id.replaceAll('-', '_')}`, equipment, cause, started_at: moment(from), ...(to ? { ended_at: moment(to) } : {}), ...(note ? { note } : {}), ...(job ? { maintenance_job: jobId(job) } : {}),
    })),
  }),
];
