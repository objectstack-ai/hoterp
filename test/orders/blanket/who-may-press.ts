import type { Role } from '../../fixtures/stock-company';

/** Who may press which button of a blanket order: the table *Who may do what* of part 7B, docs/stages/07/design.md. `status` is the state in which the test presses it. */
export const PRESSED: Record<string, { on: string; status: 'draft' | 'confirmed'; may: Role }> = Object.fromEntries(
  ([['sales', 'sales'], ['purchase', 'purchasing']] as const).flatMap(([side, may]) => {
    const object = `erp_blanket_${side}_order`;
    return [
      ['confirm', 'draft'], ['reopen', 'confirmed'], ['close', 'confirmed'], ['cancel', 'confirmed'], ['call_off', 'confirmed'],
    ].map(([button, status]) => [`erp_${button}_blanket_${side}_order`, { on: object, status, may }]).concat([[`erp_call_off_blanket_${side}_order_lines`, { on: `${object}_line`, status: 'confirmed', may }]]);
  }),
);
/** A link to a page. Whoever may read the blanket order may print it, and the page shows them what they may read. */
export const PRINTED = ['erp_print_blanket_sales_order', 'erp_print_blanket_purchase_order'];
/** Windows for whoever may read the blanket order. */
export const WINDOWS = ['erp_what_has_come_of_blanket_sales_order', 'erp_what_has_come_of_blanket_purchase_order'];
export const BLANKET_BUTTONS = [...Object.keys(PRESSED), ...PRINTED, ...WINDOWS];
