import type { PURCHASE_ORDER, SALES_ORDER } from './drafts.js';

/**
 * Rule 31 of docs/stages/02/design.md: what stays on an order that was confirmed before and is a draft again. Source texts for the hooks of orders and
 * their lines. What was there is in `before`. **Card 5 (#90) writes them.** What Confirm checks of the rule belongs into its own body.
 */

/**
 * For the hook of an order, after `draftOnly`: customer or supplier and currency stay once it was confirmed (ORDER_KEEPS_PARTY). An order that was
 * confirmed once is not deleted: other documents may name it, and its number stands for something. That holds for people.
 */
export const keptOnOrder = ({ object, number }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => `
      if (ctx.event === 'beforeDelete' && ctx.user && !ctx.session?.isSystem && before.first_confirmed_at)
        throw { code: 'ORDER_WAS_CONFIRMED', params: { document: before.${number} } };
      // Still to come, by card 5: ORDER_KEEPS_PARTY of ${object}.
`;

/**
 * For the hook of an order's line, after `itemOfLine`, so that an emptied warehouse is the order's by then: item and warehouse of a line that was
 * confirmed stay (LINE_KEEPS_ITEM), and a line that a receipt or delivery names is not deleted (LINE_IS_NAMED). The lines of purchase orders that were
 * for a deleted sales order line lose the link, written here as the system: whoever deletes it may not change a purchase order
 * (docs/stages/02/trials.md).
 */
export const keptOnLine = ({ object }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => `
      // Still to come, by card 5: rule 31 for the lines of ${object}.
`;
