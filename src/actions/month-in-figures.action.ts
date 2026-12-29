import { defineAction } from '@objectstack/spec/ui';
import { showClosedMonth, showRunningMonth } from '../logic/accounts/show-month.js';
import { MONTH_FIELDS, MONTH_TEXTS } from '../money/closing.js';
import { refusals } from '../posting/refusals.js';

/**
 * The month in figures, rule 89 of docs/stages/03/design.md: for the time since the last closing, and as a closing has kept it. Both are worked out or read when the button is pressed, and shown as tables
 * (`resultDialog`), because no page can work out a list in 19.0.0. Card 14 of stage 3 owns this file.
 */
const shown = {
  objectName: 'erp_accounts_closing',
  icon: 'calculator',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money', 'erp_see_costs'],
  texts: MONTH_TEXTS,
  capabilities: ['api.read' as const],
  timeoutMs: 30_000,
};
const WHAT = 'the value of the stock at the start and at the end and what changed it, goods received or delivered without a bill, what was billed and credited, tax by rate, money received and paid, write-offs, and what is open at the end. Amounts are in the currency of the company unless a currency stands beside them. Changes nothing.';

export const ShowRunningMonth = defineAction({
  ...shown,
  name: 'erp_running_month',
  label: 'Running Month',
  locations: ['list'],
  description: 'Shows the figures of the time since the accounts were closed last.',
  ai: { exposed: true, requiresConfirmation: false, description: `Works out the figures from the day after the last closing of the accounts through today: ${WHAT}` },
  resultDialog: {
    title: 'Running Month',
    description: 'Everything dated since the accounts were closed last, through today. An amount without a currency beside it is in the currency of the company. The lines behind delivered, not billed, are under Costs, Reports, Delivered, Not Billed on a Day.',
    acknowledge: 'Close',
    fields: MONTH_FIELDS,
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'EXCHANGE_RATE_MISSING', 'COMPANY_CURRENCY_MISSING'),
  handler: showRunningMonth,
});

export const ShowClosedMonth = defineAction({
  ...shown,
  name: 'erp_month_of_closing',
  label: 'Month in Figures',
  locations: ['record', 'record_row'],
  // On a reopening too, where it answers that there are no figures: a hidden button would not keep an agent from it.
  description: 'Shows the figures as they were when the accounts were closed.',
  ai: { exposed: true, requiresConfirmation: false, description: `Reads the figures that were kept when the accounts were closed: ${WHAT}` },
  resultDialog: {
    title: 'Month in Figures',
    description:
      'As they were when the accounts were closed. Delivered, not billed, can come out differently when it is worked out again for this day, because it takes the price that the order was confirmed with last. The button Delivered, Not Billed of the closing shows its lines. An amount without a currency beside it is in the currency of the company.',
    acknowledge: 'Close',
    fields: MONTH_FIELDS,
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'REOPENING_WITHOUT_FIGURES'),
  handler: showClosedMonth,
});
