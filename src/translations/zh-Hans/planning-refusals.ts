import type { PLANNING_REFUSALS as ENGLISH } from '../../posting/planning-refusals.js';
import { MORE } from './order-refusals.js';

const NO_MAIN_WAREHOUSE = { message: '没有选择计划主仓库，或者它已停用，因此什么也不计划。请在“HotERP 设置”中选择一个。' };

/** The refusals of `src/posting/planning-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with the others. */
export const PLANNING_REFUSALS = {
  PLANNED_QUANTITY_NOT_POSSIBLE: {
    message: '{{item}} 的最小订量不能是 {{quantity}}，因为该物料最多保留 {{decimals}} 位小数。',
    reasons: {
      smallest_whole: { message: '{{item}} 的最小订量不能是 {{quantity}}，因为该物料只按整数计数。' },
      multiple: { message: '{{item}} 的订量倍数不能是 {{quantity}}，因为该物料最多保留 {{decimals}} 位小数。' },
      multiple_whole: { message: '{{item}} 的订量倍数不能是 {{quantity}}，因为该物料只按整数计数。' },
    },
  },
  ITEM_PLANNED_BY_LEVEL: {
    message: '{{item}} 按补货设置计划，没有按日期的计划。',
    reasons: { no_main_warehouse: NO_MAIN_WAREHOUSE },
  },

  WAREHOUSE_NOT_PLANNED_SO: {
    message: '{{warehouse}} 是计划主仓库，计划方式不能修改。请先在“HotERP 设置”中选择其他主仓库。',
    reasons: {
      itself: { message: '{{warehouse}} 不能和自己一起计划。请选择“单独计划”，或选择其他仓库。' },
      with_main: { message: '{{other}} 是计划主仓库。要让 {{warehouse}} 和它一起计划，请选择“与主仓库一起”。' },
      not_by_itself: { message: '{{other}} 不是单独计划的，因此 {{warehouse}} 不能和它一起计划。请先修改 {{other}}。' },
      others_with_it: { message: '{{warehouses}} 和 {{warehouse}} 一起计划，因此 {{warehouse}} 必须保持单独计划。请先修改这些仓库。' },
    },
  },
  MAIN_WAREHOUSE_NOT_POSSIBLE: {
    message: '{{warehouse}} 没有设为与主仓库一起计划，不能作为主仓库。请先在该仓库上修改。',
    reasons: { others_with_it: { message: '{{warehouses}} 和 {{warehouse}} 一起计划，因此 {{warehouse}} 不能作为主仓库。请先修改这些仓库。' } },
  },

  PLAN_WAITS_ALREADY: { message: '计划已在等待计算，会在一分钟内开始；如果正在计算，则在这次计算结束后开始。' },
  PLAN_IS_BEING_WRITTEN: { message: '计划正在更新，这次操作没有执行。请一分钟后再试。' },
  TOO_MANY_SUGGESTIONS: { message: '勾选了 {{ticked}} 条建议，一次最多 500 条。' },
  SUGGESTIONS_NOT_ACCEPTED: {
    message: '没有生成任何单据。',
    reasons: {
      accepted: { message: '{{item}}（{{day}}）：这条建议已被采纳，见 {{document}}。' },
      accepted_deleted: { message: '{{item}}（{{day}}）：这条建议已被采纳，但生成的草稿后来被删除。请点击“重新计算”。' },
      gone: { message: '没有生成任何单据：计划已更新，勾选的 {{ticked}} 条建议中有 {{count}} 条已不在计划中。请重新查看列表。' },
      to_make: { message: '{{item}}（{{day}}）需要生产，不需要订购。' },
      to_order: { message: '{{item}}（{{day}}）需要订购，不需要生产。' },
      not_by_need: { message: '{{item}} 已不再按需求计划。' },
      item_inactive: { message: '{{item}} 已停用。' },
      no_main_warehouse: NO_MAIN_WAREHOUSE,
      not_a_place: { message: '计划已不再为 {{warehouse}} 提出建议。' },
      no_supplier: { message: '{{item}} 没有启用的首选供应商。请选择供应商，或为该物料设置首选供应商。' },
      supplier_inactive: { message: '{{supplier}} 已停用。请选择其他供应商。' },
      no_bill: { message: '{{item}} 没有启用的物料清单。' },
      earlier_first: { message: '{{item}}（{{day}}）：{{item}} 在 {{warehouse}} 还有更早的建议没有处理。请一并勾选。' },
      changed: { message: '{{item}}（{{day}}）：计划计算之后，已有人订购或生产，或者需求减少了。请点击“重新计算”。' },
      too_many_changed: { message: '{{item}}（{{day}}）：计划计算之后，超过 50 种物料有变化。请点击“重新计算”。' },
      more: MORE,
    },
  },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: object }>;
