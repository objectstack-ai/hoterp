import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_customer_address: ObjectTranslationData = {
  label: '客户地址',
  pluralLabel: '客户地址',
  description: '客户要求送货的另一个地点。',
  fields: {
    customer: { label: '客户', relatedListTitle: '其他地址' },
    name: { label: '名称', help: '例如“市中心店”或“四号工地”。' },
    address: { label: '地址' },
    contact_person: { label: '联系人' },
    phone: { label: '电话' },
    active: { label: '启用' },
  },
  _views: { default: { label: '全部地址' } },
};
