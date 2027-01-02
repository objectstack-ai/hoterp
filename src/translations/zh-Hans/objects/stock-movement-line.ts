import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BillBoughtLines, BillSoldLines, CreditBoughtLines, SettleBoughtLines, SettleSoldLines } from '../../../actions/index.js';
import { ENTER_BILLS, ENTER_CREDITS, MAKE_BILLS, NOT_HERE, notHere, SETTLE, SETTLE_BOUGHT } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { holdOfLine } from '../quality-words.js';
import { atMostFiveDecimals, DELETE_TICKED } from '../words.js';
import { shelfOfLine } from '../shelf-words.js';

const enterBill = { label: '录入供应商账单' };
const billCustomer = { label: '向客户开账单' };
const sold = { erp_bill_sold_lines: billCustomer, erp_settle_sold_lines: { label: SETTLE.label } };
const bought = { erp_bill_bought_lines: enterBill, erp_settle_bought_lines: { label: SETTLE.label } };
const notHereYet = { erp_credit_bought_lines: { label: ENTER_CREDITS.label } };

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
    ...shelfOfLine('从哪个货架取货；入库时是放到哪个货架。未上架的货物请留空。'),
    to_shelf: { label: '目标货架', help: '只用于调拨：放到哪个货架。' },
    hold: holdOfLine,
    quantity: { label: '数量' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
    base_units_per_unit: { label: '折合基本单位', help: '过账时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量' },
    machine_date: { label: '用于设备的日期' },
    unit_cost: { label: '单位成本', help: '本行一个单位的成本，按公司本币填写。只用于入库。' },
    billed_quantity: { label: '已开账单数量', help: '已在过账的账单上的部分，已扣除退账的数量。' },
    to_bill_quantity: { label: '待开账单数量', help: '没有订单而销售或采购，且还没有开账单的货物。' },
    ...notHere('供应商已开账单，而这张出入库单后来冲销了的数量。'),
    customer: { label: '客户' },
    supplier: { label: '供应商' },
  },
  _actions: {
    erp_bill_bought_lines: { ...ENTER_BILLS, ...enterBill, refusals: refusalsOf(BillBoughtLines) },
    erp_bill_sold_lines: { ...MAKE_BILLS, ...billCustomer, description: '为没有订单而销售的货物生成账单草稿。', refusals: refusalsOf(BillSoldLines) },
    erp_credit_bought_lines: { ...ENTER_CREDITS, refusals: refusalsOf(CreditBoughtLines) },
    erp_settle_bought_lines: { ...SETTLE_BOUGHT, refusals: refusalsOf(SettleBoughtLines) },
    erp_settle_sold_lines: { ...SETTLE, refusals: refusalsOf(SettleSoldLines) },
  },
  _validations: { erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量'), erp_unit_cost_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：单位成本') },
  _views: {
    default: { label: '全部明细', bulkActions: { ...sold, ...bought, ...notHereYet, ...DELETE_TICKED } },
    sold_to_bill: { label: '无订单的销售', bulkActions: sold },
    bought_to_bill: { label: '无订单的采购', bulkActions: bought },
    bought_not_here: { ...NOT_HERE, bulkActions: notHereYet },
  },
  _relatedLists: { erp_sales_bill_line: { label: '客户账单' }, erp_purchase_bill_line: { label: '供应商账单' } },
};
