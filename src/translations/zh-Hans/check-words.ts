import type { KINDS } from '../../objects/kept-numbers.js';

/** The numbers that the app keeps, as `KINDS` of src/objects/kept-numbers.ts has them. */
export const KEPT: Record<(typeof KINDS)[number]['value'], string> = {
  on_hand: '现有库存', waiting: '待检', held: '扣留', delivered: '已发货或已收货', returned: '已退回', to_replace: '待补货', taken: '框架订单已取用', billed: '已开账单',
  open_amount: '未结金额', paid: '已付', credited: '已贷记', written_off: '已冲减', cost_quantity: '成本中的数量', cost_value: '成本中的金额', document_line: '单据明细行',
};
export const CLOSED_ANYWAY = '只有关账因差异、更正单没有过账或没有完成核对而被拒绝时才勾选。系统会记录你仍然关了账。';
/** The fields of both closings that say what they were made over. */
export const PASSED_OVER = {
  closed_anyway: { label: '仍然关账', help: CLOSED_ANYWAY },
  open_differences: { label: '未处理的差异', help: '关账时，有多少个数字与台账不一致。' },
  open_corrections: { label: '未过账的更正单', help: '关账时，有多少张更正单还没有过账。' },
  not_checked: { label: '未核对', help: '最近一次核对失败或没有结束，所以当时无法确认。' },
};
