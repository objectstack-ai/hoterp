import type { ObjectTranslationData } from '@objectstack/spec/system';
import {
  CancelPurchaseOrder,
  ClosePurchaseOrder,
  ConfirmPurchaseOrder,
  CopyPurchaseOrder,
  Receive,
  ReopenPurchaseOrder,
} from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { ORDER } from '../words.js';

export const erp_purchase_order: ObjectTranslationData = {
  label: '采购订单',
  pluralLabel: '采购订单',
  description: '向供应商订购的货物和服务，以及已经收货的数量。',
  fields: {
    ...ORDER,
    supplier: { label: '供应商', help: '更换草稿的供应商时，明细行的价格不变。' },
    currency: { label: '币种', help: '留空则使用供应商的币种。订单有明细后不能再修改。' },
    warehouse: { label: '仓库', help: '明细在这个仓库收货，除非某一行另选了仓库。已有的明细保留原来的仓库。' },
    delivered: { label: '收货情况', help: '还要补货的数量不计入。', options: { nothing: '未收货', partly: '部分收货', all: '全部收货' } },
  },
  _actions: {
    erp_confirm_purchase_order: {
      label: '确认',
      confirmText: '确认 {{ record.order_number }}？之后要修改，需要重新打开。',
      successMessage: '{{ record.order_number }} 已确认。',
      refusals: refusalsOf(ConfirmPurchaseOrder),
    },
    erp_receive: {
      label: '收货',
      description: '用未收的数量生成收货单草稿，每个仓库一张。',
      successMessage: '已生成收货单草稿 {{ result.drafts }}，包含未收的数量。',
      outcomeMessages: {
        several: '已生成收货单草稿 {{ result.drafts }}，包含未收的数量，每个仓库一张。',
        held: '已生成收货单草稿 {{ result.drafts }}，包含未收的数量。未包含：{{ result.left_out }}，已在这些草稿中：{{ result.held_by }}。',
      },
      refusals: refusalsOf(Receive),
    },
    erp_reopen_purchase_order: {
      label: '重新打开',
      confirmText: '重新打开 {{ record.order_number }} 进行修改？重新确认之前不能为它收货。',
      successMessage: '{{ record.order_number }} 现在可以修改，改完后请确认。',
      refusals: refusalsOf(ReopenPurchaseOrder),
    },
    erp_close_purchase_order: {
      label: '关闭',
      confirmText: '关闭 {{ record.order_number }}？未收的数量将不再到货。',
      successMessage: '{{ record.order_number }} 已关闭。',
      refusals: refusalsOf(ClosePurchaseOrder),
    },
    erp_cancel_purchase_order: {
      label: '取消订单',
      confirmText: '取消 {{ record.order_number }}？取消后不能恢复。已经收过货的订单只能关闭。',
      successMessage: '{{ record.order_number }} 已取消。',
      refusals: refusalsOf(CancelPurchaseOrder),
    },
    erp_copy_purchase_order: {
      label: '复制',
      description: '新建一张明细和价格相同的草稿，日期为今天。',
      successMessage: '已新建草稿 {{ result.order_number }}，明细相同。',
      refusals: refusalsOf(CopyPurchaseOrder),
    },
    erp_print_purchase_order: { label: '打印订单', description: '给供应商的订单。' },
  },
  _views: { default: { label: '全部采购订单' }, confirmed: { label: '已确认' }, drafts: { label: '草稿' } },
  _sections: { order: { label: '订单' }, lines: { label: '明细' }, more: { label: '更多' } },
};
