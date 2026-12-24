import type { ObjectTranslationData } from '@objectstack/spec/system';
import { FillInDeliveryBatches, PostDelivery, ReturnDelivery, ReverseDelivery } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { POSTING_STATUS } from '../words.js';

export const erp_delivery: ObjectTranslationData = {
  label: '发货单',
  pluralLabel: '发货单',
  description: '按销售订单发给客户的货物，或客户退回的货物。',
  fields: {
    delivery_number: { label: '单号' },
    status: { label: '状态', options: POSTING_STATUS },
    kind: { label: '类型', options: { delivery: '发货', return: '退货' } },
    customer: { label: '客户' },
    delivery_address: { label: '收货地址', help: '留空时取第一行所属订单的地址，可以修改。' },
    delivery_date: { label: '日期', help: '货物实际收发的日期。可以早于今天，不能晚于今天。' },
    warehouse: { label: '仓库', help: '货物从这个仓库发出，或退回到这个仓库。只有服务时不用填写。' },
    note: { label: '备注' },
    last_line_number: { label: '最后行号' },
    today: { label: '今天' },
    posted_at: { label: '过账时间' },
    reverses: { label: '冲销的单据', relatedListTitle: '冲销单' },
  },
  _actions: {
    erp_post_delivery: {
      label: '过账',
      confirmText: '确定过账 {{ record.delivery_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.delivery_number }} 已过账。',
      outcomeMessages: { count_again: '{{ record.delivery_number }} 已过账。这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。' },
      refusals: refusalsOf(PostDelivery),
    },
    erp_fill_in_delivery_batches: {
      label: '分配批次',
      description: '把没有批次的行分配到现有批次，先到期的先用。',
      successMessage: '批次已分配。',
      outcomeMessages: { partly: '还有 {{ result.left }} 行没有批次。', nothing: '没有需要分配批次的行。' },
      refusals: refusalsOf(FillInDeliveryBatches),
    },
    erp_return_delivery: {
      label: '退货',
      description: '用还没有退回的全部数量生成一张退货单草稿。',
      successMessage: '已生成退货单草稿 {{ result.delivery_number }}。',
      refusals: refusalsOf(ReturnDelivery),
    },
    erp_reverse_delivery: {
      label: '冲销',
      description: '用于本来就不该过账的发货单。货物真的退回来时，请用退货。',
      submitText: '冲销',
      successMessage: '{{ record.delivery_number }} 已由 {{ result.delivery_number }} 冲销。',
      outcomeMessages: {
        count_again: '{{ record.delivery_number }} 已由 {{ result.delivery_number }} 冲销。它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      params: { delivery_date: { label: '日期', helpText: '留空表示今天。不能早于发货单的日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseDelivery),
    },
    erp_print_picking_slip: { label: '打印拣货单', description: '要从仓库取出的货物。' },
    erp_print_delivery_note: { label: '打印送货单', description: '随货同行的单据。' },
  },
  _views: { default: { label: '全部发货单' }, drafts: { label: '草稿' } },
  _sections: { delivery: { label: '发货' }, lines: { label: '明细' }, address: { label: '地址' } },
};
