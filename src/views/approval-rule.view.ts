import { defineView } from '@objectstack/spec';

export const ApprovalRuleViews = defineView({
  list: {
    label: 'Approvals',
    type: 'grid',
    data: { provider: 'object', object: 'erp_approval_rule' },
    columns: [{ field: 'kind', link: true }, { field: 'above' }, { field: 'approvers' }, { field: 'active' }],
    sort: [{ field: 'above', order: 'asc' }],
    userActions: { editInline: false },
  },
});
