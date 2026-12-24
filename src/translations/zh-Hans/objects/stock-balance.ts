import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_stock_balance: ObjectTranslationData = {
  label: '现有库存',
  pluralLabel: '现有库存',
  description: '按物料、仓库和批次列出的现有库存。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    warehouse: { label: '仓库' },
    batch: { label: '批次' },
    on_hand: { label: '现有库存' },
    unit: { label: '单位' },
    expires_on: { label: '到期日' },
    last_counted_at: { label: '最近盘点时间' },
    last_stocktake: { label: '最近盘点单' },
    count_again_since: { label: '需重新盘点起始时间', help: '那时起过账了一笔出入库，它可能已经算在最近一次盘点里。' },
    batch_key: { label: '批次标识' },
  },
  _views: { default: { label: '现有库存' } },
};
