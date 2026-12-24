import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PostReceipt, ReturnReceipt, ReverseReceipt } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { POSTING_STATUS } from '../words.js';

export const erp_purchase_receipt: ObjectTranslationData = {
  label: '收货单',
  pluralLabel: '收货单',
  description: '按采购订单从供应商收到的货物，或退给供应商的货物。',
  fields: {
    receipt_number: { label: '单号' },
    status: { label: '状态', options: POSTING_STATUS },
    kind: { label: '类型', options: { receipt: '收货', return: '退货' } },
    supplier: { label: '供应商' },
    supplier_document_number: { label: '对方单号', help: '供应商送货单上的号码。' },
    receipt_date: { label: '日期', help: '货物实际收发的日期。可以早于今天，不能晚于今天。' },
    warehouse: { label: '仓库', help: '货物收到这个仓库，或从这个仓库退出。只有服务时不用填写。' },
    note: { label: '备注' },
    last_line_number: { label: '最后行号' },
    today: { label: '今天' },
    posted_at: { label: '过账时间' },
    reverses: { label: '冲销的单据', relatedListTitle: '冲销单' },
  },
  _actions: {
    erp_post_receipt: {
      label: '过账',
      confirmText: '确定过账 {{ record.receipt_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.receipt_number }} 已过账。',
      outcomeMessages: { count_again: '{{ record.receipt_number }} 已过账。这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。' },
      refusals: refusalsOf(PostReceipt),
    },
    erp_return_receipt: {
      label: '退货',
      description: '用还没有退给供应商的全部数量生成一张退货单草稿。',
      successMessage: '已生成退货单草稿 {{ result.receipt_number }}。',
      refusals: refusalsOf(ReturnReceipt),
    },
    erp_reverse_receipt: {
      label: '冲销',
      description: '用于本来就不该过账的收货单。货物真的退给供应商时，请用退货。',
      submitText: '冲销',
      successMessage: '{{ record.receipt_number }} 已由 {{ result.receipt_number }} 冲销。',
      outcomeMessages: {
        count_again: '{{ record.receipt_number }} 已由 {{ result.receipt_number }} 冲销。它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      params: { receipt_date: { label: '日期', helpText: '留空表示今天。不能早于收货单的日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseReceipt),
    },
  },
  _views: { default: { label: '全部收货单' }, drafts: { label: '草稿' } },
  _sections: { receipt: { label: '收货' }, lines: { label: '明细' }, more: { label: '更多' } },
};
