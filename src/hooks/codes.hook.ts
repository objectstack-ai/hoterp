import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { batchNumberInCapitals, billNumberInCapitals, codeInCapitals } from '../logic/items/codes.js';

/**
 * A code is saved without the spaces around it and in capitals, whoever writes it: a form, an import or the API. So `a-1` and `A-1 `
 * are one code, and the unique index refuses the second even when two people save at the same moment. A code of spaces only is empty,
 * and the platform asks for one. What is not a text at all is left to the platform, which refuses it.
 */
const label = 'A code is saved in capitals and without spaces around it';
const events = ['beforeInsert', 'beforeUpdate'] as ('beforeInsert' | 'beforeUpdate')[];
const condition = P`record.code != null && record.code != upper(trim(record.code))`;

export const KeepItemCode = defineHook({ name: 'erp_item_code', label, object: 'erp_item', events, condition, handler: codeInCapitals, capabilities: [], timeoutMs: 5_000 });
export const KeepWarehouseCode = defineHook({ name: 'erp_warehouse_code', label, object: 'erp_warehouse', events, condition, handler: codeInCapitals, capabilities: [], timeoutMs: 5_000 });
export const KeepCustomerCode = defineHook({ name: 'erp_customer_code', label, object: 'erp_customer', events, condition, handler: codeInCapitals, capabilities: [], timeoutMs: 5_000 });
export const KeepSupplierCode = defineHook({ name: 'erp_supplier_code', label, object: 'erp_supplier', events, condition, handler: codeInCapitals, capabilities: [], timeoutMs: 5_000 });
export const KeepWorkCenterCode = defineHook({ name: 'erp_work_center_code', label, object: 'erp_work_center', events, condition, handler: codeInCapitals, capabilities: [], timeoutMs: 5_000 });
export const KeepEquipmentCode = defineHook({ name: 'erp_equipment_code', label, object: 'erp_equipment', events, condition, handler: codeInCapitals, capabilities: [], timeoutMs: 5_000 });

/** The number on a supplier's paper is compared as a code is (rule 69 of docs/stages/03/design.md). */
export const KeepSupplierBillNumber = defineHook({
  name: 'erp_supplier_bill_number',
  label: "The number of a supplier's bill is saved in capitals and without spaces around it",
  object: 'erp_purchase_bill',
  events,
  condition: P`record.supplier_bill_number != null && record.supplier_bill_number != upper(trim(record.supplier_bill_number))`,
  handler: billNumberInCapitals,
  capabilities: [],
  timeoutMs: 5_000,
});

/** The number of a batch is its code. */
export const KeepBatchNumber = defineHook({
  name: 'erp_batch_number',
  label: 'A batch number is saved in capitals and without spaces around it',
  object: 'erp_batch',
  events,
  condition: P`record.batch_number != null && record.batch_number != upper(trim(record.batch_number))`,
  handler: batchNumberInCapitals,
  capabilities: [],
  timeoutMs: 5_000,
});
