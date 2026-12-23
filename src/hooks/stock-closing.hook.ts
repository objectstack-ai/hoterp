import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 12 for a closing date: it is not later than today. A body is not told what day it is where the company is, but the formula
 * `is_after_today` knows, and it has a value once the row is written. So this runs after the insert, and refusing takes the row back.
 * It becomes a validation again once `today()` is right there: https://github.com/objectstack-ai/objectstack/issues/44023.
 */
export const KeepClosingUntilToday = defineHook({
  name: 'erp_closing_until_today',
  label: 'Stock is closed through today at the latest',
  object: 'erp_stock_closing',
  events: ['afterInsert'],
  refusals: refusals('CLOSING_AFTER_TODAY'),
  body: {
    language: 'js',
    source: `if (ctx.result.is_after_today !== false) throw { code: 'CLOSING_AFTER_TODAY' };`,
    capabilities: [],
    timeoutMs: 5_000,
  },
});
