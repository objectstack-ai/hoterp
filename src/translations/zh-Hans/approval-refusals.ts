import type { APPROVAL_REFUSALS as ENGLISH } from '../../posting/approval-refusals.js';

/** The refusals of `src/posting/approval-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with the others. */
export const APPROVAL_REFUSALS = {
  APPROVERS_MISSING: { message: '请至少选择一位审批人。' },
  NOT_AN_APPROVER: {
    message: '这里选的人都不能审批。请先给 {{people}} 分配“审批人”岗位。',
    reasons: {
      inactive: { message: '{{people}} 的账号已停用，不能审批。请选择其他人。' },
      position: { message: '{{people}} 还不能审批。请先给他们分配“审批人”岗位，或选择其他人。' },
    },
  },
  APPROVAL_ROW_TAKEN: { message: '这种单据已有一条相同金额的启用规则。请修改那一条，或填写其他金额。' },
  NO_AMOUNT_FOR_KIND: { message: '采购申请、出库和调拨没有价格，因此每一张都要审批。请把“超过”设为零。' },

  WAITS_FOR_APPROVAL: { message: '{{document}} 正在等待 {{people}} 审批，暂时不能修改。提交审批的人和可以修改它的人可以点“撤回”。' },
  NO_OTHER_APPROVER: {
    message: '{{document}} 需要审批，但没有可以审批的人：制单人和提交审批的人不能审批自己的单据。请在“审批规则”中增加一位审批人。',
    reasons: { agent: { message: '{{document}} 需要你本人审批，助手不能代替你。请自己按下这个按钮。' } },
  },
  APPROVAL_NOT_STARTED: {
    message: '没能发起 {{document}} 的审批，单据保持原样。请再按一次；如果仍然不行，请告诉管理员。',
    reasons: { other: { message: '{{document}} 需要审批，但贵公司自己设置的审批已经在等 {{people}} 答复。等那边答复后，请再按一次。' } },
  },
  OPEN_TO_APPROVE: { message: '{{document}} 需要你审批。请打开它，看过内容后在那里按下这个按钮。' },
  APPROVED_BY_AN_AGENT: { message: '助手不能通过确认、提交或过账来批准单据。' },
} satisfies { [C in keyof typeof ENGLISH]: { message: string; reasons?: Record<string, { message: string }> } };
