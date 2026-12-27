import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

const env: Seed['env'] = ['dev'];

/** Purchase orders for outside work, as the real actions wrote them: ./company.ts. */
export const orderedWork: Seed[] = [
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: counted(saved.erp_purchase_order) }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: counted(saved.erp_purchase_order_line) }),
];
