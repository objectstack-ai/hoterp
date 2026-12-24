import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ChangeSalesOrderDates, DeliverLines, ReleaseLines, ReservedBeyondStock } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals, ORDER_LINE } from '../words.js';

export const erp_sales_order_line: ObjectTranslationData = {
  label: '销售订单明细',
  pluralLabel: '销售订单明细',
  description: '销售订单上的一种物料，以及已发、已预留和未发的数量。',
  fields: {
    ...ORDER_LINE,
    sales_order: { label: '订单', inlineTitle: '明细', relatedListTitle: '明细' },
    customer: { label: '客户', help: '订单确认时从订单填入。' },
    wanted_on: { label: '客户要求日期', help: '客户希望到货的日期。' },
    promised_on: { label: '承诺日期', help: '答应客户的到货日期。有库存可用时，先分给承诺日期最早的明细。' },
    delivered_quantity: { label: '已发数量', help: '到目前为止发出的数量，不扣除退货。' },
    open_quantity: { label: '未发数量', help: '还要发货的数量。订单关闭或取消后为零。' },
    reserved_quantity: { label: '已预留数量', help: '未发数量中，已在本行仓库预留库存的部分。' },
  },
  _actions: {
    erp_change_sales_dates: {
      label: '修改日期',
      description: '修改已确认订单中所勾选明细的日期。',
      successMessage: '日期已修改。',
      submitText: '修改日期',
      params: { promised_on: { label: '承诺日期', helpText: '留空表示清除日期。' } },
      refusals: refusalsOf(ChangeSalesOrderDates),
    },
    erp_deliver_lines: {
      label: '发货',
      description: '用所勾选明细现在能发的数量生成发货单草稿，每个客户、地址和仓库各一张。',
      resultDialog: {
        title: '发货单草稿',
        acknowledge: '关闭',
        fields: { drafts: '新草稿' },
        columns: { drafts: { number: '发货单', party: '客户', warehouse: '仓库', lines: '行数' } },
      },
      texts: {
        not_confirmed: { message: '订单尚未确认。' },
        nothing_open: { message: '没有未发的数量。' },
        drafts: { message: '已在这些草稿中：{{ drafts }}。' },
        with_goods: { message: '服务随本订单的货物一起发，货物还没有发完。' },
        not_on_hand: { message: '没有库存。' },
        reserved: { message: '已为 {{ holders }} 预留。' },
        drafts_and_reserved: { message: '已在这些草稿中：{{ drafts }}。其余已为 {{ holders }} 预留。' },
      },
      refusals: refusalsOf(DeliverLines),
    },
    erp_release_lines: {
      label: '释放',
      description: '释放为所勾选明细预留的库存。',
      successMessage: '为这些明细预留的库存已释放。',
      refusals: refusalsOf(ReleaseLines),
    },
    erp_reserved_beyond_stock: {
      label: '超额预留',
      description: '列出预留数量超过可用库存的物料和仓库，以及占用库存的订单。',
      refusals: refusalsOf(ReservedBeyondStock),
    },
  },
  _validations: { erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量') },
  _views: {
    default: { label: '全部明细' },
    to_deliver: {
      label: '待发货',
      bulkActions: {
        erp_deliver_lines: { label: '发货' },
        erp_change_sales_dates: { label: '修改日期' },
        erp_release_lines: { label: '释放' },
      },
    },
    reserved: { label: '已预留', bulkActions: { erp_release_lines: { label: '释放' } } },
  },
  _sections: { line: { label: '明细' }, price: { label: '价格' }, quantities: { label: '按基本单位' } },
};
