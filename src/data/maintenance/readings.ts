import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { MeterReading } from '../../objects/meter-reading.object.js';

// What the meters of three machines of Maple Lane Furniture showed, the oldest first: a reading takes its run from the one before it. The van and the saw are read about
// once a month. Nobody has looked at the compressor for six weeks, so it is counted under Meters Not Read for 30 Days.
const READINGS: Record<string, [ago: number, value: number][]> = {
  'VAN-1': [[151, 29_480], [120, 31_055], [88, 32_610], [53, 34_480], [22, 36_050], [3, 37_020]],
  'SAW-1': [[113, 7_920.5], [52, 8_214], [22, 8_357.5], [8, 8_420]],
  'COMP-1': [[130, 5_190], [71, 5_481], [41, 5_630]],
};

export const maintenanceReadings: Seed[] = [
  defineSeed(MeterReading, {
    env: ['dev'],
    externalId: 'id',
    records: Object.entries(READINGS).flatMap(([equipment, readings]) =>
      readings.map(([ago, value], place) => ({ id: `maple_lane_reading_${equipment.slice(0, -2).toLowerCase()}_${place + 1}`, equipment, read_on: cel`daysAgo(${ago})`, value })),
    ),
  }),
];
