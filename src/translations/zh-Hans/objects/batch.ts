import type { ObjectTranslationData } from '@objectstack/spec/system';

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
  _views: { default: { label: '全部批次' } },
  _sections: { batch: { label: '批次' } },
};
