import type { ObjectTranslationData } from '@objectstack/spec/system';
import {
  HeldGoodsGoodAfterAll, HeldGoodsInspectAgain, HeldGoodsReturnToSupplier, HeldGoodsRework, HeldGoodsScrap, HeldGoodsUseAsIs, HoldGoods, MoveHeldGoods,
} from '../../../actions/index.js';
import { goods, REASONS_TO_HOLD, source, upToUsable, where_they_stand } from '../quality-words.js';
import { refusalsOf } from '../refusals.js';
import { MOVE } from '../shelf-words.js';

const quantity = { label: '数量', helpText: '按基本单位填写。留空表示全部剩余数量。' };
const note = { label: '备注' };
const submitText = '确定';
const DECIDED = '决定已记录在 {{ record.hold_number }}。';

export const erp_hold: ObjectTranslationData = {
  label: '扣留单',
  pluralLabel: '扣留单',
  description: '不合格或被隔离的货物，以及对它们的处理决定。',
  fields: {
    hold_number: { label: '单号' },
    status: { label: '状态', options: { open: '待处理', decided: '已处理', cancelled: '已取消' } },
    kind: { label: '类型', options: { goods: '库存货物', pieces: '工序中的产品' } },
    ...goods,
    quantity: { label: '数量' },
    left_quantity: { label: '剩余', help: '还没有作出决定的数量。' },
    not_ok_quantity: { label: '最终不合格数量', help: '扣留的数量减去复判合格的数量。' },
    inspection: { label: '检验单' },
    ...source,
    reason: { label: '原因', options: REASONS_TO_HOLD },
    what_is_wrong: { label: '问题说明' },
    pictures: { label: '照片' },
    where_they_stand,
    responsible: { label: '负责人', help: '收到通知的人，也是可以询问的人。' },
    cause: { label: '根本原因', help: '为什么会发生。' },
    what_we_change: { label: '改进措施', help: '怎样避免再次发生。' },
    notice_title: { label: '通知标题' },
    notice_message: { label: '通知内容' },
  },
  _actions: {
    erp_held_goods_good_after_all: {
      label: '复判合格',
      description: '货物本来就合格。从现在起可以使用，也不计入供应商的不合格数量。工序中的产品转到下一道工序，或者入库。',
      submitText,
      successMessage: DECIDED,
      params: { quantity, note },
      refusals: refusalsOf(HeldGoodsGoodAfterAll),
    },
    erp_held_goods_use_as_is: {
      label: '让步接收',
      description: '货物不合格，但仍然接收。从现在起可以使用。工序中的产品转到下一道工序，或者入库。',
      submitText,
      successMessage: DECIDED,
      params: { quantity, note: { label: '原因' } },
      refusals: refusalsOf(HeldGoodsUseAsIs),
    },
    erp_held_goods_inspect_again: {
      label: '重新检验',
      description: '用于已经修理或挑选过的货物。它们会等待新的检验。',
      submitText,
      successMessage: '{{ record.hold_number }} 的货物等待重新检验。',
      params: { quantity, plan: { helpText: '留空表示使用原来的检验方案。' }, note },
      refusals: refusalsOf(HeldGoodsInspectAgain),
    },
    erp_held_goods_scrap: {
      label: '报废',
      description: '立即过账一张原因为报废的出库单，日期为今天。工序中的产品不在库存中：它们计入该工序的报废数量，可以重新生产。',
      submitText,
      successMessage: '{{ record.hold_number }} 的货物已由 {{ result.movement_number }} 报废。',
      outcomeMessages: { pieces: '{{ record.hold_number }} 的产品已报废，可以重新生产。' },
      params: { quantity, note },
      refusals: refusalsOf(HeldGoodsScrap),
    },
    erp_held_goods_return_to_supplier: {
      label: '退回供应商',
      description: '生成一张草稿。过账之前，货物仍然扣留。',
      submitText,
      successMessage: '草稿 {{ result.document_number }} 已生成。',
      outcomeMessages: { without_replacement: '草稿 {{ result.document_number }} 已生成。因为 {{ result.order }} 已关闭，所以不要求补货。' },
      params: {
        quantity: { ...quantity, helpText: '按基本单位填写。留空表示剩余且还没有在草稿中的全部数量。' },
        supplier: { label: '供应商', helpText: '留空表示退回给原来的供应商。按采购订单收来的货物总是退回给订单上的供应商。' },
        replacement: { label: '需要补货', helpText: '只用于按采购订单收来的货物：这些数量在订单上重新变为未收。' },
        note,
      },
      refusals: refusalsOf(HeldGoodsReturnToSupplier),
    },
    erp_held_goods_rework: {
      label: '返工',
      description: '生成一张领料草稿，把这些货物作为用料交给一张已下达的工单。过账之前，货物仍然扣留。',
      submitText,
      successMessage: '草稿 {{ result.issue_number }} 已生成。',
      params: {
        quantity: { ...quantity, helpText: '按基本单位填写。留空表示剩余且还没有在草稿中的全部数量。' },
        work_order: { helpText: '一张已下达的工单，用来重新生产或修理这些货物。' },
        note,
      },
      refusals: refusalsOf(HeldGoodsRework),
    },
    erp_move_held_goods: { ...MOVE, description: '把这张扣留单上剩余的全部货物移到本仓库的另一个货架，货物仍然扣留。', refusals: refusalsOf(MoveHeldGoods) },
    erp_print_held_label: { label: '打印标签', description: '贴在货物上，让每个人都知道它们已被扣留。' },
    erp_print_complaint: { label: '打印质量投诉', description: '写明问题并附照片，交给供应商。' },
  },
  _validations: { erp_shelf_of_hold: { message: '{{ record.hold_number }} 已处理，或者是工序中的产品，所以不能写明货架。' } },
  _views: { default: { label: '全部扣留单' }, open: { label: '待处理' } },
  _relatedLists: { erp_inspection: { label: '重新检验' } },
  _sections: { goods: { label: '扣留的货物' }, cause: { label: '根本原因' }, origin: { label: '来源' } },
};

/** The button of held goods that stands on what is on hand. */
export const holdGoods = {
  label: '扣留货物',
  description: '从现在起谁都不能使用这些货物，直到质量主管作出决定。',
  submitText: '扣留',
  successMessage: '货物已扣留，单号 {{ result.hold_number }}。',
  outcomeMessages: { reserved_beyond_stock: '货物已扣留，单号 {{ result.hold_number }}。这个仓库中该物料的预留数量现在多于可用数量，部分订单不能足量发货。' },
  params: { quantity: upToUsable, pictures: { helpText: '需要时可以拍照或选择照片。' } },
  refusals: refusalsOf(HoldGoods),
};
