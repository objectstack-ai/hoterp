import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BASE_UNIT, HOW_TAKEN, lineValidation, OPERATION_OF_MATERIAL, WASTE } from '../making-words.js';

export const erp_bill_of_materials_line: ObjectTranslationData = {
  label: '物料清单用料',
  pluralLabel: '物料清单用料',
  description: '物料清单中的一种用料。',
  fields: {
    bill: { label: '物料清单', inlineTitle: '用料', relatedListTitle: '用料' },
    line_number: { label: '行号' },
    item: { label: '物料', relatedListTitle: '用于哪些产品' },
    item_code: { label: '物料编码' },
    quantity: { label: '数量', help: '按物料清单的产出数量计算。' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
    base_units_per_unit: { label: '折合基本单位', help: '物料清单首次启用时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量' },
    base_unit: BASE_UNIT,
    waste_percent: WASTE,
    how_taken: HOW_TAKEN,
    operation: OPERATION_OF_MATERIAL,
  },
  _validations: { erp_quantity_decimals: lineValidation },
  _views: { default: { label: '全部用料' } },
};
