import { defineDataset } from '@objectstack/spec/ui';

/** What the overviews of Purchasing and Production count of the plan: docs/stages/05/design.md, *Screens*, *Home*. */
export const SuggestionDataset = defineDataset({
  name: 'erp_suggestion',
  label: 'Suggestions of the Plan',
  object: 'erp_suggestion',
  dimensions: [
    { name: 'kind', field: 'kind', type: 'string', label: 'Kind', description: 'Whether to order it or to make it.', synonyms: ['type'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Open, or accepted: then there is a draft for it.', synonyms: ['state'] },
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'What to order or to make.', synonyms: ['product', 'article'] },
    { name: 'supplier', field: 'supplier', type: 'lookup', label: 'Supplier', description: 'The preferred supplier of the item.', synonyms: ['vendor'] },
    { name: 'start_on', field: 'start_on', type: 'date', label: 'Order or Start On', description: 'The day by which to order it or to start with it.', synonyms: ['order by', 'start date'] },
    { name: 'needed_on', field: 'needed_on', type: 'date', label: 'Needed On', description: 'The day on which it is needed.', synonyms: ['due'] },
  ],
  measures: [
    { name: 'suggestions', aggregate: 'count', label: 'Suggestions', description: 'How many suggestions.', synonyms: ['proposals', 'planned orders'] },
  ],
});

/** The plan is one row, so its count says whether what the filter asks for is so. */
export const PlanDataset = defineDataset({
  name: 'erp_plan',
  label: 'The Plan',
  object: 'erp_plan',
  dimensions: [{ name: 'calculated_at', field: 'calculated_at', type: 'date', label: 'Calculated', description: 'When the plan that stands was calculated.', synonyms: ['date of the plan'] }],
  measures: [{ name: 'plans', aggregate: 'count', label: 'Plans', description: 'One, or none when nothing has been calculated yet.', synonyms: ['plan'] }],
});

export const PlanningRunDataset = defineDataset({
  name: 'erp_planning_run',
  label: 'Planning Runs',
  object: 'erp_planning_run',
  dimensions: [
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Waiting, running, done or failed.', synonyms: ['state'] },
    { name: 'asked_at', field: 'asked_at', type: 'date', label: 'Asked For', description: 'When somebody or the clock asked for it.', synonyms: ['day'] },
  ],
  measures: [{ name: 'runs', aggregate: 'count', label: 'Runs', description: 'How many calculations of the plan.', synonyms: ['calculations'] }],
});
