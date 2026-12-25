/**
 * What the line of an order is found by where somebody picks it, on a delivery, a receipt or a purchase order: the number of the order, the code of the item and its name, as
 * they were when the order was last confirmed. A search reads only what the line itself stores, never its order or its item. Source text for Confirm, and for the hook that
 * writes it on a line that is saved as a confirmed one.
 */
export const SEARCH_TEXT = `
const searchTextOf = (order_number, { code, name }) => [order_number, code, name].join(' ');
`;
