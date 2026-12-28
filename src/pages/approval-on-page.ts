/**
 * What the page of an order, a purchase request and a stock movement says about its approval (docs/stages/07/design.md, part 7C, *Screens*): above everything else, who is asked and since when.
 * Both take no room on a document that nobody was ever asked about.
 */
export const WAITS_FOR_APPROVAL = {
  type: 'record:alert' as const,
  properties: {
    severity: 'info' as const,
    title: { en: 'Waiting for approval', 'zh-Hans': '正在等待审批' },
    body: {
      en: 'Nothing can be changed until somebody has answered. Whoever asked can stop asking, in the inbox of approvals. When they are away, an administrator of the organization can do it.',
      'zh-Hans': '在有人答复之前，不能修改这张单据。提交审批的人可以在审批收件箱里撤回；如果他们不在，组织的管理员可以撤回。',
    },
    visible: "record.approval == 'pending'",
  },
};
export const APPROVAL = {
  type: 'record:details' as const,
  visibleWhen: 'record.approval != null || record.approved_by != null',
  properties: { sections: [{ group: 'approval' }] },
};
