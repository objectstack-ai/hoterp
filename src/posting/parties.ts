import type { PURCHASE_ORDER, SALES_ORDER } from './drafts.js';

/**
 * For the hook of an order, on insert and update, after `draftOnly` and `keptOnOrder`: what comes from the customer or the supplier.
 * **Card 4 (#89) writes it.** The order as it will be is `{ ...before, ...ctx.input }`.
 *
 * - **Currency**, when it is empty: that of the customer or supplier, or the organization's when they have none.
 * - **Delivery address** of a sales order, a text: name, address, contact person and phone of *Deliver To* (`customer_address`), or of the customer. It is
 *   filled when it is empty, and again when the customer or *Deliver To* changes and no new text comes with that. Only the text counts afterwards.
 * - ***Deliver To*** is emptied when the customer changes, unless one of the new customer comes with it.
 *
 * - ***Deliver To*** is an address of the customer. One of another customer is refused: the form does not offer it, but an import and the API could name it.
 *
 * A Copy brings its currency and address along, and what an action writes is left as it is.
 */
export const partyOnOrder = ({ object }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => `
      // Still to come, by card 4: what ${object} takes from its customer or supplier.
`;
