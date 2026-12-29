import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BlockBatch, UnblockBatch, WhatIsInIt, WhereDidItGo } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

const orders = { level: '级别', order: '工单', item: '物料', batch: '批次', used: '用量', made: '产量', waiting: '待检', held: '已扣留' };
const inspected = { date: '日期', document: '检验单', item: '物料', batch: '批次', quantity: '数量', accepted: '合格', rejected: '不合格' };
const to_inspect = { document: '检验单', item: '物料', batch: '批次', quantity: '数量' };
const blocked = { item: '物料', batch: '批次', since: '冻结日期', why: '原因' };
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

const conversions = { level: '级别', conversion: '转换单', date: '日期', item: '物料', batch: '批次', went_out: '转出', came_in: '转入' };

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
    blocked_since: { label: '冻结时间', help: '这个批次在任何仓库都不能使用。' },
    blocked_because: { label: '冻结原因' },
    blocked_by: { label: '冻结人' },
  },
  _actions: {
    erp_where_did_it_go: {
      label: '批次去向',
      description: '列出哪些工单和转换单用了这个批次、做出了什么，再逐级往下，以及卖给了谁。',
      resultDialog: {
        title: '批次去向',
        description: '第 1 级用了这个批次，第 2 级用了第 1 级做出的产品，依此类推。转换单也算一级：每个转出的批次都在所有转入的物料里。数量按物料的基本单位。退回的和已冲销的不计。“产量”是已经入库的数量，待检和已扣留的产品另列。',
        acknowledge: '关闭',
        fields: { blocked: '这些批次已冻结', sold: '已售', samples: '作为样品送出', orders: '工单', conversions: '转换单' },
        columns: { blocked, sold: moved('客户'), samples: moved('客户'), orders, conversions },
      },
      refusals: refusalsOf(WhereDidItGo),
    },
    erp_what_is_in_it: {
      label: '批次来源',
      description: '列出哪些工单和转换单产生了这个批次、用了什么，再逐级往上，以及来自哪个供应商。',
      resultDialog: {
        title: '批次来源',
        description: '第 1 级生产了这个批次，第 2 级生产了第 1 级用的物料，依此类推。转换单也算一级：每个转出的批次都在所有转入的物料里。数量按物料的基本单位。生产退料和已冲销的不计。“产量”是已经入库的数量，待检和已扣留的产品另列。',
        acknowledge: '关闭',
        fields: { blocked: '这些批次已冻结', orders: '工单', conversions: '转换单', to_inspect: '尚未检验', inspected: '已检验', ...received },
        columns: { blocked, orders, conversions, to_inspect, inspected, ...Object.fromEntries(Object.keys(received).map((path) => [path, moved('供应商')])) },
      },
      refusals: refusalsOf(WhatIsInIt),
    },
    erp_block_batch: {
      label: '冻结批次',
      description: '任何仓库都不能再使用这个批次，以后入库的也一样。仍然可以报废，或退回供应商。',
      submitText: '冻结',
      successMessage: '批次 {{ record.batch_number }} 已冻结。现有库存：{{ result.on_hand }}。已经用掉或卖出的，请看“批次去向”。',
      outcomeMessages: { nothing_on_hand: '批次 {{ record.batch_number }} 已冻结，目前没有库存。已经用掉或卖出的，请看“批次去向”。' },
      params: { why: { label: '原因', helpText: '不能取用这个批次的人会看到它。' } },
      refusals: refusalsOf(BlockBatch),
    },
    erp_unblock_batch: {
      label: '解冻批次',
      confirmText: '确定解冻 {{ record.batch_number }}？其中待检和已扣留的数量保持不变。',
      successMessage: '批次 {{ record.batch_number }} 可以再次使用。',
      refusals: refusalsOf(UnblockBatch),
    },
  },
  _views: { default: { label: '全部批次' }, blocked: { label: '已冻结的批次' } },
  _sections: { batch: { label: '批次' }, block: { label: '冻结' } },
};
