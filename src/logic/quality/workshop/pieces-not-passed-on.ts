import type { Ctx } from '../../context.js';
import { titleOf, type Operation } from '../../production/work-orders.js';
import { whole } from '../../quantities.js';
import type { Finding } from '../../refusals.js';

const LIST = { limit: 11 } as const;
const listed = (numbers: (string | null)[]) => [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ');

/**
 * The good pieces of operations that are not passed on, because they wait for their inspection or are held: rules 210 and 211 of docs/stages/06-quality/design.md. For each of
 * these operations that has such pieces, how many and on which inspections and holds: the reasons `to_inspect` and `held` of a refusal. Call it while the order is held, because
 * then nobody changes them. `inWords` writes a whole number of pieces as a text.
 */
export const piecesNotPassedOn = async (ctx: Ctx, operations: Operation[], inWords: (count: number) => string): Promise<Finding[]> => {
  const found: Finding[] = [];
  for (const operation of operations) {
    const [waiting, held] = [whole(operation.to_inspect_quantity || 0), whole(operation.held_quantity || 0)];
    const at = { operation: titleOf(operation) };
    if (waiting) {
      const inspections = await ctx.api.object('erp_inspection').find({
        where: { operation: operation.id, status: { $in: ['open', 'in_progress'] } }, orderBy: [{ field: 'inspection_number', order: 'asc' }], fields: ['id', 'inspection_number'], ...LIST,
      });
      found.push({ reason: 'to_inspect', params: { ...at, quantity: inWords(waiting), inspections: listed(inspections.map(({ inspection_number }) => inspection_number)) } });
    }
    if (held) {
      const holds = await ctx.api.object('erp_hold').find({ where: { operation: operation.id, status: 'open' }, orderBy: [{ field: 'hold_number', order: 'asc' }], fields: ['id', 'hold_number'], ...LIST });
      found.push({ reason: 'held', params: { ...at, quantity: inWords(held), holds: listed(holds.map(({ hold_number }) => hold_number)) } });
    }
  }
  return found;
};
