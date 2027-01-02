import type { CHECK_REFUSALS as ENGLISH } from '../../posting/check-refusals.js';

import { MORE } from './order-refusals.js';

/** What stands in the way of both closings. */
export const BEFORE_CLOSING = {
  check_waits: { message: '正在核对系统保存的数字与台账。请过几分钟再试。' },
  check_failed: { message: '最近一次核对失败了，无法确认系统保存的数字与台账是否一致。请找负责系统的人处理，或勾选“仍然关账”。' },
  check_late: { message: '核对一直没有结束。请找负责系统的人确认计划任务是否已开启，或勾选“仍然关账”。' },
  differences: { message: '有 {{count}} 个数字与台账不一致。请先查看“差异”列表，或勾选“仍然关账”。' },
  corrections: { message: '这些更正单还没有过账：{{documents}}。被它们取代的单据已经冲销。请先过账，或勾选“仍然关账”。' },
};
/** The refusals of `src/posting/check-refusals.ts` in Simplified Chinese. */
export const CHECK_REFUSALS = {
  STOCK_NOT_CLOSED: {
    message: '库存没有关账。',
    reasons: {
      check_first: { message: '最近 24 小时内没有核对过系统保存的数字与台账。请点击“立即核对”，几分钟后再关账。' },
      ...BEFORE_CLOSING,
      more: MORE,
    },
  },
  REBUILD_NOTE_MISSING: { message: '请先填写备注：你核对了什么，为什么账是对的。' },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: Record<string, { message: string }> }>;
