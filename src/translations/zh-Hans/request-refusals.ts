import type { REQUEST_REFUSALS as ENGLISH } from '../../posting/request-refusals.js';

/** The refusals of `src/posting/request-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with the others. */
export const REQUEST_REFUSALS = {
  REQUEST_JUST_CHANGED: { message: '{{document}} 刚刚已提交，你的修改没有保存。如需修改，请先撤回它。' },
  REQUEST_IS_DRAFT: { message: '{{document}} 还是草稿，尚未提交。' },
  REQUEST_IS_SUBMITTED: {
    message: '{{document}} 已经提交。',
    reasons: { change: { message: '{{document}} 已提交。请先撤回，再修改或删除。' } },
  },
  REQUEST_IS_REJECTED: { message: '{{document}} 已被驳回，不能恢复。请新建一张采购申请。' },
  REQUEST_IS_CLOSED: { message: '{{document}} 已关闭，不能恢复。请新建一张采购申请。' },
  NOT_YOUR_REQUEST: { message: '{{document}} 是别人的采购申请，只有申请人可以提交、撤回、修改或删除它。' },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: object }>;
