import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { EquipmentGroup } from '../../objects/equipment-group.object.js';
import { Equipment } from '../../objects/equipment.object.js';
import { ItemGroup } from '../../objects/item-group.object.js';
import { Item } from '../../objects/item.object.js';
import { MaintenancePlanPart } from '../../objects/maintenance-plan-part.object.js';
import { MaintenancePlanStep } from '../../objects/maintenance-plan-step.object.js';
import { MaintenancePlan } from '../../objects/maintenance-plan.object.js';
import { maintenanceReadings } from './readings.js';

// The machines of Maple Lane Furniture and what is due on them. The days are counted from the day the development server first loads them, so that some of the
// work is due at once, some in the next weeks and some later. The people are the demo staff of objectstack.config.ts. Each plan has a name of its own here, so
// that its steps and parts can name it by that alone.
const env: Seed['env'] = ['dev'];
const ago = (days: number) => cel`daysAgo(${days})`;
const ahead = (days: number) => cel`daysFromNow(${days})`;
const [PIECE, LITRE, HOUR, KILOMETRE] = ['H87', 'LTR', 'HUR', 'KMT'];

/** What the plans use up. What else is kept for the machines, and how much of it, is in parts.ts. */
const spareParts: Seed[] = [
  defineSeed(ItemGroup, { env, externalId: 'name', records: [{ name: 'Spare Parts' }] }),
  defineSeed(Item, {
    env,
    externalId: 'code',
    records: [
      { code: 'BLD-300', name: 'Saw Blade 300 mm', item_group: 'Spare Parts', base_unit: PIECE, decimals: 0, description: '96 teeth, 30 mm bore, for the panel saw.' },
      { code: 'BLT-V13', name: 'V-Belt 13 × 1250 mm', item_group: 'Spare Parts', base_unit: PIECE, decimals: 0, description: 'For the compressor and the column drills.' },
      { code: 'FLT-AIR', name: 'Compressor Air Filter', item_group: 'Spare Parts', base_unit: PIECE, decimals: 0 },
      { code: 'FLT-DUST', name: 'Filter Bag for the Dust Extraction', item_group: 'Spare Parts', base_unit: PIECE, decimals: 0 },
      { code: 'LUB-CHAIN', name: 'Chain Spray 400 ml', item_group: 'Spare Parts', base_unit: PIECE, decimals: 0 },
      { code: 'LUB-GEAR', name: 'Compressor Oil', item_group: 'Spare Parts', base_unit: LITRE, decimals: 3 },
    ],
  }),
];

const groups = defineSeed(EquipmentGroup, {
  env,
  externalId: 'name',
  records: ['Woodworking Machines', 'Compressed Air and Extraction', 'Vehicles', 'Measuring Devices'].map((name) => ({ name })),
});

const machines = defineSeed(Equipment, {
  env,
  externalId: 'code',
  records: [
    { code: 'SAW-1', name: 'Panel Saw', equipment_group: 'Woodworking Machines', place: 'Workshop, Bay 1', responsible: 'Dana Whitfield', maker: 'Karlsund', model: 'PS 320', serial_number: 'KS-20418', meter_unit: HOUR, bought_on: ago(2210) },
    { code: 'EDGE-1', name: 'Edge Bander', equipment_group: 'Woodworking Machines', place: 'Workshop, Bay 2', responsible: 'Dana Whitfield', maker: 'Karlsund', model: 'EB 23', serial_number: 'KS-31177', bought_on: ago(410), warranty_until: ahead(320) },
    { code: 'PRESS-1', name: 'Veneer Press', equipment_group: 'Woodworking Machines', place: 'Workshop, Bay 3', responsible: 'Dana Whitfield', maker: 'Ostrander', model: 'VP-25', serial_number: '0925-114', bought_on: ago(3650) },
    { code: 'DRILL-1', name: 'Column Drill, Front', equipment_group: 'Woodworking Machines', place: 'Workshop, Bay 1', responsible: 'Dana Whitfield', maker: 'Ostrander', model: 'CD-16', serial_number: '1601-338' },
    { code: 'DRILL-2', name: 'Column Drill, Back', equipment_group: 'Woodworking Machines', place: 'Workshop, Bay 4', responsible: 'Dana Whitfield', maker: 'Ostrander', model: 'CD-16', serial_number: '1601-339' },
    { code: 'COMP-1', name: 'Compressor', equipment_group: 'Compressed Air and Extraction', place: 'Machine Room', responsible: 'Dana Whitfield', maker: 'Brevik Air', model: 'BA 7.5', serial_number: 'BA75-2209', meter_unit: HOUR, bought_on: ago(1290) },
    { code: 'DUST-1', name: 'Dust Extraction', equipment_group: 'Compressed Air and Extraction', place: 'Machine Room', responsible: 'Dana Whitfield', maker: 'Brevik Air', model: 'DX 4000', serial_number: 'DX4-0871', bought_on: ago(1290), note: 'Every machine in the workshop hangs on it. When it stops, the saw and the edge bander stop too.' },
    { code: 'LIFT-1', name: 'Forklift', equipment_group: 'Vehicles', place: 'Loading Dock', responsible: 'Marcus Reyes', maker: 'Tarrow', model: 'E16', serial_number: 'T16-55102', bought_on: ago(1830) },
    { code: 'VAN-1', name: 'Delivery Van', equipment_group: 'Vehicles', place: 'Yard', responsible: 'Marcus Reyes', maker: 'Tarrow', model: 'Cargo L2', serial_number: 'TCL2-90417', meter_unit: KILOMETRE, bought_on: ago(700), warranty_until: ahead(30) },
    { code: 'METER-1', name: 'Wood Moisture Meter', equipment_group: 'Measuring Devices', place: 'Goods In', responsible: 'Marcus Reyes', maker: 'Hygran', model: 'HM 8', serial_number: 'HM8-4406' },
    { code: 'CAL-1', name: 'Digital Caliper', equipment_group: 'Measuring Devices', place: 'Goods In', responsible: 'Marcus Reyes', maker: 'Hygran', model: 'DC 150', serial_number: 'DC150-1172' },
  ],
});

