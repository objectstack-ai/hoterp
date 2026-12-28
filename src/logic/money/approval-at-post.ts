import { rowsOf, type Ctx, type Row } from '../context.js';
import { refuseAll } from '../refusals.js';
import { missing, stateOf, type Asked } from './approval.js';

/** For Post, after everything else is checked: refuses what nobody has approved, or was approved for less (rule 95 of docs/stages/03/design.md). Answers what the posted document says of it. */
export const approvalAtPost = (document: Row, number: string, asked: Asked) => {
  const found = missing(document, asked);
  if (found.length) refuseAll('APPROVAL_NEEDED', found, { document: number }, null);
  return stateOf(document, asked);
};

/**
 * Posts, and when that is refused for want of an approval, the draft says so from then on: lists show it, and *Approve* is on its page. What it said before may be older than an amount in Settings.
 */
export const sayNeeded = async <T>(ctx: Ctx, object: string, id: string, post: () => Promise<T>): Promise<T> => {
  try {
    return await post();
  } catch (thrown) {
    const error = thrown as { code?: string; message?: string } | undefined;
    if (/APPROVAL_NEEDED/.test(String(error?.code ?? '') + String(error?.message ?? ''))) {
      const { approval = null } = (await rowsOf(ctx, object).findOne({ where: { id } })) ?? {};
      // Unless somebody has saved or approved it meanwhile.
      if (approval !== 'needed') await rowsOf(ctx, object).update({ approval: 'needed' }, { multi: true, where: { id, status: 'draft', approval } });
    }
    throw thrown;
  }
};
