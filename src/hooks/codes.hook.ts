import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * A code is saved without the spaces around it and in capitals, whoever writes it: a form, an import or the API. So `a-1` and `A-1 `
 * are one code, and the unique index refuses the second even when two people save at the same moment. A code of spaces only is empty,
 * and the platform asks for one. What is not a text at all is left to the platform, which refuses it.
 */
const label = 'A code is saved in capitals and without spaces around it';
const events = ['beforeInsert', 'beforeUpdate'] as ('beforeInsert' | 'beforeUpdate')[];
const condition = P`record.code != null && record.code != upper(trim(record.code))`;
const body = { language: 'js' as const, source: "if (typeof ctx.input.code === 'string') ctx.input.code = ctx.input.code.trim().toUpperCase();", timeoutMs: 5_000 };

export const KeepItemCode = defineHook({ name: 'erp_item_code', label, object: 'erp_item', events, condition, body });
export const KeepWarehouseCode = defineHook({ name: 'erp_warehouse_code', label, object: 'erp_warehouse', events, condition, body });
export const KeepCustomerCode = defineHook({ name: 'erp_customer_code', label, object: 'erp_customer', events, condition, body });
export const KeepSupplierCode = defineHook({ name: 'erp_supplier_code', label, object: 'erp_supplier', events, condition, body });

/** The number of a batch is its code. And a service has no batches (rule 50). */
export const KeepBatchNumber = defineHook({
  name: 'erp_batch_number',
  label: 'A batch number is saved in capitals and without spaces around it, and a service has none',
  object: 'erp_batch',
  events,
  condition: P`previous == null || (record.batch_number != null && record.batch_number != upper(trim(record.batch_number)))`,
  refusals: refusals('SERVICE_NOT_IN_STOCK'),
  body: {
    ...body,
    source: `
      if (typeof ctx.input.batch_number === 'string') ctx.input.batch_number = ctx.input.batch_number.trim().toUpperCase();
      if (ctx.previous || !ctx.input.item) return; // the item of a batch stays
      const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.input.item }, fields: ['id', 'code', 'kind'] });
      if (item?.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'batches', params: { item: item.code } };
    `,
    capabilities: ['api.read'],
  },
});
