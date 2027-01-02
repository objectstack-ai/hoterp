import type { Role } from '../fixtures/stock-company';

const STOCK: Role[] = ['clerk', 'manager'];
/** *Move* is for whoever works in the warehouse, and for whoever inspects or decides. */
const MOVES: Role[] = [...STOCK, 'inspector', 'qualityManager'];

/** Who may press which button of a shelf, and which other button came with shelves: the table *Who may do what* of part 7E of docs/stages/07/design.md. *What Lies Here* is for everybody who may read stock. */
export const PRESSED: Record<string, { on: string; may: Role[] | 'everybody' }> = {
  erp_fill_in_movement: { on: 'erp_stock_movement', may: STOCK },
  erp_put_away: { on: 'erp_stock_balance', may: STOCK },
  erp_what_lies_here: { on: 'erp_shelf', may: 'everybody' },
};
/** They are on an inspection and a hold, and are pressed with the buttons of these: test/quality/buttons.test.ts. */
export const MOVED = { erp_move_inspected_goods: { on: 'erp_inspection', may: MOVES }, erp_move_held_goods: { on: 'erp_hold', may: MOVES } };
export const LINKS = ['erp_print_shelf_label'];
export const SHELF_BUTTONS = [...Object.keys(PRESSED), ...LINKS];
