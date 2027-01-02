import type { ObjectTranslationData } from '@objectstack/spec/system';
import { SCRAP_REASONS } from '../making-words.js';
import { document, lineValidations, movedLine, orderOfLine } from '../order-words.js';
import { holdOfLine } from '../quality-words.js';
import { atMostFiveDecimals } from '../words.js';
import { shelfOfLine } from '../shelf-words.js';

export const erp_purchase_receipt_line: ObjectTranslationData = {
  label: '收货明细',
  pluralLabel: '收货明细',
  description: '供应商送来或退回供应商的一个订单行，及其物料的一个批次。',
  fields: {
    name: { label: '名称' },
    purchase_receipt: document('收货单'),
    ...movedLine,
    ...shelfOfLine('放到哪个货架。新增的行会自动填上该物料的常用货架。'),
    ...orderOfLine('purchase_order'),
    scrapped_quantity: { label: '报废数量', help: '用于外协：供应商损失或做坏的件数。按基本单位填写。' },
    scrap_reason: { label: '报废原因', help: '有报废时才填写。', options: SCRAP_REASONS },
    batch_number: { label: '批次号', help: '用于外协：按批次管理的产品的最后一道工序。留空时使用工单号。' },
    report_anyway: { label: '仍然报工', help: '用于外协：库存中的用料不够时，有多少扣多少。不够的部分在下次收货时扣减。' },
    hold: holdOfLine,
    outside_work: { label: '外协' },
    production_report: { label: '报工单', help: '收货单过账时，这一行生成的报工单。' },
  },
  _validations: { ...lineValidations, erp_scrapped_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：报废数量') },
  _views: { default: { label: '全部明细' } },
  _sections: { line: { label: '明细' } },
};
