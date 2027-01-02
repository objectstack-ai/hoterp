import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';
import { shelfOfLine } from '../shelf-words.js';

export const erp_stock_count_line: ObjectTranslationData = {
  label: '盘点明细',
  pluralLabel: '盘点明细',
  description: '盘点单上的一种物料及其一个批次。',
  fields: {
    name: { label: '名称' },
    stocktake: { label: '盘点单' },
    line_number: { label: '行号' },
    scanned_barcode: { label: '条码', help: '扫描或输入条码，保存时自动填入物料。按基本单位盘点。' },
    item: { label: '物料' },
    batch: { label: '批次' },
    ...shelfOfLine('在哪个货架上盘到的。未上架的货物请留空。'),
    counted_quantity: { label: '盘点数量', help: '按物料的基本单位填写。没有盘点的留空；填 0 表示一件也没有。' },
    counted_on: { label: '盘点时间', help: '首次保存数量的时间。要重新盘点，先清空数量并保存，再重新填写。' },
    counted_in: { label: '盘点仓库' },
    system_quantity: { label: '系统数量', help: '盘点当时系统里的数量，由“计算差异”或“过账”算出。' },
    difference: { label: '差异' },
    batch_key: { label: '物料和批次' },
  },
  _validations: { erp_counted_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：盘点数量') },
  _views: { default: { label: '全部明细' } },
};
