import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ChangePurchaseOrderDates, ReceiveLines } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals, ORDER_LINE } from '../words.js';

export const erp_purchase_order_line: ObjectTranslationData = {
  label: '采购订单明细',
  pluralLabel: '采购订单明细',
  description: '采购订单上的一种物料，以及已收和未收的数量。',
  fields: {
    ...ORDER_LINE,
    purchase_order: { label: '订单', inlineTitle: '明细', relatedListTitle: '明细' },
    supplier: { label: '供应商', help: '订单确认时从订单填入。' },
    expected_on: { label: '预计到货日期', help: '供应商答应的到货日期。' },
    sales_order_line: { label: '对应的销售订单明细', help: '这批货是为哪张销售订单采购的，到货后为它预留。', relatedListTitle: '为它采购' },
    delivered_quantity: { label: '已收数量', help: '到目前为止收到的数量，不扣除退货。' },
    open_quantity: { label: '未收数量', help: '还要收货的数量。订单关闭或取消后为零。' },
  },
  _actions: {
    erp_change_purchase_dates: {
      label: '修改日期',
      description: '修改已确认订单中所勾选明细的日期。',
      successMessage: '日期已修改。',
      submitText: '修改日期',
      params: { expected_on: { label: '预计到货日期', helpText: '留空表示清除日期。' } },
      refusals: refusalsOf(ChangePurchaseOrderDates),
    },
    erp_receive_lines: {
      label: '收货',
      description: '用所勾选明细未收的数量生成收货单草稿，每个供应商和仓库各一张。',
      resultDialog: {
        title: '收货单草稿',
        acknowledge: '关闭',
        fields: { drafts: '新草稿' },
        columns: { drafts: { number: '收货单', party: '供应商', warehouse: '仓库', lines: '行数' } },
      },
      texts: {
        not_confirmed: { message: '订单尚未确认。' },
        nothing_open: { message: '没有未收的数量。' },
        drafts: { message: '已在这些草稿中：{{ drafts }}。' },
        with_goods: { message: '服务随本订单的货物一起收，货物还没有收完。' },
      },
      refusals: refusalsOf(ReceiveLines),
    },
  },
  _validations: { erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量') },
  _views: {
    default: { label: '全部明细' },
    to_receive: { label: '待收货', bulkActions: { erp_receive_lines: { label: '收货' }, erp_change_purchase_dates: { label: '修改日期' } } },
  },
  _sections: { line: { label: '明细' }, price: { label: '价格' }, quantities: { label: '按基本单位' } },
};
