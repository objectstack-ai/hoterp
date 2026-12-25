import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { CostEntryLine } from '../../objects/cost-entry-line.object.js';
import { CostEntry } from '../../objects/cost-entry.object.js';

// What Maple Lane Furniture had to say about its costs: rules 75 and 76 of docs/stages/03/design.md. The furniture in stock on the first day came without a cost, so somebody set one, and the truck that brought
// the boards was shared over them. Furniture made since then by a stock movement has none yet: it is under *Costs Missing*, and a draft for two of it waits to be posted, beside one for the truck with the screws.
//
// The value rows are not here: the costing job writes them once a currency is chosen for the company, as it does for a customer who comes from an earlier version. test/costs/demo.test.ts posts each entry once more
// and compares the shares.
const env: Seed['env'] = ['dev'];
const at = (days: number, time: string) => cel`daysAgo(${days}) + duration(${time})`;

const entries = defineSeed(CostEntry, {
  env,
  externalId: 'id',
  records: [
    {
      id: 'maple_lane_ce_furniture', status: 'posted', kind: 'set_cost', entry_date: cel`daysAgo(60)`, posted_at: at(59, '15h20m'), last_line_number: 15,
      note: 'What our own furniture cost us when we began here, from the price list of the workshop.',
    },
    {
      id: 'maple_lane_ce_boards', status: 'posted', kind: 'added_cost', amount: 84, spread: 'by_value', entry_date: cel`daysAgo(44)`, posted_at: at(43, '9h5m'), last_line_number: 3,
      note: 'The truck of Northwood, invoice 7731.',
    },
    { id: 'maple_lane_ce_screws', kind: 'added_cost', amount: 18.5, spread: 'by_quantity', entry_date: cel`daysAgo(21)`, note: 'Parcel service for the screws and the dowels.' },
    { id: 'maple_lane_ce_made', kind: 'set_cost', entry_date: cel`daysAgo(6)`, note: 'Finished last week. Material and hours as Dana reckons them.' },
  ],
});

/** The lines of a posted entry have their number and their item, which the line hook gives those of a draft. */
const posted = (cost_entry: string, lines: { item: string; movement_line?: string; receipt_line?: string; unit_cost?: number; share?: number }[]) =>
  lines.map((line, i) => ({ id: `${cost_entry}_${i + 1}`, cost_entry, line_number: i + 1, ...line }));
const made = (movement: string, first: number, costs: Record<string, number>) => Object.entries(costs).map(([item, unit_cost], i) => ({ item, movement_line: `${movement}_${first + i}`, unit_cost }));
const lines = defineSeed(CostEntryLine, {
  env,
  externalId: 'id',
  records: [
    ...posted('maple_lane_ce_furniture', [
      ...made('maple_lane_sm_000001', 18, { 'DSK-120': 285, 'DSK-160': 340, 'TBL-180': 610, 'CHR-OAK': 78, 'CHR-UPH': 96, 'CHR-FLD': 24, 'SHF-5': 142, 'CAB-2D': 205 }),
      ...made('maple_lane_sm_000002', 1, { 'DSK-120': 285, 'DSK-160': 340, 'CHR-OAK': 78, 'CHR-UPH': 96, 'CHR-FLD': 24, 'SHF-5': 142, 'CAB-2D': 205 }),
    ]),
    ...posted('maple_lane_ce_boards', [
      { item: 'BRD-OAK-18', receipt_line: 'maple_lane_pr_000002_1', share: 67.27 },
      { item: 'BRD-MDF-18', receipt_line: 'maple_lane_pr_000002_2', share: 14.57 },
      { item: 'EDG-OAK-22', receipt_line: 'maple_lane_pr_000002_3', share: 2.16 },
    ]),
    { id: 'maple_lane_ce_screws_1', cost_entry: 'maple_lane_ce_screws', receipt_line: 'maple_lane_pr_000009_1' },
    { id: 'maple_lane_ce_screws_2', cost_entry: 'maple_lane_ce_screws', receipt_line: 'maple_lane_pr_000009_2' },
    { id: 'maple_lane_ce_made_1', cost_entry: 'maple_lane_ce_made', movement_line: 'maple_lane_sm_000040_1', unit_cost: 352 },
    { id: 'maple_lane_ce_made_2', cost_entry: 'maple_lane_ce_made', movement_line: 'maple_lane_sm_000040_2', unit_cost: 628 },
  ],
});

/** Freight that is spread over a receipt, and costs that somebody set. */
export const costEntries: Seed[] = [entries, lines];
