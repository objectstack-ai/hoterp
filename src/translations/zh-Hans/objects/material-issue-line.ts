import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BASE_UNIT, lineValidation } from '../making-words.js';
import { holdOfLine } from '../quality-words.js';
import { shelfOfLine, TAKEN_OR_PUT_BACK } from '../shelf-words.js';

export const erp_material_issue_line: ObjectTranslationData = {
  label: '领料或退料明细',
  pluralLabel: '领料与退料明细',
  description: '为工单领用或退回的一种物料，及其一个批次。',
  fields: {
    name: { label: '名称' },
    material_issue: { label: '领料单或退料单' },
    line_number: { label: '行号' },
    scanned_barcode: { label: '条码', help: '扫描或输入条码，保存时自动填入物料和单位。' },
    material: {
      label: '工单用料',
      help: '留空时，过账会在工单中找到使用这种物料的用料。没有计划过的物料会加到工单中。',
    },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    batch: { label: '批次' },
    ...shelfOfLine(TAKEN_OR_PUT_BACK),
    hold: holdOfLine,
    taken_off: { label: '从处理决定扣减' },
    quantity: { label: '数量' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
    base_units_per_unit: { label: '折合基本单位', help: '过账时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量' },
    base_unit: BASE_UNIT,
  },
  _validations: { erp_quantity_decimals: lineValidation },
  _views: { default: { label: '全部明细' } },
  _sections: { line: { label: '明细' } },
};
