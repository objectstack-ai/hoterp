import type { ObjectTranslationData } from '@objectstack/spec/system';

/** What the approvals of docs/stages/07/design.md, part 7C, add to each of the four documents: the Chinese of `src/objects/approval-fields.ts`, `src/views/approval-views.ts` and `src/posting/approvals.ts`. */
export const approvalFields = {
  // A purchase request can be 已驳回 too, so the words say that they are about the approval.
  approval: { label: '审批', options: { pending: '等待审批', approved: '审批通过', rejected: '审批未通过', recalled: '审批已撤回' } },
  asked_of: { label: '审批人' },
  asked_by: { label: '提交审批的人' },
  asked_at: { label: '提交审批时间' },
  approved_by: { label: '批准人' },
  approved_at: { label: '批准时间' },
  asked_version: { label: '提交审批的内容' },
  approved_version: { label: '批准的内容' },
  to_go_on: { label: '已批准，待继续' },
  changed_by: { label: '修改人' },
} satisfies NonNullable<ObjectTranslationData['fields']>;
export const askedAlthough = {
  asked_although: { label: '已勾选“仍然确认”：同一采购申请的其他订单' },
  asked_although_drafts: { label: '已勾选“仍然确认”：同一采购申请的草稿' },
};
export const wentOnField = { went_on_version: { label: '上次生效的内容' } };

export const approvalSection = { approval: { label: '审批' } };
export const approvalViews = { waiting_for_approval: { label: '等待审批' }, approved_to_go_on: { label: '已批准，待继续' } };

/** What an asking button answers when somebody was asked. `number` is the field with the number of the document. */
export const asked = (number: string, button: string) => ({
  asked: `{{ record.${number} }} 正在等待 {{ result.people }} 审批。批准后，请再按一次“${button}”。`,
  asked_again_writer: `{{ result.person }} 的批准不算数，因为 {{ record.${number} }} 是他们编写或提交审批的。现在等待 {{ result.people }} 审批。`,
  asked_again_no_approver: `{{ result.person }} 的批准不算数，因为他们没有“审批人”岗位。现在 {{ record.${number} }} 等待 {{ result.people }} 审批。`,
  asked_again_handed_on: `{{ result.person }} 的批准不算数，因为转交审批的 {{ result.by }} 编写了 {{ record.${number} }} 或提交了审批。现在等待 {{ result.people }} 审批。`,
  asked_who_cannot: `{{ record.${number} }} 正在等待 {{ result.people }} 审批。{{ result.person }} 没有“审批人”岗位，他们的答复不算数。请让他们把审批转交给有这个岗位的人。`,
});

/** What the window of an asking button names, as the page had it. The first of the two takes the name of its field. */
export const shownOnPage = { updated_at: { label: '最后修改时间', helpText: '页面上显示的是当时的内容。' } };
export const shownOfOrder = { total_with_tax: { helpText: '币种：{{ record.currency }}。' }, ...shownOnPage };

/** What Confirm of an order says to an approver who approved it by pressing. */
export const approvedByPressing = { approved: '你已批准 {{ record.order_number }}，含税合计 {{ result.total }}，订单已确认。' };
export const approvedLines = (number: string, done: string) => `你已批准 {{ record.${number} }}，共 {{ result.lines }} 行，单据已${done}。`;

/** The flow of one kind of document. */
export const approvalFlow = (document: string) => ({
  label: `${document}审批`,
  approvals: { decide: { label: '审批' } },
  nodes: { start: { label: '提交了审批' }, answer: { label: '谁批准了' }, keep: { label: '记录批准的内容' }, end: { label: '结束' } },
});
