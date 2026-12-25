import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PARTY } from '../words.js';

export const erp_customer: ObjectTranslationData = {
  label: '客户',
  pluralLabel: '客户',
  description: '购买货物的公司或个人。',
  ...PARTY,
  _views: { default: { label: '启用的客户' }, all: { label: '全部客户' } },
  _relatedLists: { erp_customer_address: { label: '其他地址' } },
};
