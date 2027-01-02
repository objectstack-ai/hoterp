import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CorrectDelivery, FillInDelivery, FillInDeliveryBatches, PostDelivery, ReturnDelivery, ReverseDelivery } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS, replacesField } from '../correct-words.js';
import { GOODS_DATE, goodsFields } from '../order-words.js';
import { toInspect } from '../quality-words.js';
import { refusalsOf } from '../refusals.js';
import { FILL_IN, onShelves } from '../shelf-words.js';

export const erp_delivery: ObjectTranslationData = {
  label: '发货单',
  pluralLabel: '发货单',
  description: '按客户的订单发出的货物，或客户退回的货物。',
  fields: {
    ...correctionFields,
    ...replacesField,
    ...goodsFields,
    ...onShelves,
    delivery_number: { label: '单号' },
    kind: { label: '类型', options: { delivery: '发货', return: '退货' } },
    customer: { label: '客户' },
    delivery_address: { label: '收货地址', help: '留空时取第一行所属订单的地址，可以修改。' },
    delivery_date: { label: '日期', help: GOODS_DATE },
    warehouse: { label: '仓库', help: '货物发出或退回的仓库。只有服务时不需要填写。' },
  },
  _actions: {
    erp_correct_delivery: { ...correct('delivery_number', ['count_again']), refusals: refusalsOf(CorrectDelivery) },
    erp_fill_in_delivery: { ...FILL_IN, refusals: refusalsOf(FillInDelivery) },
    erp_post_delivery: {
      label: '过账',
      confirmText: '确定过账 {{ record.delivery_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.delivery_number }} 已过账。',
      outcomeMessages: {
        count_again: '{{ record.delivery_number }} 已过账。这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        ...toInspect('delivery_number'),
      },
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
      description: '生成一张退货草稿，包含所有还没有退回的货物。',
      submitText: '退货',
      successMessage: '已生成退货草稿 {{ result.delivery_number }}。',
      outcomeMessages: { without_replacement: '已生成退货草稿 {{ result.delivery_number }}。以下行的订单已关闭，不能要求补货：{{ result.without }}。' },
      params: { replacement_wanted: { label: '要求补货', helpText: '退回的数量会重新计入订单，等待补货。对所有行有效；如果只改某一行，请打开那一行。' } },
      refusals: refusalsOf(ReturnDelivery),
    },
    erp_reverse_delivery: {
      label: '冲销',
      description: '用于本来就不该过账的发货单或退货单。货物确实退回来的，请用“退货”。',
      submitText: '冲销',
      successMessage: '{{ record.delivery_number }} 已由 {{ result.delivery_number }} 冲销。',
      outcomeMessages: {
        count_again: '{{ record.delivery_number }} 已由 {{ result.delivery_number }} 冲销。它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      params: { delivery_date: { label: '日期', helpText: '留空表示今天。不能早于发货日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseDelivery),
    },
    erp_print_picking_slip: { label: '打印拣货单', description: '需要从仓库取出的货物。' },
    erp_print_delivery_note: { label: '打印送货单', description: '随货同行的单据。' },
  },
  _views: { default: { label: '全部发货单' }, drafts: { label: '草稿' }, corrections: CORRECTIONS },
  _sections: { delivery: { label: '发货' }, lines: { label: '明细' }, address: { label: '地址' } },
  _relatedLists: { erp_delivery_line: { label: '明细' }, erp_delivery: { label: '冲销单' } },
};
