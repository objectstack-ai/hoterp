import { OVER_BLANKET } from '../blanket-words.js';
import { OrderOutsideWork } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

/** What *Order Outside Work* says. */
export const orderOutsideWork = {
  label: '订购外协',
  description: '按供应商生成采购订单草稿，数量为剩余而又没有订购的部分。',
  resultDialog: {
    title: '采购订单草稿',
    description: '请在“采购订单”中核对，然后确认。',
    acknowledge: '关闭',
    fields: { over_blanket: OVER_BLANKET.label, ordered: '未重复订购：这些采购订单已包含', partly: '仅订购其余部分：草稿中已有一部分', nothing_left: '未订购：没有剩余数量', not_released: '未订购：工单没有下达', in_the_house: '未订购：在厂内完成' },
    columns: { over_blanket: OVER_BLANKET.columns, made: { order: '单号', supplier: '供应商', lines: '行数' }, ordered: { operation: '工序', purchase_orders: '采购订单' }, partly: { operation: '工序', drafts: '草稿' } },
  },
  refusals: refusalsOf(OrderOutsideWork),
};
