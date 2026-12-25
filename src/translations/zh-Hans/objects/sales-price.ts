import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';

export const erp_sales_price: ObjectTranslationData = {
  label: '销售价格',
  pluralLabel: '销售价格',
  description: '物料从某一天起的销售价格，适用于所有客户或某一个客户。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。基本单位的价格也可以换算出其他单位的价格。' },
    currency: { label: '币种', help: '三位字母代码，例如 CNY。' },
    customer: { label: '客户', help: '留空表示适用于所有客户。' },
    valid_from: { label: '生效日期', help: '适用于订单日期不早于这一天的订单，直到更新的价格生效。' },
    price: { label: '价格', help: '一个单位的不含税价格。' },
    customer_key: { label: '客户标识' },
  },
  _validations: { erp_price_decimals: atMostFiveDecimals('价格') },
  _views: { default: { label: '全部价格' }, everybody: { label: '适用于所有客户' } },
};
