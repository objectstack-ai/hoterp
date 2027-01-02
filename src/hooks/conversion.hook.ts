import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { conversionLineSaved, conversionSaved } from '../logic/conversions/as-saved.js';
import { MOVED_LINE_WRITTEN_BY_HAND } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for a conversion and its lines: src/logic/conversions/as-saved.ts. A new line writes the number of the last one and the sum of the shares, which no person can, and then nothing is to be kept. */
export const KeepConversionWithDraft = defineHook({
  name: 'erp_conversion_of_draft',
  label: 'A conversion changes only while it is a draft',
  object: 'erp_conversion',
  events: ['beforeUpdate', 'beforeDelete'],
  condition: P`record.last_line_number == previous.last_line_number && record.shares_together == previous.shares_together`,
  refusals: refusals('JUST_POSTED'),
  runAs: 'system', // the status is read-only for a person
  handler: conversionSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});

export const KeepConversionLineWithDraft = defineHook({
  name: 'erp_conversion_line_of_draft',
  label: 'A line changes only while its conversion is a draft',
  object: 'erp_conversion_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE'),
  runAs: 'system',
  handler: conversionLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});
