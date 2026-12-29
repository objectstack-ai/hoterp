import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_sales_margin: ObjectTranslationData = {
  label: '毛利',
  pluralLabel: '毛利',
  description: '客户账单每一行赚了多少。',
  fields: {
    margin_date: { label: '日期' },
    sales_bill_line: { label: '账单明细' },
    customer: { label: '客户' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    item_group: { label: '物料组' },
    quantity: { label: '数量' },
    unit: { label: '单位' },
    amount: { label: '金额', help: '不含税。' },
    cost: { label: '成本' },
    margin: { label: '毛利', help: '缺少成本时为空。' },
    cost_missing: { label: '缺少成本' },
    posted_at: { label: '过账时间' },
  },
  _actions: { erp_show_line_of_bill: { label: '查看账单明细', description: '打开这条毛利对应的账单明细。' } },
  _views: { default: { label: '全部毛利', emptyState: { title: '还没有毛利', message: '每张客户账单过账后，系统会自动算出毛利。' } } },
};
