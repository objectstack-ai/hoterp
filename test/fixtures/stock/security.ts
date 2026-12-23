import { definePermissionSet } from '@objectstack/spec';

export const stockIssueCapability = {
  name: 'fix_issue_stock',
  label: 'Issue stock',
  description: 'May take goods out of stock.',
  scope: 'org' as const,
};

/** The role that does the work: reads stock and issues it, and writes neither object directly. */
export const stockClerk = definePermissionSet({
  name: 'fix_stock_clerk',
  label: 'Stock Clerk',
  description: 'Reads stock and issues it.',
  objects: {
    fix_item_stock: { allowRead: true },
    fix_stock_ledger: { allowRead: true },
  },
  systemPermissions: ['fix_issue_stock'],
});
