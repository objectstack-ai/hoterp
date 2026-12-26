import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Batch } from '../../objects/batch.object.js';
import { MaterialIssueLine } from '../../objects/material-issue-line.object.js';
import { MaterialIssue } from '../../objects/material-issue.object.js';
import { ProductionReportCost } from '../../objects/production-report-cost.object.js';
import { ProductionReport } from '../../objects/production-report.object.js';
import { WorkOrderMaterial } from '../../objects/work-order-material.object.js';
import { WorkOrderOperation } from '../../objects/work-order-operation.object.js';
import { WorkOrder } from '../../objects/work-order.object.js';
import saved from '../posted-stock.json' with { type: 'json' };
import { counted } from '../posted-stock.js';

// What the workshop of Maple Lane Furniture has made in the last two months, with its materials, its scrap and its minutes: test/mixed/maple-lane-making.ts, in
// the same run of the real actions as the stock it took and brought (../posted-stock.ts). What is still to be made is in ./work-orders.ts.
//
// The work orders have the first numbers of the company, so they stand before those in index.ts, and before the drafts of issues and reports.
const env: Seed['env'] = ['dev'];

/** The batches that the workshop made. They stand before whatever was sold from them. */
export const batchesOfTheWorkshop: Seed[] = [defineSeed(Batch, { env, externalId: 'batch_number', records: counted(saved.madeBatches) })];

/** An order before what was handed out and made for it, and a document before the one that reverses it. */
export const makingOfTheCompany: Seed[] = [
  defineSeed(WorkOrder, { env, externalId: 'id', records: counted(saved.workOrders) }),
  defineSeed(WorkOrderOperation, { env, externalId: 'id', records: counted(saved.workOrderOperations) }),
  defineSeed(WorkOrderMaterial, { env, externalId: 'id', records: counted(saved.workOrderMaterials) }),
  defineSeed(MaterialIssue, { env, externalId: 'id', records: counted(saved.materialIssues) }),
  defineSeed(MaterialIssueLine, { env, externalId: 'id', records: counted(saved.materialIssueLines) }),
  defineSeed(ProductionReport, { env, externalId: 'id', records: counted(saved.productionReports) }),
  defineSeed(ProductionReportCost, { env, externalId: 'id', records: counted(saved.reportCosts) }),
];
