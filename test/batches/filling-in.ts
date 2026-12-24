import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import type { Stockroom } from '../movements/stockroom';

/** Presses Fill in Batches, and reads the lines of a movement as `[number, batch, quantity, unit]`. */
export const fillingIn = (room: Stockroom) => ({
  fill: (movement: string, by: Role | User = 'clerk') =>
    room.call(by, 'POST', `/actions/erp_stock_movement/erp_fill_in_batches/${movement}`, { params: {} }),
  async linesOf(stock_movement: string) {
    return (await room.rows('erp_stock_movement_line', { stock_movement }))
      .sort((a, b) => a.line_number - b.line_number)
      .map((line): [number, string | null, number, string] => [Number(line.line_number), room.codeOf(line.batch), Number(line.quantity), line.unit]);
  },
});
