import type { ObjectTranslationData } from '@objectstack/spec/system';
import { OVER_BLANKET } from '../blanket-words.js';
import { CalculatePlan, MakeSuggestions, OrderSuggestions, RequestSuggestions } from '../../../actions/index.js';
import { CALCULATE, PLANNED_ITEM, WAITS_FOR } from '../planning-words.js';
import { refusalsOf } from '../refusals.js';

const nothing = { title: '没有建议', message: '物料按需求计划、且计划计算完成后，它需要什么会显示在这里。' };

const toOrder = { erp_order_suggestions: { label: '订购' }, erp_request_suggestions: { label: '申请采购' } };
const toMake = { erp_make_suggestions: { label: '生产' } };

const LEFT_ALONE = {
  accepted: '未处理：已被采纳',
  accepted_deleted: '未处理：已被采纳，但草稿后来被删除。请点击“重新计算”',
  earlier_first: '未处理：该物料还有更早的建议没有处理。请一并勾选',
  changed: '未处理：已有人订购或生产，或者需求减少了。请点击“重新计算”',
  too_many_changed: '未处理：计划计算之后，超过 50 种物料有变化。请点击“重新计算”',
  not_by_need: '未处理：已不再按需求计划',
  item_inactive: '未处理：物料已停用',
  not_a_place: '未处理：计划已不再为该仓库提出建议',
};
const TO_MAKE = '未处理：需要生产，不需要订购';

export const erp_suggestion: ObjectTranslationData = {
  label: '计划建议',
  pluralLabel: '计划建议',
  description: '计划建议订购或生产什么，以及什么时候。',
  fields: {
    ...PLANNED_ITEM,
    kind: { label: '类型', options: { order: '订购', make: '生产' } },
    quantity: { label: '数量' },
    needed_on: { label: '需要日期' },
    start_on: { label: '订购或开工日期', help: '需要日期减去获取天数，但不早于计划当天。' },
    ready_on: { label: '可完成日期', help: '已考虑所需的物料。等待无法计划的物料时为空。' },
    late_by: { label: '晚几天' },
    urgency: { label: '紧急程度' },
    waits_for: WAITS_FOR,
    supplier: { label: '供应商', help: '物料的首选供应商。' },
    supplier_name: { label: '供应商名称' },
    what_for: { label: '用途', help: '它满足的前五项需求。' },
    minimum_only: { label: '只为最低库存', help: '没有订单在等它。' },
    opened_by_minimum: { label: '因最低库存产生', help: '在有人采纳之前，日期每晚顺延。' },
    status: { label: '状态', options: { open: '未处理', accepted: '已采纳' } },
    purchase_order: { label: '采购订单' },
    purchase_request: { label: '采购申请' },
    work_order: { label: '生产工单' },
  },
  _validations: { erp_suggestion_accepted_once: { message: '这条建议已经被采纳。' } },
  _actions: {
    erp_calculate_plan: { ...CALCULATE, refusals: refusalsOf(CalculatePlan) },
    erp_order_suggestions: {
      label: '订购',
      description: '把这些建议生成采购订单草稿，每个供应商、每个单独计划的仓库各一张。不会自动确认。',
      submitText: '订购',
      params: { supplier: { label: '供应商', helpText: '留空时，每种物料向它的首选供应商订购。' } },
      resultDialog: {
        title: '采购订单草稿',
        description: '请在“采购订单”中核对，然后确认。',
        acknowledge: '关闭',
        fields: { over_blanket: OVER_BLANKET.label, no_supplier: '未处理：没有启用的首选供应商', to_make: TO_MAKE, ...LEFT_ALONE },
        columns: { over_blanket: OVER_BLANKET.columns, made: { order: '单号', supplier: '供应商', lines: '行数', warehouse: '计划地点' } },
      },
      refusals: refusalsOf(OrderSuggestions),
    },
    erp_request_suggestions: {
      label: '申请采购',
      description: '把这些建议生成一张采购申请草稿，由采购订购。',
      resultDialog: {
        title: '采购申请草稿',
        description: '请在“采购申请”中核对，然后提交。',
        acknowledge: '关闭',
        fields: { to_make: TO_MAKE, ...LEFT_ALONE },
        columns: { made: { request: '单号', lines: '行数' } },
      },
      refusals: refusalsOf(RequestSuggestions),
    },
    erp_make_suggestions: {
      label: '生产',
      description: '按目前启用的物料清单，为每条建议生成一张生产工单草稿。不会自动下达。',
      resultDialog: {
        title: '生产工单草稿',
        description: '请在“生产工单”中核对，然后下达。',
        acknowledge: '关闭',
        fields: { no_bill: '未处理：没有启用的物料清单', to_order: '未处理：需要订购，不需要生产', ...LEFT_ALONE },
        columns: { made: { order: '单号', item: '物料', quantity: '数量', start_on: '开工日期' } },
      },
      refusals: refusalsOf(MakeSuggestions),
    },
  },
  _views: {
    default: { label: '全部建议', emptyState: nothing, bulkActions: { ...toOrder, ...toMake } },
    to_order: { label: '采购建议', emptyState: nothing, bulkActions: toOrder },
    to_make: { label: '生产建议', emptyState: nothing, bulkActions: toMake },
  },
  _sections: { suggestion: { label: '建议' }, days: { label: '日期' }, why: { label: '用途' }, made: { label: '由此生成' } },
};
