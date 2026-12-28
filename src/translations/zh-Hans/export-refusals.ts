import type { EXPORT_REFUSALS as ENGLISH } from '../../posting/export-refusals.js';

/** The refusals of `src/posting/export-refusals.ts` in Simplified Chinese. */
export const EXPORT_REFUSALS = {
  EXPORT_BUSY: {
    message: '另一次财务导出正在生成或撤回，请过一分钟再试。',
    reasons: {
      making: { message: '{{export}} 还在生成，请等它完成后再试。' },
      stopped: { message: '{{export}} 还在生成：它出错中断了，HotERP 每分钟会自动重试。财务主管也可以撤回它。' },
      taking_back: { message: '{{export}} 还在撤回，请等它完成后再试。' },
    },
  },
  EXPORT_NOT_MADE: { message: '{{export}} 不能撤回：它已经撤回过了。' },
  EXPORT_NOT_NEWEST: { message: '只能撤回最新的一次导出，即 {{newest}}。请先撤回它，再撤回 {{export}}。' },
} satisfies Record<keyof typeof ENGLISH, unknown>;
