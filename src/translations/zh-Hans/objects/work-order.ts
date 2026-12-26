import type { ObjectTranslationData } from '@objectstack/spec/system';
import {
  CancelWorkOrder, ChangeWorkOrderDates, CheckMaterials, CopyWorkOrder, FinishWorkOrder, FreeMaterials, IssueMaterials, LoadBill, MakeMissingMaterials, ReleaseWorkOrder, ReopenWorkOrder,
  RequestMissingMaterials, ReserveMaterials, ReturnMaterials, ShortMaterials,
} from '../../../actions/index.js';
import { finishOutcomes } from '../../../actions/work-orders.action.js';
import { BASE_UNIT, forMaterial, LAST_LINE, MAY_MAKE_MORE, namesOneOfThem, NOTE, TODAY } from '../making-words.js';
import { RESERVE_DAYS_AHEAD } from '../order-words.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals, MADE_FOR_LINES } from '../words.js';

const MATERIAL_COLUMNS = { item: '用料', needed: '还需要', there: '可供', short: '缺少', waiting: '待检', held: '已扣留', warehouse: '仓库' };

export const erp_work_order: ObjectTranslationData = {
  label: '生产工单',
  pluralLabel: '生产工单',
  description: '要生产多少产品、需要哪些用料，以及做到了哪一步。',
  fields: {
    order_number: { label: '单号' },
    revision: { label: '版次', help: '工单下达过的次数。' },
    first_released_at: { label: '首次下达时间' },
    status: { label: '状态', options: { draft: '草稿', released: '已下达', finished: '已完工', cancelled: '已取消' } },
    product: { label: '产品' },
    bill: {
      label: '物料清单',
      help: '新工单留空时使用当前使用中的版本。以后改选其他版本，要按“载入物料清单”才会生效。',
    },
    bill_makes: { label: '清单产出数量', help: '用料数量和工序分钟数对应的产品数量。' },
    quantity: { label: '数量' },
    to_make_quantity: { label: '应产数量', help: '最近一次下达时的数量。' },
    made_quantity: { label: '已完成数量', help: '最后一道工序报工的合格数量。' },
    open_quantity: { label: '未完成数量', help: '还需要生产的数量。工单完工或取消后为零。' },
    may_exceed_percent: { ...MAY_MAKE_MORE, help: '合格数量最多可以超出工单数量的百分比。新建工单时留空，就采用物料清单的百分比。' },
    material_warehouse: { label: '用料仓库', help: '用料没有另选仓库时，从这里领取。已有的用料保持原来的仓库。' },
    product_warehouse: { label: '成品仓库', help: '最后一道工序的合格品入到这个仓库。' },
    reserve_days_ahead: RESERVE_DAYS_AHEAD,
    reserves_from: { label: '开始预留用料日期', help: '计划日期还远，从这一天起才为工单预留用料。留空表示已经可以预留。' },
    reserve_stock: {
      label: '预留用料',
      help: '选“下达时”，工单立即预留未被预留的用料，其余的轮到时再预留。选“手动”，有人按“预留”之前什么都不预留。',
      options: { when_released: '下达时', by_hand: '手动' },
    },
    sales_order_line: { label: '对应销售订单行', help: '为哪个销售订单行生产。生产出来的产品会为它预留。' },
    work_order_material: forMaterial('为另一张工单的哪种用料生产。生产出来的产品会为它预留。'),
    start_on: { label: '计划开工日期', help: '到货的用料先给计划开工最早的工单。' },
    due_on: { label: '计划完工日期', help: '不能早于计划开工日期。' },
    finished_on: { label: '完工日期' },
    note: NOTE,
    changed_since_release: { label: '下达后已修改' },
    reopened_by: { label: '重新打开的人' },
    reopened_at: { label: '重新打开时间' },
    last_posted_on: { label: '最近过账日期', help: '最近一次为这张工单过账的日期；还没有过账时，为下达的日期。' },
    base_unit: BASE_UNIT,
    last_line_number: LAST_LINE,
    today: TODAY,
  },
  _actions: {
    erp_release_work_order: {
      label: '下达',
      confirmText: '确定下达 {{ record.order_number }}？下达后可以领料和报工。之后如需修改，要先重新打开。',
      successMessage: '{{ record.order_number }} 已下达。',
      outcomeMessages: {
        short: '{{ record.order_number }} 已下达。库存还缺：{{ result.missing }}。',
        reserved: '{{ record.order_number }} 已下达。以下数量有库存，但已为其他订单预留：{{ result.reserved }}。',
        short_reserved: '{{ record.order_number }} 已下达。库存还缺：{{ result.missing }}。以下数量有库存，但已为其他订单预留：{{ result.reserved }}。',
        later: '{{ record.order_number }} 已下达。计划日期还远，从 {{ result.from }} 起才为它预留用料。',
        short_later: '{{ record.order_number }} 已下达。库存还缺：{{ result.missing }}。计划日期还远，从 {{ result.from }} 起才为它预留用料。',
        reserved_later: '{{ record.order_number }} 已下达。以下数量有库存，但已为其他订单预留：{{ result.reserved }}。计划日期还远，从 {{ result.from }} 起才为它预留用料。',
        short_reserved_later:
          '{{ record.order_number }} 已下达。库存还缺：{{ result.missing }}。以下数量有库存，但已为其他订单预留：{{ result.reserved }}。计划日期还远，从 {{ result.from }} 起才为它预留用料。',
        no_materials: '{{ record.order_number }} 已下达。它没有用料，所以不会为它扣减库存。',
      },
      texts: { operation: { message: '生产' } },
      refusals: refusalsOf(ReleaseWorkOrder),
    },
    erp_load_bill: {
      label: '载入物料清单',
      confirmText: '确定用物料清单替换 {{ record.order_number }} 现有的用料和工序？',
      successMessage: '用料和工序已替换为物料清单中的内容。',
      refusals: refusalsOf(LoadBill),
    },
    erp_reserve_materials: {
      label: '预留',
      description: '为这张工单还需要的用料预留未被预留的库存，其余的以后轮到时再预留。',
      successMessage: '已为 {{ record.order_number }} 预留当时未被预留的用料。',
      refusals: refusalsOf(ReserveMaterials),
    },
    erp_free_materials: {
      label: '释放用料',
      confirmText: '确定释放为 {{ record.order_number }} 预留的全部用料？之后它不会再自动预留。',
      successMessage: '{{ record.order_number }} 已没有预留用料。',
      refusals: refusalsOf(FreeMaterials),
    },
    erp_make_missing_materials: {
      label: '生产缺少的用料',
      description: '为每种缺少且有使用中的物料清单的用料生成一张生产工单草稿。',
      resultDialog: MADE_FOR_LINES,
      refusals: refusalsOf(MakeMissingMaterials),
    },
    erp_request_missing_materials: {
      label: '申请缺少的用料',
      description: '为这张工单还需要、库存、采购和生产都没有覆盖的用料生成一张采购申请草稿。',
      successMessage: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。',
      outcomeMessages: {
        can_be_made: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。其中有使用中的物料清单、可以自己生产的有：{{ result.can_be_made }}。要自己生产，请先从申请中删除，再按“生产缺少的用料”。',
        planned: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。以下物料按需求计划，不在其中：{{ result.planned }}。请查看“采购建议”。',
        partly: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。以下草稿中已有一部分，这里只是其余的数量：{{ result.partly }}。',
        can_be_made_and_planned: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。其中有使用中的物料清单、可以自己生产的有：{{ result.can_be_made }}。要自己生产，请先从申请中删除，再按“生产缺少的用料”。以下物料按需求计划，不在其中：{{ result.planned }}。请查看“采购建议”。',
        can_be_made_and_partly: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。其中有使用中的物料清单、可以自己生产的有：{{ result.can_be_made }}。要自己生产，请先从申请中删除，再按“生产缺少的用料”。以下草稿中已有一部分，这里只是其余的数量：{{ result.partly }}。',
        planned_and_partly: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。以下物料按需求计划，不在其中：{{ result.planned }}。请查看“采购建议”。以下草稿中已有一部分，这里只是其余的数量：{{ result.partly }}。',
        can_be_made_and_planned_and_partly: '{{ result.request }} 是缺少的用料的采购申请草稿。请核对后提交。其中有使用中的物料清单、可以自己生产的有：{{ result.can_be_made }}。要自己生产，请先从申请中删除，再按“生产缺少的用料”。以下物料按需求计划，不在其中：{{ result.planned }}。请查看“采购建议”。以下草稿中已有一部分，这里只是其余的数量：{{ result.partly }}。',
      },
      refusals: refusalsOf(RequestMissingMaterials),
    },
    erp_issue_materials: {
      label: '领料',
      description: '为手动领取的用料生成领料单草稿：按还需要的数量，有多少库存列多少。',
      successMessage: '已生成领料单草稿：{{ result.issues }}。',
      outcomeMessages: {
        partly: '已生成领料单草稿：{{ result.issues }}。以下数量没有库存、已被预留，或已列在其他草稿中：{{ result.missing }}。',
        partly_and_aside: '已生成领料单草稿：{{ result.issues }}。还缺这些数量：{{ result.missing }}。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。',
        sent: '已生成领料单草稿：{{ result.issues }}。以下用料要发给供应商，请在工序上使用“发出”：{{ result.sent }}。',
        partly_and_sent: '已生成领料单草稿：{{ result.issues }}。以下数量没有库存、已被预留，或已列在其他草稿中：{{ result.missing }}。以下用料要发给供应商，请在工序上使用“发出”：{{ result.sent }}。',
        partly_and_aside_and_sent:
          '已生成领料单草稿：{{ result.issues }}。还缺这些数量：{{ result.missing }}。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。以下用料要发给供应商，请在工序上使用“发出”：{{ result.sent }}。',
      },
      refusals: refusalsOf(IssueMaterials),
    },
    erp_return_materials: {
      label: '退料',
      description: '把已领用、还没有退回的用料全部列成退料单草稿。来自扣留单的用料单独列一行，退回后重新扣留。请减少或删除留下不退的部分。',
      successMessage: '已生成退料单草稿：{{ result.issues }}。请减少或删除已经用掉的部分。',
      refusals: refusalsOf(ReturnMaterials),
    },
    erp_reopen_work_order: {
      label: '重新打开',
      confirmText: '确定重新打开 {{ record.order_number }}？重新下达之前不能为它领料和报工。',
      successMessage: '现在可以修改 {{ record.order_number }}，改好后请下达。',
      refusals: refusalsOf(ReopenWorkOrder),
    },
    erp_change_work_order_dates: {
      label: '修改日期',
      description: '不用重新打开，直接修改 {{ record.order_number }} 的日期和备注。',
      submitText: '保存',
      successMessage: '{{ record.order_number }} 的日期已修改。',
      refusals: refusalsOf(ChangeWorkOrderDates),
    },
    erp_finish_work_order: {
      label: '完工',
      description: '{{ record.order_number }} 未完成的数量将不再生产。',
      submitText: '完工',
      successMessage: '{{ record.order_number }} 已完工。',
      outcomeMessages: finishOutcomes('{{ record.order_number }} 已完工。', {
        waiting: '以下工序前还有等待的数量，不再生产：{{ result.waiting }}。',
        beyond: '以下用料的扣减数量超过了已加工数量的需要：{{ result.beyond }}。',
        drafts: '以下单据仍是草稿，现在不能过账：{{ result.drafts }}。',
        purchase_orders: '以下采购订单还有为它订购而未收的数量，请关闭订单或减少数量：{{ result.purchase_orders }}。',
      }),
      params: { finish_anyway: { label: '仍然完工', helpText: '即使还有用料没有扣减，或某种用料从未领用。' } },
      refusals: refusalsOf(FinishWorkOrder),
    },
    erp_cancel_work_order: {
      label: '取消工单',
      confirmText: '确定取消 {{ record.order_number }}？取消后不能恢复。',
      successMessage: '{{ record.order_number }} 已取消。',
      outcomeMessages: { purchase_orders: '{{ record.order_number }} 已取消。以下采购订单还有为它订购而未收的数量，请关闭订单或减少数量：{{ result.purchase_orders }}。' },
      refusals: refusalsOf(CancelWorkOrder),
    },
    erp_copy_work_order: {
      label: '复制',
      description: '新建一张产品、数量、用料和工序相同的草稿，不带日期。',
      successMessage: '已新建草稿 {{ result.order_number }}，用料和工序相同。',
      refusals: refusalsOf(CopyWorkOrder),
    },
    erp_check_materials: {
      label: '检查用料',
      description: '列出每种用料还需要多少、可供多少、缺多少。',
      resultDialog: {
        title: '用料',
        description: '按各用料的基本单位。已为其他订单预留的数量不算可供，该仓库中待检和已扣留的数量也不算可供。从未下达过的工单，列出的是下达后将需要的数量。',
        acknowledge: '关闭',
        columns: { materials: MATERIAL_COLUMNS },
      },
      refusals: refusalsOf(CheckMaterials),
    },
    erp_short_materials: {
      label: '缺料',
      description: '按物料和仓库，列出全部已下达工单缺少的用料。',
      resultDialog: {
        title: '缺料',
        description: '全部已下达工单合计还需要、而库存不够供应的用料，按各用料的基本单位。待检和已扣留是该仓库中的数量，不算可供。工单按计划完工日期排列，最早的在前。没有列出任何用料，就是全部够用。',
        acknowledge: '关闭',
        columns: { materials: { ...MATERIAL_COLUMNS, orders: '生产工单' } },
      },
      refusals: refusalsOf(ShortMaterials),
    },
    erp_print_job_sheet: { label: '打印派工单', description: '要生产什么，以及工序、作业说明和用料。' },
    erp_print_material_list: { label: '打印领料清单', description: '要从仓库领取的用料。' },
  },
  _validations: { erp_quantity_decimals: atMostFiveDecimals('数量'), erp_for_one_of_them: namesOneOfThem('这张工单') },
  _views: {
    default: { label: '全部工单' }, released: { label: '已下达' }, drafts: { label: '草稿' }, reopened: { label: '修改中' }, ready_to_finish: { label: '可以完工' },
  },
  _sections: { order: { label: '工单' }, progress: { label: '进度' }, operations: { label: '工序' }, materials: { label: '用料' }, more: { label: '其他' } },
};
