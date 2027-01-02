import type { HookContext } from '@objectstack/spec/data';

type Documents = 'erp_sales_order' | 'erp_purchase_order' | 'erp_purchase_request' | 'erp_stock_movement';

/** The provenance of a write says whether an AI agent made it for the person whose rights it has: the assistant of the platform, or a program that is connected over MCP. */
export const approvedByPressing = async (ctx: HookContext<Documents, 'beforeUpdate'>) => {
  if (ctx.provenance?.performedByAgentId || ctx.provenance?.performedByClientId) throw { code: 'APPROVED_BY_AN_AGENT' };
};
