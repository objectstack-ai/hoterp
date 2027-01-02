import type { TranslationData } from '@objectstack/spec/system';
import * as hooks from '../../hooks/index.js';
import { KEPT } from './check-words.js';
import { LATE_WORDS } from './order-words.js';
import { refusalsOf } from './refusals.js';

const NUMBERS = '可用 {{usable}}，预计 {{projected}}，最低库存 {{minimum}}。建议补货 {{to_order}}，补足到目标库存 {{target}}。';
const RESERVED_BEYOND = '请在物料上点击“超额预留”，查看哪些订单占用了库存，再决定释放哪一张订单的预留。';
const WITHOUT_KEEPER = '{{warehouse}} 没有可以接收通知的仓库负责人，所以通知发给了管理员。请为它指定负责人。';

/** What a run writes into the plan: `SENTENCES` in src/hooks/planning-run.hook.ts. */
const PLAN = {
  sales_order_line: { message: '{{document}}：{{quantity}}，{{day}}' },
  work_order_material: { message: '{{document}}：{{quantity}}，{{day}}' },
  suggestion: { message: '建议 {{item}}：{{quantity}}，{{day}}' },
  minimum: { message: '最低库存：{{quantity}}' },
  more_needs: { message: '还有 {{count}} 项' },
  place: { message: '{{place}}：{{warehouses}}' },
  inactive: { message: '物料已停用。' },
  made_from_itself: { message: '它直接或通过其他物料用到了自己。请修改其中一份物料清单。' },
  no_active_bill: { message: '它由我们生产，但没有启用的物料清单。' },
  other_base_unit: { message: '物料清单启用之后，基本单位有变化。请建立新版次的物料清单。' },
  misses_need_of: { message: '它的计划缺少以下物料的需求，因为这些物料无法计划：{{items}}。' },
  waits_for_itself: { message: '以下生产工单在等待自己的产品：{{work_orders}}。' },
  no_main_warehouse: { message: '还没有选择计划主仓库。请在“HotERP 设置”中选择，然后点击“重新计算”。' },
  main_warehouse_inactive: { message: '计划主仓库 {{warehouse}} 已停用。请在“HotERP 设置”中选择其他仓库，然后点击“重新计算”。' },
  too_many_items: { message: '有 {{count}} 种物料按需求计划，最多可以有 {{most}} 种。请把价值低的物料改为按补货设置计划。' },
  too_many_suggestions: { message: '计划会有超过 {{most}} 条建议。请先在经常有需求的物料上填写“合并几天的需求”，让一条建议满足多项需求；再把经常使用、价值低的物料改为按补货设置计划。' },
  too_many_rows: { message: '需求、供应和物料清单明细合计超过 {{most}} 条。请把价值低的物料改为按补货设置计划。' },
  stopped: { message: '已尝试三次。最后一次超过十分钟没有活动：服务器曾经停止，或者过于繁忙。' },
  error: { message: '已尝试三次。最后一次出错：{{error}}' },
};

/** What hooks write into records, by hook. */
const TEXTS = {
  erp_low_stock_notice_words: {
    title: { message: '{{warehouse}} 的 {{item}} 库存偏低' },
    message: { message: NUMBERS },
    message_without_keeper: { message: NUMBERS + WITHOUT_KEEPER },
  },
  erp_rejected_request_words: { title: { message: '{{request}} 已驳回' } },
  erp_reserved_beyond_notice_words: {
    title: { message: '{{warehouse}} 的 {{item}} 预留数量超过可用数量' },
    message: { message: RESERVED_BEYOND },
    message_without_keeper: { message: RESERVED_BEYOND + WITHOUT_KEEPER },
  },
  erp_first_planned_item: {
    places: { message: '以下仓库一起计划，其中的库存全部计入：{{places}}。' },
    places_and_left_out: { message: '以下仓库一起计划，其中的库存全部计入：{{places}}。未计入：{{left_out}}。' },
    no_main: { message: '目前还不会计划任何物料：请先在“HotERP 设置”中选择计划主仓库。' },
  },
  erp_planning_run_words: PLAN,
  erp_late_customer_shown: LATE_WORDS,
  erp_check_notice_words: {
    differences: { message: '系统保存的数字与台账出现新差异：{{count}} 个' },
    differences_message: { message: '{{lines}} 请先核对实物或对账单，再决定如何处理。' },
    failed: { message: '库存和财务的核对失败了' },
    failed_message: { message: '核对开始了三次都没有完成。目前无法确认现有库存和往来款项是否仍与台账一致。请打开这次核对查看原因，再点击“立即核对”重试。' },
    late: { message: '库存和财务的核对没有结束' },
    late_message: { message: '核对是两小时前发起的。请确认计划任务是否已开启、服务器是否在运行。核对完成之前，库存和财务只能勾选“仍然关账”才能关账。' },
    empty: { message: '无' },
    line: { message: '{{number}}，{{where}}：系统保存 {{kept}}，重新计算 {{worked_out}}。' },
    line_without_numbers: { message: '{{number}}，{{where}}。' },
    ...Object.fromEntries(Object.entries(KEPT).map(([kind, message]) => [kind, { message }])),
  },
};

/** Every hook that refuses something, with the sentences of the codes it declares, and those that write something. */
export const hookTexts: TranslationData['hooks'] = {
  ...Object.fromEntries(
    Object.values(hooks)
      .filter((hook) => hook.refusals)
      .map((hook) => [hook.name, { refusals: refusalsOf(hook) }]),
  ),
  ...Object.fromEntries(Object.entries(TEXTS).map(([hook, texts]) => [hook, { texts }])),
};
