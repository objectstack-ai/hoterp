import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';

export const erp_item_unit: ObjectTranslationData = {
  label: '物料单位',
  pluralLabel: '物料单位',
  description: '物料在入库、出库和盘点时使用的其他单位，以及每个单位等于多少基本单位。',
  fields: {
    item: { label: '物料', inlineTitle: '其他单位', relatedListTitle: '其他单位' },
    unit: { label: '单位' },
    base_units_per_unit: {
      label: '折合基本单位',
      help: '一个这种单位等于多少基本单位：每箱 200 件就填 200。修改后只影响之后过账的单据。',
    },
    barcode: { label: '条码' },
  },
  _validations: { erp_base_units_per_unit_decimals: atMostFiveDecimals('折合的基本单位数量') },
};
