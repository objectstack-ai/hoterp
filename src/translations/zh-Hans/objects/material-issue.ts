import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CorrectMaterialIssue, FillInIssue, FillInIssueBatches, PostMaterialIssue, ReverseMaterialIssue } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS, replacesField } from '../correct-words.js';
import { BASE_UNIT, LAST_LINE, NOTE, POSTED_STATUS, REVERSES, TODAY } from '../making-words.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals } from '../words.js';
import { FILL_IN, onShelves } from '../shelf-words.js';

export const erp_material_issue: ObjectTranslationData = {
  label: '领料单或退料单',
  pluralLabel: '领料与退料',
  description: '为生产工单领用的用料，或从工单退回的用料。',
  fields: {
    ...correctionFields,
    ...replacesField,
    issue_number: { label: '单号' },
    status: POSTED_STATUS,
    posted_at: { label: '过账时间' },
    kind: { label: '类型', options: { issue: '领料', return: '退料' } },
    work_order: { label: '生产工单' },
    issue_date: { label: '日期', help: '用料实际领用或退回的日期。可以早于今天，不能晚于今天。' },
    warehouse: { label: '仓库' },
    work_order_operation: { label: '对应工序', help: '只用于外协：由供应商完成的工序。' },
    pieces_quantity: { label: '件数', help: '随这张领料单发给供应商，或随这张退料单退回的工单件数。' },
    supplier_name: { label: '供应商' },
    supplier_address: { label: '送往', help: '供应商的收货地址；没有时用开票地址。' },
    purchase_orders: { label: '采购订单' },
    base_unit: BASE_UNIT,
    note: NOTE,
    reverses: REVERSES,
    last_line_number: LAST_LINE,
    today: TODAY,
    ...onShelves,
  },
  _actions: {
    erp_correct_material_issue: { ...correct('issue_number', ['count_again']), refusals: refusalsOf(CorrectMaterialIssue) },
    erp_fill_in_issue: { ...FILL_IN, refusals: refusalsOf(FillInIssue) },
    erp_print_shipping_note: { label: '打印外协发料单', description: '随工件和用料一起交给供应商的单据。' },
    erp_post_material_issue: {
      label: '过账',
      confirmText: '确定过账 {{ record.issue_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.issue_number }} 已过账。',
      outcomeMessages: {
        count_again: '{{ record.issue_number }} 已过账。这些用料可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      refusals: refusalsOf(PostMaterialIssue),
    },
    erp_fill_in_issue_batches: {
      label: '分配批次',
      description: '把没有批次的行分配到现有批次，先到期的先用。',
      successMessage: '批次已分配。',
      outcomeMessages: { partly: '有些行还没有批次，行数：{{ result.left }}。', nothing: '没有需要分配批次的行。' },
      refusals: refusalsOf(FillInIssueBatches),
    },
    erp_reverse_material_issue: {
      label: '冲销',
      description: '用于本不该过账的领料或退料。用料确实退回时，请用退料。',
      submitText: '冲销',
      successMessage: '{{ record.issue_number }} 已由 {{ result.issue_number }} 冲销。',
      outcomeMessages: {
        count_again: '{{ record.issue_number }} 已由 {{ result.issue_number }} 冲销。它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      params: { issue_date: { label: '日期', helpText: '留空表示今天。不能早于原单据的日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseMaterialIssue),
    },
  },
  _validations: { erp_pieces_quantity_decimals: atMostFiveDecimals('件数') },
  _views: { default: { label: '全部领料与退料' }, drafts: { label: '草稿' }, corrections: CORRECTIONS },
  _sections: { issue: { label: '领料或退料' }, lines: { label: '明细' } },
  _relatedLists: { erp_material_issue_line: { label: '明细' }, erp_material_issue: { label: '冲销单' } },
};
