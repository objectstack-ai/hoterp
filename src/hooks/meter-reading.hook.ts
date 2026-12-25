import { defineHook } from '@objectstack/spec/data';
import { machineShowsReading, READING_REFUSALS, readingEntered } from '../maintenance/meters.js';
import { refusals } from '../posting/refusals.js';

const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];

/** Rules 151 to 154. */
export const KeepMeterReading = defineHook({
  name: 'erp_meter_reading_entered',
  label: 'A reading knows how much the machine has run',
  object: 'erp_meter_reading',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('MACHINE_INACTIVE', 'MACHINE_WITHOUT_METER', 'DATE_IN_FUTURE', 'READING_OF_JOB', 'METER_READ_SINCE', 'DOCUMENT_BUSY'),
  runAs: 'system', // the run is read-only for a person
  body: { language: 'js', source: readingEntered, capabilities, timeoutMs: 30_000 },
});
export const ShowMeterReading = defineHook({
  name: 'erp_meter_reading_shown',
  label: 'A machine shows its newest reading',
  object: 'erp_meter_reading',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  refusals: refusals('READING_TOO_LOW', 'READING_TOO_HIGH', 'READING_TOO_FAST', 'DOCUMENT_BUSY'),
  onError: 'abort',
  runAs: 'system',
  body: { language: 'js', source: machineShowsReading, capabilities, timeoutMs: 30_000 },
});
