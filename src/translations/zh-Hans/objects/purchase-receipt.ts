import type { ObjectTranslationData } from '@objectstack/spec/system';
import { reversedReceipt } from '../../../posting/reversed.js';
import { BillReceipts, CorrectReceipt, FillInReturnToSupplier, PostReceipt, ReturnReceipt, ReverseReceipt } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS } from '../correct-words.js';
import { GOODS_DATE, goodsFields } from '../order-words.js';
import { ENTER_BILLS } from '../money-words.js';
import { toInspect } from '../quality-words.js';
import { RECEIVED_OUTCOMES } from '../outside/receiving.js';
import { refusalsOf } from '../refusals.js';
import { FILL_IN, onShelves } from '../shelf-words.js';

export const erp_purchase_receipt: ObjectTranslationData = {
  label: '收货单',
  pluralLabel: '收货单',
  description: '供应商按采购订单送来的货物，或退回供应商的货物。',
  fields: {
    ...correctionFields,
    ...goodsFields,
    ...onShelves,
    receipt_number: { label: '单号' },
    kind: { label: '类型', options: { receipt: '收货', return: '退货' } },
    supplier: { label: '供应商' },
    supplier_document_number: { label: '对方单号', help: '供应商送货单上的号码。' },
    receipt_date: { label: '日期', help: GOODS_DATE },
    warehouse: { label: '仓库', help: '货物收入或退出的仓库。只有服务时不需要填写。' },
  },
  _actions: {
    erp_correct_purchase_receipt: { ...correct('receipt_number', ['left_since', 'right_date', 'left_since_closed', 'cost_entries', 'count_again']), refusals: refusalsOf(CorrectReceipt) },
    erp_fill_in_return_to_supplier: { ...FILL_IN, refusals: refusalsOf(FillInReturnToSupplier) },
    erp_bill_receipts: { ...ENTER_BILLS, label: '开账单', refusals: refusalsOf(BillReceipts) },
    erp_post_receipt: {
      label: '过账',
      confirmText: '确定过账 {{ record.receipt_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.receipt_number }} 已过账。',
      outcomeMessages: {
        count_again: '{{ record.receipt_number }} 已过账。这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        ...toInspect('receipt_number'),
        ...RECEIVED_OUTCOMES,
      },
      refusals: refusalsOf(PostReceipt),
    },
    erp_return_receipt: {
      label: '退货',
      description: '生成一张退货草稿，包含所有还没有退回的货物，但不包含待检和已扣留的。',
      submitText: '退货',
      successMessage: '已生成退货草稿 {{ result.receipt_number }}。',
      outcomeMessages: { without_replacement: '已生成退货草稿 {{ result.receipt_number }}。以下行的订单已关闭，不能要求补货：{{ result.without }}。' },
      params: { replacement_wanted: { label: '要求补货', helpText: '退回的数量会重新计入订单，等待补货。对所有行有效；如果只改某一行，请打开那一行。' } },
      refusals: refusalsOf(ReturnReceipt),
    },
    erp_reverse_receipt: {
      label: '冲销',
      description: '用于本来就不该过账的收货单或退货单。货物确实退回供应商的，请用“退货”。',
      submitText: '冲销',
      successMessage: '{{ record.receipt_number }} 已由 {{ result.receipt_number }} 冲销。',
      outcomeMessages: reversedReceipt('{{ record.receipt_number }} 已由 {{ result.receipt_number }} 冲销。', {
        count_again: '它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        date: '这些货物在此之后已有出库，而 {{ result.right_date }} 当天没有其他同样的货物：{{ result.left_since }}。重新填写正确的收货时，请使用这个日期，否则已出库货物的成本不对。',
      }),
      params: { receipt_date: { label: '日期', helpText: '留空表示今天。不能早于收货日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseReceipt),
    },
  },
  _views: { default: { label: '全部收货单', bulkActions: { erp_bill_receipts: { label: '开账单' } } }, drafts: { label: '草稿' }, corrections: CORRECTIONS },
  _sections: { receipt: { label: '收货' }, lines: { label: '明细' }, more: { label: '其他' } },
  _relatedLists: { erp_purchase_receipt_line: { label: '明细' }, erp_purchase_receipt: { label: '冲销单' } },
};
