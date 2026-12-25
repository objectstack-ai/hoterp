import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_tax_rate: ObjectTranslationData = {
  label: '税率',
  pluralLabel: '税率',
  description: '订单和账单的明细行计税使用的百分比。',
  fields: {
    name: { label: '名称' },
    percentage: { label: '百分比', help: '20 表示 20%，0 用于不缴税的客户。已过账的账单或已确认的订单使用后不能再修改，请新建一个税率。' },
    counts_as_cost: { label: '计入成本', help: '用于公司不能抵扣的税。采购时，它会成为成本的一部分。' },
    accounting_code: { label: '会计软件中的代码' },
    active: { label: '启用' },
  },
  _views: { default: { label: '全部税率' } },
};
