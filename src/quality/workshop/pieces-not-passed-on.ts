import type { Finding } from '../../posting/refusals.js';
import type { Operation } from '../../production/work-orders.js';

/**
 * The good pieces of operations that are not passed on, because they wait for their inspection or are held: rules 210 and 211 of docs/stages/06-quality/design.md. The source text
 * goes behind the posting routine and `WORK_ORDER_BUTTONS` or whatever else has `titleOf`. ⛔ Never copy it by hand.
 */
export interface PiecesNotPassedOn {
  /**
   * For each of these operations that has such pieces, how many and on which inspections and holds: the reasons `to_inspect` and `held` of a refusal. Call it while the order is
   * held, because then nobody changes them. `inWords` writes a whole number of pieces as a text.
   */
  piecesNotPassedOn(operations: Operation[], inWords: (count: number) => string): Promise<Finding[]>;
}

export const PIECES_NOT_PASSED_ON = `
const piecesNotPassedOn = async (operations, inWords) => {
  const found = [];
  const numbersOf = async (object, number, where) => {
    const rows = await ctx.api.object(object).find({ where, orderBy: [{ field: number, order: 'asc' }], fields: ['id', number], limit: 11 });
    return [...rows.slice(0, 10).map((row) => row[number]), ...(rows.length > 10 ? ['…'] : [])].join(', ');
  };
  for (const operation of operations) {
    const [waiting, held] = [whole(operation.to_inspect_quantity || 0), whole(operation.held_quantity || 0)];
    const at = { operation: titleOf(operation) };
    if (waiting) {
      const inspections = await numbersOf('erp_inspection', 'inspection_number', { operation: operation.id, status: { $in: ['open', 'in_progress'] } });
      found.push({ reason: 'to_inspect', params: { ...at, quantity: inWords(waiting), inspections } });
    }
    if (held) found.push({ reason: 'held', params: { ...at, quantity: inWords(held), holds: await numbersOf('erp_hold', 'hold_number', { operation: operation.id, status: 'open' }) } });
  }
  return found;
};
`;
