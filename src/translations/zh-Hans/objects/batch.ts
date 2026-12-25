import type { ObjectTranslationData } from '@objectstack/spec/system';
import { WhatIsInIt, WhereDidItGo } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

const orders = { level: '级别', order: '工单', item: '物料', batch: '批次', used: '用量', made: '产量' };
const moved = (party: string) => ({ date: '日期', party, item: '物料', batch: '批次', quantity: '数量', document: '单据' });
/** The table of each reason for which goods are received. */
const received = {
  'received.purchase': '采购入库',
  'received.made': '无工单的完工入库：没有记录用了什么',
  'received.opening_stock': '期初库存',
  'received.found': '账外发现',
  'received.brought_back': '领用退回',
  'received.returned_by_customer': '客户退货',
  'received.other': '其他原因入库',
};

export const erp_batch: ObjectTranslationData = {
  label: '批次',
  pluralLabel: '批次',
  description: '同一次生产或同一次到货的同一种物料。',
  fields: {
    batch_number: { label: '批次号' },
    item: { label: '物料' },
    supplier_batch_number: { label: '供应商批次号' },
    made_on: { label: '生产日期' },
    expires_on: { label: '到期日', help: '该批次可以使用的最后一天。过了这一天，只能报废或退回供应商。' },
  },
  _actions: {
    erp_where_did_it_go: {
      label: '批次去向',
      description: '列出哪些工单用了这个批次、做出了什么，再逐级往下，以及卖给了谁。',
      resultDialog: {
        title: '批次去向',
        description: '第 1 级用了这个批次，第 2 级用了第 1 级做出的产品，依此类推。数量按物料的基本单位。退回的和已冲销的不计。',
        acknowledge: '关闭',
        fields: { sold: '已售', samples: '作为样品送出', orders: '工单' },
        columns: { sold: moved('客户'), samples: moved('客户'), orders },
      },
      refusals: refusalsOf(WhereDidItGo),
    },
    erp_what_is_in_it: {
      label: '批次来源',
      description: '列出哪些工单生产了这个批次、用了什么，再逐级往上，以及来自哪个供应商。',
      resultDialog: {
        title: '批次来源',
        description: '第 1 级生产了这个批次，第 2 级生产了第 1 级用的物料，依此类推。数量按物料的基本单位。生产退料和已冲销的不计。',
        acknowledge: '关闭',
        fields: { orders: '工单', ...received },
        columns: { orders, ...Object.fromEntries(Object.keys(received).map((path) => [path, moved('供应商')])) },
      },
      refusals: refusalsOf(WhatIsInIt),
    },
  },
  _views: { default: { label: '全部批次' } },
  _sections: { batch: { label: '批次' } },
};
