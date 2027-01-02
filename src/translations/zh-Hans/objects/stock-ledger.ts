import type { ObjectTranslationData } from '@objectstack/spec/system';
import { REASONS } from '../words.js';
import { SHELF } from '../shelf-words.js';

export const erp_stock_ledger: ObjectTranslationData = {
  label: '台账记录',
  pluralLabel: '库存台账',
  description: '库存的每一笔变动，按过账顺序排列。',
  fields: {
    ledger_date: { label: '日期' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    warehouse: { label: '仓库' },
    batch: { label: '批次' },
    shelf: SHELF,
    quantity: { label: '数量', help: '按基本单位：正数为入库，负数为出库。' },
    unit: { label: '单位', help: '物料的基本单位。' },
    reason: { label: '原因', options: { ...REASONS, count: '盘点', transfer: '调拨', converted: '转换', moved_within: '仓库内移动' } },
    source_object: { label: '来源类型' },
    source_record: { label: '来源记录' },
    source_line: { label: '来源明细' },
    source_line_number: { label: '行号' },
    source_document_number: { label: '单据号' },
    reverses: { label: '冲销的记录' },
    posted_by: { label: '过账人' },
    posted_at: { label: '过账时间' },
  },
  _views: { default: { label: '全部记录' } },
  _relatedLists: { erp_stock_ledger: { label: '冲销记录' } },
};
