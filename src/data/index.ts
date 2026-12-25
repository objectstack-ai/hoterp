import type { Seed } from '@objectstack/spec/data';
import { batches } from './batches.js';
import { billsOfMaterials } from './making/bills.js';
import { makingOfTheCompany } from './making/company.js';
import { materialIssues } from './making/issues.js';
import { productionReports } from './making/reports.js';
import { workOrders } from './making/work-orders.js';
import { draftCounts } from './counts.js';
import { maintenanceOfTheCompany } from './maintenance/company.js';
import { maintenanceJobs } from './maintenance/jobs.js';
import { maintenanceParts } from './maintenance/parts.js';
import { maintenancePlans } from './maintenance/plans.js';
import { standstills } from './maintenance/standstills.js';
import { masterData } from './master-data.js';
import { draftMovements } from './movements.js';
import { goods } from './orders/goods.js';
import { orders } from './orders/orders.js';
import { prices } from './orders/prices.js';
import { reserving } from './orders/reserving.js';
import { returns } from './orders/returns.js';
import { runningLow } from './orders/running-low.js';
import { trade } from './orders/trade.js';
import { outsideWorkOfTheCompany } from './outside/company.js';
import { sentWork } from './outside/issues.js';
import { orderedWork } from './outside/orders.js';
import { receivedWork } from './outside/receipts.js';
import { postedStock } from './posted-stock.js';
import { reorderLevels } from './reorder-levels.js';

/**
 * The demo company, in the order it is loaded. It is one list, because the exports of a module reach objectstack.config.ts by the
 * alphabet. The posted documents come before the drafts: they have the first numbers, and the drafts get the next ones. They were bought and
 * sold at the prices before them. The orders that wait come after them, in the order of the work: orders, goods, returns.
 * What is made follows, for the same reason: work centers and bills, orders, issues, reports.
 * Machines and their maintenance come next, for the same reason, and what is done outside last.
 * Each boot inserts a row that is missing and leaves one that exists as it is.
 */
export const demoCompany: Seed[] = [
  ...masterData,
  ...batches,
  ...reorderLevels,
  ...prices,
  ...postedStock,
  ...draftMovements,
  ...draftCounts,
  ...orders,
  ...goods,
  ...returns,
  ...runningLow,
  ...reserving,
  ...trade,
  ...billsOfMaterials,
  ...workOrders,
  ...materialIssues,
  ...productionReports,
  ...makingOfTheCompany,
  ...maintenancePlans,
  ...maintenanceJobs,
  ...standstills,
  ...maintenanceParts,
  ...maintenanceOfTheCompany,
  ...orderedWork,
  ...sentWork,
  ...receivedWork,
  ...outsideWorkOfTheCompany,
];
