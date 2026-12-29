import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ConversionLine } from '../objects/conversion-line.object.js';
import { Conversion } from '../objects/conversion.object.js';

// Two drafts of Maple Lane Furniture, to try converting on. Both can be posted with the stock of the two months before them: a desk from the shop window
// becomes one of second quality, and glue is filled from the can into bottles, and half a kilogram stays behind.
const env: Seed['env'] = ['dev'];

const conversions = defineSeed(Conversion, {
  env,
  externalId: 'id',
  records: [
    { id: 'maple_lane_draft_second_quality', conversion_date: cel`today()`, warehouse: 'STORE', note: 'A scratch across the top, from the shop window. It is sold at a lower price.' },
    { id: 'maple_lane_draft_bottles', conversion_date: cel`today()`, warehouse: 'WORKSHOP', compare_in: 'KGM', note: 'For the shop. What stays in the can is lost.' },
  ],
});

const lines = defineSeed(ConversionLine, {
  env,
  externalId: ['conversion', 'item'],
  records: [
    { conversion: 'maple_lane_draft_second_quality', side: 'out', item: 'DSK-120', quantity: 1, unit: 'H87' },
    { conversion: 'maple_lane_draft_second_quality', side: 'in', item: 'DSK-120-2', quantity: 1, unit: 'H87' },
    { conversion: 'maple_lane_draft_bottles', side: 'out', item: 'GLU-CONT', batch: 'CA-77', quantity: 3, unit: 'KGM' },
    { conversion: 'maple_lane_draft_bottles', side: 'in', item: 'GLU-CONT-05', quantity: 5, unit: 'H87' },
  ],
});

/** Draft conversions of Maple Lane Furniture, to try converting on. */
export const draftConversions: Seed[] = [conversions, lines];
