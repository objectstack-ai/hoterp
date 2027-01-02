import type { ObjectTranslationData } from '@objectstack/spec/system';
import { reversedReceipt } from '../../../posting/reversed.js';
import { BillBoughtGoods, BillSoldGoods, CopyMovement, CorrectMovement, FillInBatches, FillInMovement, PostMovement, ReverseMovement } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS, replacesField } from '../correct-words.js';
import { ENTER_BILLS, MAKE_BILLS } from '../money-words.js';
import { toInspect } from '../quality-words.js';
import { approvedLines, approvalFields, approvalSection, approvalViews, asked, shownOnPage } from '../approval-words.js';
import { refusalsOf } from '../refusals.js';
import { REASONS } from '../words.js';
import { FILL_IN, onShelves } from '../shelf-words.js';

export const erp_stock_movement: ObjectTranslationData = {
  label: '出入库单',
  pluralLabel: '出入库单',
  description: '一次入库、出库或调拨。',
  fields: {
    ...correctionFields,
    ...replacesField,
    ...approvalFields,
    movement_number: { label: '单号' },
    status: { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } },
    movement_type: { label: '类型', options: { receipt: '入库', issue: '出库', transfer: '调拨' } },
    reason: {
      label: '原因',
      help: '期初库存、账外发现、报废和其他会更正系统库存，只有库存主管可以过账。选“其他”要填写备注。',
      options: REASONS,
    },
    movement_date: { label: '日期', help: '货物实际出入库的日期。可以早于今天，不能晚于今天。' },
    from_warehouse: { label: '出库仓库' },
    to_warehouse: { label: '入库仓库' },
    supplier: { label: '供应商' },
    customer: { label: '客户' },
    party_document_number: { label: '对方单号', help: '供应商送货单或客户订单上的号码。' },
    equipment: { label: '设备', help: '这些备件用在哪台设备上。填写工单后，自动改为工单的设备。' },
    maintenance_job: { label: '维护工单', help: '这些备件用在哪张工单上。工单可以已经完成。' },
    note: { label: '备注', help: '原因选“其他”时请说明情况，没有备注不能过账。' },
    posted_at: { label: '过账时间' },
    line_count: { label: '行数' },
    last_line_number: { label: '最后行号' },
    today: { label: '今天' },
    ...onShelves,
    slip_with_shelves: { label: '单据含货架' },
    goods_at: { label: '货物所在仓库' },
    reverses: { label: '冲销的单据' },
  },
  _actions: {
    erp_correct_stock_movement: { ...correct('movement_number', ['left_since', 'right_date', 'left_since_closed', 'cost_entries', 'count_again']), refusals: refusalsOf(CorrectMovement) },
    erp_bill_bought_goods: { ...ENTER_BILLS, label: '录入供应商账单', refusals: refusalsOf(BillBoughtGoods) },
    erp_bill_sold_goods: { ...MAKE_BILLS, label: '向客户开账单', description: '为没有订单而销售的货物生成账单草稿。', refusals: refusalsOf(BillSoldGoods) },
    erp_fill_in_batches: {
      label: '分配批次',
      description: '把没有批次的行分配到现有批次，先到期的先用。',
      successMessage: '批次已分配。',
      outcomeMessages: { partly: '还有 {{ result.left }} 行没有批次。', nothing: '没有需要分配批次的行。' },
      refusals: refusalsOf(FillInBatches),
    },
    erp_fill_in_movement: { ...FILL_IN, refusals: refusalsOf(FillInMovement) },
    erp_print_movement: { label: '打印单据', description: '随货同行的单据。' },
    erp_reverse_movement: {
      label: '冲销',
      description: '过账一张数量相反的新单据。{{ record.movement_number }} 内容不变，并标记为已冲销。',
      submitText: '冲销',
      successMessage: '{{ record.movement_number }} 已由 {{ result.movement_number }} 冲销。',
      outcomeMessages: reversedReceipt('{{ record.movement_number }} 已由 {{ result.movement_number }} 冲销。', {
        count_again: '它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        date: '这些货物在此之后已有出库，而 {{ result.right_date }} 当天没有其他同样的货物：{{ result.left_since }}。重新填写正确的收货时，请使用这个日期，否则已出库货物的成本不对。',
      }),
      params: { movement_date: { label: '日期', helpText: '留空表示今天。不能早于原单据的日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseMovement),
    },
    erp_post_movement: {
      label: '过账',
      submitText: '过账',
      params: shownOnPage,
      description: '确定过账 {{ record.movement_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.movement_number }} 已过账。',
      outcomeMessages: {
        ...asked('movement_number', '过账'),
        count_again: '{{ record.movement_number }} 已过账。这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        ...toInspect('movement_number'),
        approved: approvedLines('movement_number', '过账'),
        approved_and_count_again: `${approvedLines('movement_number', '过账')}这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。`,
      },
      refusals: refusalsOf(PostMovement),
    },
    erp_copy_movement: {
      label: '复制',
      description: '新建一张明细相同的草稿，日期为今天。',
      successMessage: '已新建草稿 {{ result.movement_number }}，明细相同。',
      refusals: refusalsOf(CopyMovement),
    },
  },
  _validations: {
    erp_reason_of_receipt: { message: '这不是入库的原因，请重新选择。' },
    erp_reason_of_issue: { message: '这不是出库的原因，请重新选择。' },
  },
  _views: { ...approvalViews, default: { label: '全部出入库单' }, drafts: { label: '草稿' }, corrections: CORRECTIONS },
  _sections: { ...approvalSection, movement: { label: '出入库' }, lines: { label: '明细' }, party: { label: '供应商或客户' } },
  _relatedLists: { erp_stock_movement: { label: '冲销单' }, erp_stock_movement_line: { label: '明细' } },
};
