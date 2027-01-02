import type { ObjectTranslationData } from '@objectstack/spec/system';
import { REASONS } from '../words.js';

const { purchase, returned_by_customer, made, brought_back, opening_stock, found, other } = REASONS;

export const erp_goods_without_cost: ObjectTranslationData = {
  label: '没有成本的货物',
  pluralLabel: '没有成本的货物',
  description: '已经入库、但还没有成本的货物。',
  fields: {
    item_cost: { label: '物料成本' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    ledger_date: { label: '日期', help: '货物入库的日期。' },
    quantity: { label: '数量', help: '其中仍在库或已用掉的数量。已退给供应商的不需要成本。' },
    unit: { label: '单位' },
    reason: { label: '原因', options: { purchase, returned_by_customer, made, brought_back, opening_stock, found, other, count: '盘点', transfer: '调拨', converted: '转换', moved_within: '仓库内移动' } },
    stock_ledger: { label: '台账记录' },
    source_object: { label: '来源类型' },
    source_record: { label: '来源记录' },
    source_line_number: { label: '行号' },
    source_document_number: { label: '单据号' },
  },
  _views: { default: { label: '没有成本的货物', emptyState: { title: '没有缺少成本的货物', message: '已经入库、但还没有成本的货物会列在这里。' } } },
};
