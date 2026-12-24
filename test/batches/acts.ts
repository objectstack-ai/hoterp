import { FillInBatches } from '../../src/actions/fill-in-batches.action';
import { refusedWith, type Acts } from '../movements/storyteller';
import { fillingIn } from './filling-in';

/** Fill in batches, as the step of a random story. Not in filling-in.ts, which the browser tests use without vitest. */
export const fillBatches: Acts['fill batches'] = async ({ movement, by }, { room, documents }) =>
  refusedWith(await fillingIn(room).fill(documents.get(movement)!.id, by), Object.keys(FillInBatches.refusals!));
