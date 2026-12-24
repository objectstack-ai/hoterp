import type { ObjectTranslationData } from '@objectstack/spec/system';
import {
  CancelSalesOrder,
  CloseSalesOrder,
  ConfirmSalesOrder,
  CopySalesOrder,
  Deliver,
  ReleaseStock,
  ReopenSalesOrder,
  ReserveStock,
} from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { ORDER } from '../words.js';

export const erp_sales_order: ObjectTranslationData = {
  label: '销售订单',
  pluralLabel: '销售订单',
  description: '客户订购的货物和服务，以及已经发货的数量。',
  fields: {
    ...ORDER,
    customer: { label: '客户', help: '更换草稿的客户时，明细行的价格不变。' },
    customer_order_number: { label: '客户订单号', help: '客户订单上的号码。' },
    customer_address: { label: '送货到', help: '客户的另一个地址。留空则使用客户本身的收货地址。' },
    delivery_address: { label: '收货地址', help: '留空时自动填入，可以修改。' },
    currency: { label: '币种', help: '留空则使用客户的币种。订单有明细后不能再修改。' },
    warehouse: { label: '仓库', help: '明细从这个仓库发货，除非某一行另选了仓库。已有的明细保留原来的仓库。' },
    delivered: { label: '发货情况', help: '还要补货的数量不计入。', options: { nothing: '未发货', partly: '部分发货', all: '全部发货' } },
    reserve_stock: {
      label: '预留库存',
      help: '选“确认时”，订单确认后立即预留可用的库存，其余的到货后再预留。选“手动”，按下“预留”之前不预留任何库存。',
      options: { when_confirmed: '确认时', by_hand: '手动' },
    },
  },
  _actions: {
    erp_confirm_sales_order: {
      label: '确认',
      confirmText: '确认 {{ record.order_number }}？之后要修改，需要重新打开。',
      successMessage: '{{ record.order_number }} 已确认。',
      refusals: refusalsOf(ConfirmSalesOrder),
    },
    erp_deliver: {
      label: '发货',
      description: '用现在能发的数量生成发货单草稿，每个仓库一张。',
      successMessage: '已生成发货单草稿 {{ result.drafts }}，包含现在能发的货物。',
      outcomeMessages: {
        several: '已生成发货单草稿 {{ result.drafts }}，包含现在能发的货物，每个仓库一张。',
        left_out: '已生成发货单草稿 {{ result.drafts }}，包含现在能发的货物。没有库存：{{ result.left_out }}。',
        held: '已生成发货单草稿 {{ result.drafts }}，包含现在能发的货物。未包含：{{ result.left_out }}，这些货已被 {{ result.held_by }} 占用。',
      },
      refusals: refusalsOf(Deliver),
    },
    erp_reserve_stock: {
      label: '预留',
      description: '为本订单未发的明细预留可用库存，以后到货时也会继续预留。',
      successMessage: '已为 {{ record.order_number }} 预留可用的库存。',
      refusals: refusalsOf(ReserveStock),
    },
    erp_release_stock: {
      label: '释放',
      confirmText: '释放为 {{ record.order_number }} 预留的全部库存？之后它不会再自动预留。',
      successMessage: '{{ record.order_number }} 不再预留任何库存。',
      refusals: refusalsOf(ReleaseStock),
    },
    erp_reopen_sales_order: {
      label: '重新打开',
      confirmText: '重新打开 {{ record.order_number }} 进行修改？重新确认之前不能为它发货。',
      successMessage: '{{ record.order_number }} 现在可以修改，改完后请确认。',
      refusals: refusalsOf(ReopenSalesOrder),
    },
    erp_close_sales_order: {
      label: '关闭',
      confirmText: '关闭 {{ record.order_number }}？未发的数量将不再发货。',
      successMessage: '{{ record.order_number }} 已关闭。',
      refusals: refusalsOf(CloseSalesOrder),
    },
    erp_cancel_sales_order: {
      label: '取消订单',
      confirmText: '取消 {{ record.order_number }}？取消后不能恢复。已经发过货的订单只能关闭。',
      successMessage: '{{ record.order_number }} 已取消。',
      refusals: refusalsOf(CancelSalesOrder),
    },
    erp_copy_sales_order: {
      label: '复制',
      description: '新建一张明细和价格相同的草稿，日期为今天。',
      successMessage: '已新建草稿 {{ result.order_number }}，明细相同。',
      refusals: refusalsOf(CopySalesOrder),
    },
    erp_print_sales_order: { label: '打印订单确认书', description: '给客户的订单确认书；订单从未确认过时，打印的是报价单。' },
  },
  _views: { default: { label: '全部销售订单' }, confirmed: { label: '已确认' }, drafts: { label: '草稿' } },
  _sections: { order: { label: '订单' }, lines: { label: '明细' }, delivery: { label: '发货' } },
};
