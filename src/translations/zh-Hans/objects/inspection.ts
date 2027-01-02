import type { ObjectTranslationData } from '@objectstack/spec/system';
import { AcceptInspections, ChooseInspectionPlan, FinishInspection, InspectGoods, MoveInspectedGoods, SplitInspection, StartInspection } from '../../../actions/index.js';
import { cameInWith, goods, source, upToUsable, where_they_stand } from '../quality-words.js';
import { refusalsOf } from '../refusals.js';
import { MOVE } from '../shelf-words.js';

const bulkActions = { erp_accept_inspections: { label: '验收', confirmText: '确定验收 {{ count }} 张检验单，没有不合格品？此操作不能撤销。有检验项目要填写的检验单会保持不变。' } };

export const erp_inspection: ObjectTranslationData = {
  label: '检验单',
  pluralLabel: '检验单',
  description: '等待检验的货物，以及检验的结果。',
  fields: {
    inspection_number: { label: '单号' },
    status: { label: '状态', options: { open: '待检验', in_progress: '检验中', done: '已完成', cancelled: '已取消' } },
    kind: { label: '类型', options: { received: '收货', returned_by_customer: '客户退货', made: '生产', in_stock: '库存' } },
    ...goods,
    quantity: { label: '数量' },
    customer: { label: '客户' },
    ...source,
    hold: { label: '重新检验自' },
    plan: { label: '检验方案' },
    look_at_quantity: { label: '抽检数量', help: '需要取出查看多少，不决定任何结果。' },
    where_they_stand,
    place: { label: '地点' },
    inspector: { label: '检验员' },
    started_at: { label: '开始时间' },
    finished_at: { label: '完成时间' },
    accepted_quantity: { label: '合格数量' },
    rejected_quantity: { label: '不合格数量' },
    not_ok_quantity: { label: '最终不合格数量', help: '不合格数量减去复判合格的数量。' },
    ledger_row: cameInWith,
    source_reversed: { label: '来源已冲销', help: '货物的来源单据已冲销，所以不计入供应商质量。' },
    note: { label: '备注' },
  },
  _actions: {
    erp_move_inspected_goods: {
      ...MOVE,
      description: '把这张检验单上待检的全部货物移到本仓库的另一个货架，货物仍然待检。只移动一部分时，请先拆分检验单。',
      refusals: refusalsOf(MoveInspectedGoods),
    },
    erp_start_inspection: {
      label: '开始',
      description: '检验单分配给你，并带出检验方案的检验项目供填写。',
      successMessage: '{{ record.inspection_number }} 已开始检验。',
      refusals: refusalsOf(StartInspection),
    },
    erp_fill_in_inspection: { label: '填写', description: '逐项填写测量和查看的结果。' },
    erp_finish_inspection: {
      label: '完成',
      description: '除不合格的以外，货物从现在起可以使用，工序的产出转到下一道工序。此操作不能撤销。',
      submitText: '完成',
      successMessage: '{{ record.inspection_number }} 已完成。',
      outcomeMessages: { held: '{{ record.inspection_number }} 已完成。不合格品已扣留：{{ result.hold }}。' },
      params: {
        rejected: { label: '不合格数量', helpText: '按基本单位填写。这些货物会被扣留，直到质量主管作出决定。' },
        reason: { helpText: '仅在有不合格品时填写。' },
        pictures: { helpText: '不合格品的照片，需要时添加。不合格检验项目的照片会自动带上。' },
      },
      refusals: refusalsOf(FinishInspection),
    },
    erp_accept_inspections: {
      label: '验收',
      confirmText: '确定验收这些检验单，没有不合格品？此操作不能撤销。有检验项目要填写的检验单会保持不变。',
      successMessage: '已验收：{{ result.accepted }}。验收的货物和产出现在可以使用。',
      outcomeMessages: {
        left_alone: '已验收：{{ result.accepted }}。以下检验单保持不变：{{ result.left_alone }}。原因是有检验项目要填写、别人已经先处理，或者有其他问题。对其中一张按“完成”可以看到原因。',
        more: '已验收：{{ result.accepted }}。还剩 {{ result.left }} 张，请再按一次“验收”。',
        left_alone_and_more:
          '已验收：{{ result.accepted }}。还剩 {{ result.left }} 张，请再按一次“验收”。以下检验单保持不变：{{ result.left_alone }}。原因是有检验项目要填写、别人已经先处理，或者有其他问题。对其中一张按“完成”可以看到原因。',
      },
      refusals: refusalsOf(AcceptInspections),
    },
    erp_split_inspection: {
      label: '拆分',
      description: '为一部分货物新建一张检验单，用于急需的货物，或交给另一位检验员。',
      submitText: '拆分',
      successMessage: '{{ record.inspection_number }} 已拆分，新检验单是 {{ result.inspection }}。',
      params: { quantity: { label: '新检验单的数量', helpText: '按基本单位填写，其余的留在这一张上。' } },
      refusals: refusalsOf(SplitInspection),
    },
    erp_choose_inspection_plan: {
      label: '更换检验方案',
      description: '已经开始的检验单会恢复为待检验，已填写的检验项目会清除。',
      submitText: '更换',
      successMessage: '{{ record.inspection_number }} 已更换检验方案。',
      params: { note: { label: '原因', helpText: '会保留在检验单上。' } },
      refusals: refusalsOf(ChooseInspectionPlan),
    },
    erp_print_inspection_label: { label: '打印标签', description: '贴在产品上，免得有人在检验之前就拿去做下一步。' },
    erp_print_inspection: { label: '打印检验单', description: '空白的，供在纸上填写；或带有检验结果。' },
  },
  _validations: { erp_status_of_inspection: { message: '{{ record.inspection_number }} 已完成或已取消，状态不能再改。' } },
  _views: {
    default: { label: '全部检验单', bulkActions },
    to_inspect: { label: '待检验', bulkActions },
  },
  _sections: { inspection: { label: '检验单' }, checks: { label: '检验项目' }, result: { label: '结果' }, origin: { label: '来源' } },
};

/** The button of an inspection that stands on what is on hand. */
export const inspectGoods = {
  label: '检验库存',
  description: '从现在起谁都不能使用这些货物，直到检验完成。',
  submitText: '检验',
  successMessage: '货物等待检验：{{ result.inspection }}。',
  outcomeMessages: {
    reserved_beyond: '货物等待检验：{{ result.inspection }}。这里的预留量现在比可用量多 {{ result.beyond }}，该物料列在“超额预留”里。',
  },
  params: { quantity: upToUsable },
  refusals: refusalsOf(InspectGoods),
};
