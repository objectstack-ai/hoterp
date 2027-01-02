import type { ObjectTranslationData } from '@objectstack/spec/system';
import { shelfOfLine } from '../shelf-words.js';
import { atMostFiveDecimals } from '../words.js';

export const erp_conversion_line: ObjectTranslationData = {
  label: '转换明细',
  pluralLabel: '转换明细',
  description: '转换单上转出或转入的一种物料及其一个批次。',
  fields: {
    name: { label: '名称' },
    conversion: { label: '转换单' },
    line_number: { label: '行号' },
    side: { label: '方向', options: { out: '转出', in: '转入' } },
    scanned_barcode: { label: '条码', help: '扫描或输入条码，保存时自动填入物料和单位。' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    batch: { label: '批次', help: '转入时填写已有的批次；新批次请留空。' },
    ...shelfOfLine('从哪个货架取货，转入时放到哪个货架。转出的行可以用“分配批次和货架”自动填写。'),
    quantity: { label: '数量' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
    base_units_per_unit: { label: '折合基本单位', help: '过账时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量' },
    new_batch: { label: '新批次', help: '转入的货物所属新批次的批号。留空时使用转换单的单号。' },
    expires_on: { label: '到期日', help: '只有新批次比转出的货物更早到期时才填写，例如桶已经打开。' },
    share: { label: '份额', help: '这一行与其他转入行相比承担多少成本：3 和 1 表示四分之三和四分之一。' },
    to_tick: { label: '完成' },
    share_percentage: { label: '份额百分比' },
  },
  _validations: { erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量'), erp_share_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：份额') },
};
