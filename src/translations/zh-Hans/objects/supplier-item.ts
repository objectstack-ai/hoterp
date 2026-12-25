import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';

export const erp_supplier_item: ObjectTranslationData = {
  label: '供应商物料',
  pluralLabel: '供应商物料',
  description: '供应商对物料的称呼，以及目前的价格。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    supplier: { label: '供应商' },
    supplier_code: { label: '对方编码', help: '供应商对该物料的编码，会打印在采购订单上。' },
    unit: { label: '单位', help: '价格所对应的单位。' },
    currency: { label: '币种', help: '三位字母代码，例如 CNY。填写价格后，必须同时填写币种。' },
    price: { label: '目前价格', help: '一个单位的不含税价格。采购订单的新明细行会先填入它。' },
    received_without_inspection: { label: '收货免检', help: '这个供应商的货物即使物料设为收货时检验，也不用检验就可以使用。' },
  },
  _validations: { erp_price_decimals: atMostFiveDecimals('价格') },
  _views: { default: { label: '全部供应商物料' } },
};
