import { ACCOUNTS, FREIGHT_ACCOUNT } from './company-data';

/**
 * The figures of docs/company-test/story.md that depend on what work and outside work cost, in the three sets that the story has. ⛔ They were worked out by hand. None is ever taken from what the program answers.
 *
 * ⚠ The pull request that builds part 5C puts `with 4C and 5C` here. For the days that update.test.ts tells on a published version without these parts, old-version.ts keeps the set `until 4C and 5C`.
 */
type Set = 'until 4C and 5C' | 'with 4C alone' | 'with 4C and 5C';
const SET: Set = 'with 4C alone';

/** Of an item what it is worth at the end of a day. Without stock it is not there. */
export type Worth = Partial<Record<'SCREW' | 'TUBE' | 'TOP' | 'FRAME' | 'DESK' | 'All', number>>;
export type Margin = [line: string, amount: number, cost: number | null, margin: number | null];
interface Figures {
  worth: Record<string, Worth>;
  margins: Margin[];
  /** What the report says of March: amount, cost and margin of the lines that have one, and how many it leaves out. */
  marginsOfMarch: [amount: number, cost: number, margin: number, leftOut: number];
  /** By what the value of the stock changed in March. */
  changes: Record<string, number>;
  outsideWork: { receivedNotBilled: number; billedNotReceived: number } | null;
  /** By the account: a debit above zero, a credit below. */
  journal: Record<string, number>;
  /** What each side of the journal comes to. */
  journalSum: number;
}

/** *What the goods are worth*. The days before 15 March are the same in all sets. */
const BEFORE_THE_FRAMES: Record<string, Worth> = {
  '2027-03-01': { SCREW: 50, TOP: 36, All: 86 },
  '2027-03-03': { SCREW: 40, TOP: 36, All: 76 },
  '2027-03-08': { SCREW: 40, TUBE: 6.6, TOP: 36, All: 82.6 },
  '2027-03-10': { SCREW: 40, TUBE: 6.82, TOP: 256, All: 302.82 },
};
const AFTER_THE_DESKS: Record<string, Worth> = {
  '2027-03-22': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, All: 67.1 },
  '2027-03-24': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, All: 67.1 },
  '2027-03-26': { SCREW: 47.25, TUBE: 12.4, TOP: 20.6, All: 80.25 },
};
const SAME_CHANGES = { opening_stock: 86, bought: 449.08, sent_back: -41.08, added_cost: 13, counts: -0.11 };
const { stock_account: STOCK, scrap_account: SCRAP, count_differences_account: COUNTS, cost_of_goods_account: COST_OF_GOODS, production_account: PRODUCTION, opening_stock_account: OPENING, received_not_billed_account: NOT_BILLED, delivered_not_billed_account: DELIVERED } = ACCOUNTS;
const SAME_JOURNAL = { [STOCK]: 80.25, [COUNTS]: 0.11, [OPENING]: -86, [NOT_BILLED]: -24, [DELIVERED]: 10.74, [FREIGHT_ACCOUNT]: -13 };

const SETS: Record<Set, Figures> = {
  'with 4C and 5C': {
    worth: {
      ...BEFORE_THE_FRAMES,
      '2027-03-15': { SCREW: 40, TUBE: 12.4, TOP: 309, FRAME: 300.6, All: 662 },
      '2027-03-17': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, DESK: 921.15, All: 988.25 },
      '2027-03-19': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, DESK: 526.37, All: 593.47 },
      ...AFTER_THE_DESKS,
    },
    margins: [
      ['SO-1, 6 DESK', 1800, 397.78, 1402.22], ['SO-1, 1 box SCREW', 15, 10, 5], ['SO-1, DELIVERY', 50, 0, 50], ['SO-1, 4 DESK', 1200, 265.19, 934.81], ['SO-2, 4 DESK', 1216, 265.17, 950.83],
      ['SO-2, credit of 1 DESK', -304, -66.29, -237.71],
    ],
    marginsOfMarch: [3977, 871.85, 3105.15, 0],
    changes: { ...SAME_CHANGES, sold: -882.59, scrap: -66.3, production: 522.25 },
    outsideWork: { receivedNotBilled: 0, billedNotReceived: 0 },
    journal: { ...SAME_JOURNAL, [SCRAP]: 66.3, [COST_OF_GOODS]: 487.85, [PRODUCTION]: -522.25 },
    journalSum: 645.25,
  },
  'with 4C alone': {
    worth: {
      ...BEFORE_THE_FRAMES,
      '2027-03-15': { SCREW: 40, TUBE: 12.4, TOP: 309, FRAME: 216.6, All: 578 },
      '2027-03-17': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, DESK: 837.15, All: 904.25 },
      '2027-03-19': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, DESK: 478.37, All: 545.47 },
      ...AFTER_THE_DESKS,
    },
    margins: [
      ['SO-1, 6 DESK', 1800, 358.78, 1441.22], ['SO-1, 1 box SCREW', 15, 10, 5], ['SO-1, DELIVERY', 50, 0, 50], ['SO-1, 4 DESK', 1200, 239.19, 960.81], ['SO-2, 4 DESK', 1216, 239.17, 976.83],
      ['SO-2, credit of 1 DESK', -304, -59.79, -244.21],
    ],
    marginsOfMarch: [3977, 787.35, 3189.65, 0],
    changes: { ...SAME_CHANGES, sold: -798.09, scrap: -59.8, production: 431.25 },
    outsideWork: null,
    journal: { ...SAME_JOURNAL, [SCRAP]: 59.8, [COST_OF_GOODS]: 403.35, [PRODUCTION]: -431.25 },
    journalSum: 554.25,
  },
  'until 4C and 5C': {
    worth: {
      ...BEFORE_THE_FRAMES,
      '2027-03-15': { SCREW: 40, TUBE: 12.4, TOP: 309, All: 361.4 },
      '2027-03-17': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, All: 67.1 },
      '2027-03-19': { SCREW: 34.1, TUBE: 12.4, TOP: 20.6, All: 67.1 },
      ...AFTER_THE_DESKS,
    },
    margins: [
      ['SO-1, 6 DESK', 1800, null, null], ['SO-1, 1 box SCREW', 15, 10, 5], ['SO-1, DELIVERY', 50, 0, 50], ['SO-1, 4 DESK', 1200, null, null], ['SO-2, 4 DESK', 1216, null, null],
      ['SO-2, credit of 1 DESK', -304, null, null],
    ],
    marginsOfMarch: [65, 10, 55, 4],
    changes: { ...SAME_CHANGES, sold: -20.74, production: -405.9 },
    outsideWork: null,
    journal: { ...SAME_JOURNAL, [COST_OF_GOODS]: -374, [PRODUCTION]: 405.9 },
    journalSum: 497,
  },
};
export const FIGURES: Figures = { ...SETS[SET] };
/** For the days that are told on a published version without these parts, and back for the days after its update. */
export const useFigures = (set: Set = SET) => void Object.assign(FIGURES, SETS[set]);

/** *What was earned* on SO-3, which is billed in April. The same in all sets. */
export const MARGIN_OF_APRIL: Margin = ['SO-3, 1 box SCREW', 15, 10.74, 4.26];
