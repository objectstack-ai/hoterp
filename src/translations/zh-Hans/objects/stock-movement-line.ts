import type { ObjectTranslationData } from '@objectstack/spec/system';
import { holdOfLine } from '../quality-words.js';
import { atMostFiveDecimals } from '../words.js';

export const erp_stock_movement_line: ObjectTranslationData = {
  label: '出入库明细',
  pluralLabel: '出入库明细',
  description: '出入库单上的一种物料及其一个批次。',
  fields: {
    name: { label: '名称' },
    stock_movement: { label: '出入库单' },
    line_number: { label: '行号' },
    scanned_barcode: { label: '条码', help: '扫描或输入条码，保存时自动填入物料和单位。' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    batch: { label: '批次' },
    hold: holdOfLine,
    quantity: { label: '数量' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
    base_units_per_unit: { label: '折合基本单位', help: '过账时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量' },
    machine_date: { label: '用于设备的日期' },
    unit_cost: { label: '单位成本', help: '本行一个单位的成本，按公司本币填写。只用于入库。' },
  },
  _validations: { erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量'), erp_unit_cost_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：单位成本') },
  _views: { default: { label: '全部明细' } },
};
