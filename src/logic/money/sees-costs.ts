import { callerMay, isByPerson, type LineHook } from '../context.js';
import { mayPressOn } from '../pressed.js';

/**
 * *Who may do what* of docs/stages/03/design.md: whoever creates or changes a supplier's bill or credit, or one of its lines, holds *Sees costs*. A hook does not get the capabilities of whoever saves, so
 * it asks as that person for a field that only holders of the capability may name. The platform refuses the question itself, whether there is a bill or not.
 */
export const seesCosts = async (ctx: LineHook) => {
  if (!isByPerson(ctx)) return;
  try {
    await ctx.api.object('erp_purchase_bill').findOne({ where: { id: '', for_who_sees_costs: true }, fields: ['id'] });
  } catch (error) {
    if ((error as { code?: string }).code !== 'PERMISSION_DENIED') throw error;
    throw { code: 'BILL_NEEDS_COSTS' };
  }
};
/** The same for a button that makes a draft of a supplier's bill or credit, after what the button asks for itself. */
export const mayEnterFor = (ctx: Parameters<typeof mayPressOn>[0], ticked: string[], capability: string) => {
  mayPressOn(ctx, ticked, capability);
  if (!callerMay(ctx, 'erp_see_costs')) throw { code: 'BILL_NEEDS_COSTS' };
};
