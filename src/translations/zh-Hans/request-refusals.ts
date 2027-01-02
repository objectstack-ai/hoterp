import type { REQUEST_REFUSALS as ENGLISH } from '../../posting/request-refusals.js';
import { MORE } from './order-refusals.js';

/** The refusals of `src/posting/request-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with the others. */
export const REQUEST_REFUSALS = {
  REQUEST_JUST_CHANGED: { message: '{{document}} 刚刚提交，你的修改没有保存。如需修改，请先撤回它。' },
  REQUEST_IS_DRAFT: { message: '{{document}} 还是草稿，申请人提交后才能处理。' },
  REQUEST_IS_SUBMITTED: {
    message: '{{document}} 已经提交。',
    reasons: { change: { message: '{{document}} 已提交。请先撤回，再修改或删除。' } },
  },
  REQUEST_IS_REJECTED: { message: '{{document}} 已被驳回，不能恢复。请新建一张采购申请。' },
  REQUEST_IS_CLOSED: { message: '{{document}} 已关闭，不能恢复。请新建一张采购申请。' },
  NOT_YOUR_REQUEST: { message: '{{document}} 是别人的采购申请，只有申请人可以提交、撤回、修改或删除它。' },

  REQUEST_WITHOUT_LINES: { message: '{{document}} 还没有明细。请先添加需要的物料，再提交。' },
  REQUEST_TOO_LONG: { message: '{{document}} 有 {{lines}} 行明细，一张采购申请最多 500 行。请把其余的放到另一张采购申请。' },
  REQUESTED_NOTHING: { message: '第 {{line}} 行没有数量。请填写大于零的数量，或删除这一行。' },
  REQUESTED_WAREHOUSE_INACTIVE: { message: '第 {{line}} 行：{{warehouse}} 已停用。请选择其他仓库。' },
  REQUESTED_FOR_ANOTHER_ITEM: { message: '第 {{line}} 行申请的是 {{item}}，但它对应的 {{order}} 第 {{order_line}} 行是 {{other_item}}。' },
  REQUEST_IS_ORDERED: {
    message: '{{order}} 已经从 {{document}} 订购，不能撤回。请先让采购取消该订单。',
    reasons: {
      reject: { message: '{{order}} 已经从 {{document}} 订购，不能驳回。请关闭它，尚未订购的部分就不再订购。' },
      item: { message: '{{order}} 已经从 {{document}} 第 {{line}} 行订购，它的物料和仓库不能再修改。' },
    },
  },
  REJECTED_WITHOUT_REASON: { message: '请说明为什么驳回 {{document}}，申请人会看到。' },
  UNIT_NOT_OF_REQUESTED: {
    message:
      '第 {{line}} 行的数量以 {{unit | unit}} 为单位，而 {{item}} 只有这些单位：{{units | unit}}。请指定其他物料，或者驳回或关闭 {{document}}，请申请人用正确的单位重新申请。',
  },
  REQUEST_NOT_OPEN: {
    message: '第 {{line}} 行：不能从 {{request}} 订购。请从这一行去掉该采购申请。',
    reasons: {
      draft: { message: '第 {{line}} 行：{{request}} 还是草稿，尚未提交。请从这一行去掉该采购申请，或等它提交后再订购。' },
      rejected: { message: '第 {{line}} 行：{{request}} 已被驳回。请从这一行去掉该采购申请，或请申请人重新申请。' },
      closed: { message: '第 {{line}} 行：{{request}} 已关闭，不再为它订购。请从这一行去掉该采购申请，或请申请人重新申请。' },
    },
  },
  ANOTHER_ITEM_REQUESTED: { message: '第 {{line}} 行订购的是 {{item}}，但它对应的 {{request}} 第 {{request_line}} 行申请的是 {{other_item}}。' },
  ORDERED_TWICE: {
    message: '没有确认。请减少数量，或从这一行去掉该采购申请。如果确实全部需要，请勾选“仍然确认”。',
    reasons: {
      ordered: { message: '{{request}} 第 {{request_line}} 行申请 {{requested}} {{item}}（{{unit | unit}}）。已经订购：{{orders}}。这张订单要订 {{quantity}}（第 {{lines}} 行）。' },
      with_drafts: { message: '{{request}} 第 {{request_line}} 行申请 {{requested}} {{item}}（{{unit | unit}}）。已经订购：{{orders}}。这张订单要订 {{quantity}}（第 {{lines}} 行）。这些草稿也要为它订购：{{drafts}}。' },
      more: MORE,
    },
  },
  NOTHING_TO_REQUEST: {
    message: '没有生成采购申请。',
    reasons: {
      planned: { message: '以下物料按需求计划，订购数量由计划给出：{{items}}。请查看“计划建议”的视图“采购建议”。' },
      not_low: { message: '库存不低，无需申请：{{items}}。' },
      drafts: { message: '这些草稿中已有 {{items}}：{{drafts}}。' },
      missing_planned: { message: '没有为 {{document}} 生成采购申请。{{items}} 按需求计划，订购数量由计划给出。请查看“计划建议”的视图“采购建议”。' },
      covered: { message: '这些草稿已经覆盖 {{document}} 缺少的货物：{{drafts}}。请下达、提交或确认它们。' },
      put_right: { message: '请先改好以下草稿的数量，按现在的数量不能下达、提交或确认：{{drafts}}。' },
      nothing_missing: { message: '{{document}} 不缺货：现有库存和在途数量已经足够。' },
    },
  },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: object }>;
