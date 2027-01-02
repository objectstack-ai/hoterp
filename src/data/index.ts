import type { Seed } from '@objectstack/spec/data';
import { batches } from './batches.js';
import { billsOfMaterials } from './making/bills.js';
import { batchesOfTheWorkshop, makingOfTheCompany } from './making/company.js';
import { materialIssues } from './making/issues.js';
import { productionReports } from './making/reports.js';
import { workOrders } from './making/work-orders.js';
import { draftConversions } from './conversions.js';
import { draftCounts } from './counts.js';
import { maintenanceOfTheCompany } from './maintenance/company.js';
import { maintenanceJobs } from './maintenance/jobs.js';
import { maintenanceParts } from './maintenance/parts.js';
import { maintenancePlans } from './maintenance/plans.js';
import { standstills } from './maintenance/standstills.js';
import { masterData } from './master-data.js';
import { closedMonth, withExport } from './money/closed-month.js';
import { costEntries } from './money/cost-entries.js';
import { billForRepairs, withApprovals } from './money/approvals.js';
import { withCredit } from './money/credit.js';
import { moneyMasterData } from './money/master-data.js';
import { payments } from './money/payments.js';
import { purchaseBills } from './money/purchase-bills.js';
import { salesBills } from './money/sales-bills.js';
import { draftMovements } from './movements.js';
import { blanketOrders } from './orders/blanket-orders.js';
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
import { plan } from './plan.js';
import { planningOfTheCompany } from './planning/company.js';
import { postedStock } from './posted-stock.js';
import { blockedBatches } from './quality/blocked-batches.js';
import { qualityOfTheCompany } from './quality/company.js';
import { heldGoods } from './quality/holds.js';
import { inspectionsOfTheCompany } from './quality/inspections.js';
import { inspectedPieces } from './quality/workshop.js';
import { reorderLevels } from './reorder-levels.js';
import { withShelves } from './shelves/shelves.js';
import { settings } from './settings.js';

/**
 * The demo company, in the order it is loaded. It is one list, because the exports of a module reach objectstack.config.ts by the
 * alphabet. The posted documents come before the drafts: they have the first numbers, and the drafts get the next ones. They were bought and
 * sold at the prices before them. The orders that wait come after them, in the order of the work: orders, goods, returns.
 * What is made is in the same order. Its work centers, bills and batches come before the posted documents, which name them, and what the workshop has made before the
 * orders, issues and reports that wait.
 * Bills and payments follow, which stand on the orders and goods before them. Then machines and their maintenance, for the same reason,
 * then what is done outside, what is inspected and held of all this, and what is planned of it. The costs of all this, the month that is closed and its export come next, and last the shelves and what lies on them.
 * Each boot inserts a row that is missing and leaves one that exists as it is.
 */
export const demoCompany: Seed[] = withShelves(withExport(withApprovals([
  ...withCredit(masterData),
  ...moneyMasterData,
  ...batches,
  ...reorderLevels,
  ...prices,
  ...billsOfMaterials,
  ...batchesOfTheWorkshop,
  ...postedStock,
  ...draftMovements,
  ...draftConversions,
  ...draftCounts,
  ...blanketOrders,
  ...orders,
  ...goods,
  ...returns,
  ...runningLow,
  ...reserving,
  ...trade,
  ...makingOfTheCompany,
  ...workOrders,
  ...inspectedPieces,
  ...materialIssues,
  ...productionReports,
  ...salesBills,
  ...payments,
  ...purchaseBills,
  ...billForRepairs,
  ...costEntries,
  ...maintenancePlans,
  ...maintenanceJobs,
  ...standstills,
  ...maintenanceParts,
  ...maintenanceOfTheCompany,
  ...orderedWork,
  ...sentWork,
  ...receivedWork,
  ...outsideWorkOfTheCompany,
  ...inspectionsOfTheCompany,
  ...heldGoods,
  ...blockedBatches,
  ...qualityOfTheCompany,
  ...planningOfTheCompany,
  ...closedMonth,
])));

/** What every installation has, a customer's too. */
export { plan, settings };