interface DemoPlan {
  machine: string;
  name: string;
  every?: [number, 'days' | 'weeks' | 'months' | 'years'];
  first?: ReturnType<typeof ahead>;
  /** For a plan by run: every so much, first due at, and its job is made so much earlier. */
  run?: [every: number, first: number, before: number];
  steps?: string[];
  parts?: [item: string, quantity: number, unit: string][];
  counted_from?: 'when_done' | 'fixed_dates';
  days_before?: number;
  technician?: string;
  certificate_required?: boolean;
  active?: boolean;
  instructions?: string;
}
const PLANS: DemoPlan[] = [
  { machine: 'SAW-1', name: 'Weekly Cleaning of the Saw', every: [1, 'weeks'], first: ago(1), steps: ['Blow out the dust', 'Wipe the table and the rails', 'Check the blade guard'] },
  {
    machine: 'SAW-1', name: 'Change the Saw Blade', every: [2, 'months'], first: ahead(9), days_before: 14, parts: [['BLD-300', 1, PIECE]],
    steps: ['Switch the saw off and lock it', 'Change the blade', 'Check the riving knife', 'Make a test cut'],
    instructions: 'Send the old blade away to be sharpened. It can be sharpened about ten times.',
  },
  { machine: 'SAW-1', name: 'Align the Fence', every: [6, 'months'], first: ahead(75), days_before: 7, steps: ['Measure a cut of 1 m', 'Set the fence', 'Measure again'] },
  { machine: 'SAW-1', name: 'Grease the Spindle of the Saw', run: [500, 8_500, 20], steps: ['Switch the saw off and lock it', 'Grease both bearings', 'Listen for noise while it runs'] },
  { machine: 'EDGE-1', name: 'Clean the Glue Pot', every: [2, 'weeks'], first: ahead(3), steps: ['Let the glue run out', 'Clean the pot and the roller', 'Fill in fresh glue'] },
  { machine: 'EDGE-1', name: 'Check the Trimming Units', every: [3, 'months'], first: ahead(26), days_before: 7, steps: ['Check the knives', 'Check the copying wheels', 'Clean the guides'] },
  { machine: 'PRESS-1', name: 'Check the Hydraulics', every: [6, 'months'], first: ahead(41), days_before: 14, steps: ['Look for leaks', 'Check the oil level', 'Check the pressure over 30 minutes'] },
  { machine: 'DRILL-1', name: 'Service of the Front Drill', every: [1, 'years'], first: ahead(120), days_before: 14, parts: [['BLT-V13', 1, PIECE]], steps: ['Check the belt', 'Grease the column', 'Check the emergency stop'] },
  { machine: 'DRILL-2', name: 'Service of the Back Drill', every: [1, 'years'], first: ahead(120), days_before: 14, parts: [['BLT-V13', 1, PIECE]], steps: ['Check the belt', 'Grease the column', 'Check the emergency stop'] },
  { machine: 'COMP-1', name: 'Drain the Condensate', every: [1, 'weeks'], first: ahead(0), steps: ['Drain the tank', 'Check the drain of the dryer'] },
  {
    machine: 'COMP-1', name: 'Compressor Service', every: [6, 'months'], first: ahead(12), days_before: 14, parts: [['FLT-AIR', 1, PIECE], ['LUB-GEAR', 2.5, LITRE], ['BLT-V13', 2, PIECE]],
    steps: ['Change the oil', 'Change the air filter', 'Check and change the belts', 'Check the safety valve'],
  },
  { machine: 'COMP-1', name: 'Check the Valves of the Compressor', run: [2_000, 6_000, 50], steps: ['Let the pressure out', 'Clean the valves', 'Check that they close tight'] },
  { machine: 'DUST-1', name: 'Change the Filter Bags', every: [4, 'months'], first: ahead(33), days_before: 21, parts: [['FLT-DUST', 4, PIECE]], steps: ['Switch the extraction off', 'Change all four bags', 'Check the airflow at the saw'] },
  {
    machine: 'LIFT-1', name: 'Yearly Inspection of the Forklift', every: [1, 'years'], first: ahead(24), counted_from: 'fixed_dates', days_before: 30, certificate_required: true,
    steps: ['Fork and carriage', 'Chain and mast', 'Brakes and steering', 'Horn, lights and seat belt', 'Load test'],
    instructions: 'An inspector from outside does it. Without a valid certificate the forklift stays where it is.',
  },
  { machine: 'LIFT-1', name: 'Chain and Battery of the Forklift', every: [90, 'days'], first: ahead(5), days_before: 7, parts: [['LUB-CHAIN', 1, PIECE]], steps: ['Oil the chain', 'Fill up the battery with distilled water', 'Check the tyres'] },
  { machine: 'VAN-1', name: 'Tyres, Oil and Lights of the Van', every: [1, 'months'], first: ahead(8), days_before: 3, steps: ['Tyre pressure', 'Oil level', 'Lights and indicators', 'First-aid kit'] },
  // Whichever comes first.
  { machine: 'VAN-1', name: 'Oil Change of the Van', every: [1, 'years'], first: ahead(160), run: [10_000, 40_000, 500], days_before: 14, steps: ['Change the oil', 'Change the oil filter', 'Look under the van for leaks'] },
  { machine: 'VAN-1', name: 'Official Test of the Van', every: [2, 'years'], first: ahead(48), counted_from: 'fixed_dates', days_before: 30, certificate_required: true },
  { machine: 'METER-1', name: 'Calibration of the Moisture Meter', every: [1, 'years'], first: ahead(19), counted_from: 'fixed_dates', days_before: 28, certificate_required: true, instructions: 'Send it to the maker. It is away for about a week.' },
  { machine: 'CAL-1', name: 'Calibration of the Caliper', every: [1, 'years'], first: ahead(210), counted_from: 'fixed_dates', days_before: 28, certificate_required: true, instructions: 'Send it to the maker. Until it is back, thickness is measured with nothing else.' },
  { machine: 'PRESS-1', name: 'Re-Cover the Press Plates', every: [5, 'years'], first: ahead(400), days_before: 60, active: false, instructions: 'Rests until it is decided whether the press is replaced.' },
];
// As `copied`, with their places, so that their hooks pass them by: a start has 30 seconds for the whole demo company, and each hook of a line takes 20 to 70 milliseconds.
const lines = <T>(of: (plan: DemoPlan) => T[]) => PLANS.flatMap((plan) => of(plan).map((line, position) => ({ maintenance_plan: plan.name, position, copied: true, ...line })));

export const maintenancePlans: Seed[] = [
  ...spareParts,
  groups,
  machines,
  ...maintenanceReadings, // before the plans that count by them
  defineSeed(MaintenancePlan, {
    env,
    externalId: 'name',
    records: PLANS.map(({ machine, every, first, run, steps = [], parts = [], ...plan }) => ({
      equipment: machine,
      last_step: steps.length,
      last_part: parts.length,
      ...(every && first ? { every: every[0], every_unit: every[1], first_due_on: first } : {}),
      ...(run ? { every_run: run[0], first_due_run: run[1], run_before: run[2] } : {}),
      ...plan,
    })),
  }),
  defineSeed(MaintenancePlanStep, { env, externalId: ['maintenance_plan', 'position'], records: lines(({ steps = [] }) => steps.map((what) => ({ what }))) }),
  defineSeed(MaintenancePlanPart, {
    env,
    externalId: ['maintenance_plan', 'position'],
    records: lines(({ parts = [] }) => parts.map(([item, quantity, unit]) => ({ item, quantity, unit }))),
  }),
];
