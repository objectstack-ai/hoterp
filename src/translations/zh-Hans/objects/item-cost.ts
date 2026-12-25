import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_item_cost: ObjectTranslationData = {
  label: '物料成本',
  pluralLabel: '物料成本',
  description: '每种物料的成本，以及现有库存的价值。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    quantity: { label: '数量', help: '最近一次变动那天结束时的库存。' },
    unit: { label: '单位' },
    value: { label: '库存价值' },
    average: { label: '平均成本', help: '一个基本单位的成本，保留 5 位小数。' },
    last_value: { label: '最近已知成本的金额' },
    last_quantity: { label: '最近已知成本的数量' },
    last_known: { label: '最近已知成本', help: '最近一次有库存那天，一个基本单位的成本。没有自己成本的入库货物使用它。' },
    cost_missing: { label: '缺少成本', help: '其中有货物入库时没有成本。' },
    missing_since: { label: '缺少成本起始日期' },
    valued_through: { label: '成本计算至', help: '在此之前过账的内容都已计入。' },
    margins_from: { label: '毛利重算起点' },
  },
  _views: {
    default: { label: '全部物料', emptyState: { title: '还没有成本', message: '货物入库后，系统会自动算出物料的成本。' } },
    missing: { label: '缺少成本', emptyState: { title: '没有缺少成本的物料', message: '有货物入库时没有成本的物料会列在这里。' } },
  },
};
