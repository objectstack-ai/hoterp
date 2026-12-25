import type { WORKSHOP_REFUSALS as ENGLISH } from '../../posting/workshop-refusals.js';
import { MORE } from './order-refusals.js';

/** The refusals of `src/posting/workshop-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with those of the other stages. */
export const WORKSHOP_REFUSALS = {
  INSPECTION_PLAN_OF_OPERATIONS: {
    message: '{{plan}} 没有变化。',
    reasons: {
      bills: { message: '{{plan}} 不能停用，因为以下物料清单的工序按它检验：{{bills}}。草稿请先取消检验方案，其他的请启用一个不含它的新版本。' },
      orders: { message: '{{plan}} 不能停用，因为以下工单的工序按它检验：{{orders}}。请先将它们完工，或重新打开后取消检验方案。' },
      delete_bills: { message: '{{plan}} 不能删除，因为以下物料清单的工序使用它：{{bills}}。草稿请先取消检验方案；启用过的版本会保留它，请改为停用该方案。' },
      delete_orders: { message: '{{plan}} 不能删除，因为以下工单的工序使用它：{{orders}}。请改为停用该方案。' },
      more: MORE,
    },
  },
  PIECES_NOT_PASSED_ON: {
    message: '{{document}} 没有完工。',
    reasons: {
      to_inspect: { message: '{{operation}}：有 {{quantity}} 待检（{{inspections}}）。请先完成检验。' },
      held: { message: '{{operation}}：有 {{quantity}} 已扣留（{{holds}}）。请先由质量主管作出决定。' },
      more: MORE,
    },
  },
  DECISION_NOT_FOR_PIECES: {
    message: '{{hold}} 扣留的是工序中的产品，不在库存中，不能退回供应商。',
    reasons: { rework: { message: '{{hold}} 扣留的是工序中的产品。请在工序上修理，完成后点“重新检验”。' } },
  },
  DECISION_STAYS: {
    message: '只有报废工序中产品的决定可以撤回，其他决定不能撤回。',
    reasons: {
      document: { message: '这个决定已由 {{document}} 执行。请改为冲销它。' },
      taken_back: { message: '这个决定已经撤回。' },
    },
  },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: Record<string, { message: string }> }>;
