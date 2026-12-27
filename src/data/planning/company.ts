import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PlanItem } from '../../objects/plan-item.object.js';
import { PlanLateLine } from '../../objects/plan-late-line.object.js';
import { PlanMessage } from '../../objects/plan-message.object.js';
import { Plan } from '../../objects/plan.object.js';
import { PlanningRun } from '../../objects/planning-run.object.js';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { SalesOrderLine } from '../../objects/sales-order-line.object.js';
import { SalesOrder } from '../../objects/sales-order.object.js';
import { Settings } from '../../objects/settings.object.js';
import { Suggestion } from '../../objects/suggestion.object.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

// How Maple Lane Furniture plans: docs/stages/05/design.md, *Demo data*. The big desk, its top, legs, oak panels, handles and runners are planned by need (../master-data.ts and
// ../making/bills.ts say so on the items), and everything else by level, screws and glue too. The desk of 160 cm is planned by need as well and has no bill of materials yet.
//
// Two orders for big desks and two purchase orders for legs are what the real actions wrote, and the plan is what the real run wrote, when test/outside/demo-saved.test.ts played the story
// of test/mixed/maple-lane-outside.ts. ⛔ saved.json is never edited by hand.
const env: Seed['env'] = ['dev'];

/** The one row of the settings with the main warehouse, before ../settings.ts makes one without it: a row that is there stays as it is. */
export const planningSettings: Seed[] = [defineSeed(Settings, { env, externalId: 'key', records: [{ key: 'settings', main_warehouse: 'WORKSHOP' }] })];

/** The plan is saved too, and not only asked for: the development server runs no jobs unless it is told to. */
export const planningOfTheCompany: Seed[] = [
  ...planningSettings,
  defineSeed(SalesOrder, { env, externalId: 'id', records: counted(saved.erp_sales_order) }),
  defineSeed(SalesOrderLine, { env, externalId: 'id', records: counted(saved.erp_sales_order_line) }),
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: counted(saved.erp_purchase_order) }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: counted(saved.erp_purchase_order_line) }),
  defineSeed(PlanningRun, { env, externalId: 'id', records: counted(saved.erp_planning_run) }),
  // As with the settings, this row comes before the empty one of ../plan.ts.
  defineSeed(Plan, { env, externalId: 'key', records: counted(saved.erp_plan) }),
  defineSeed(Suggestion, { env, externalId: 'id', records: counted(saved.erp_suggestion) }),
  defineSeed(PlanMessage, { env, externalId: 'id', records: counted(saved.erp_plan_message) }),
  defineSeed(PlanLateLine, { env, externalId: 'id', records: counted(saved.erp_plan_late_line) }),
  defineSeed(PlanItem, { env, externalId: 'id', records: counted(saved.erp_plan_item) }),
];
