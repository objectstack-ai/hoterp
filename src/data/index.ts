import type { Seed } from '@objectstack/spec/data';
import { batches } from './batches.js';
import { draftCounts } from './counts.js';
import { masterData } from './master-data.js';
import { draftMovements } from './movements.js';
import { postedStock } from './posted-stock.js';
import { reorderLevels } from './reorder-levels.js';

/**
 * The demo company, in the order it is loaded. It is one list, because the exports of a module reach objectstack.config.ts by the
 * alphabet. The posted documents come before the drafts: they have the first numbers, and the drafts get the next ones.
 * Each boot inserts a row that is missing and leaves one that exists as it is.
 */
export const demoCompany: Seed[] = [...masterData, ...batches, ...reorderLevels, ...postedStock, ...draftMovements, ...draftCounts];
