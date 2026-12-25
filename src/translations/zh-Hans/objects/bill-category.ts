import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_bill_category: ObjectTranslationData = {
  label: '费用类别',
  pluralLabel: '费用类别',
  description: '没有货物的行是什么费用，例如运费、租金或维修。',
  fields: { name: { label: '名称' }, account: { label: '会计软件中的科目' }, active: { label: '启用' } },
  _views: { default: { label: '全部费用类别' } },
};
