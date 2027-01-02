/** What must hold of the approval of documents after every step (docs/stages/07/design.md, part 7C, *For the test kit*), as checks on plain data. */
import { isDeepStrictEqual } from 'node:util';
import type { Version } from './document-approvals';
import type { Model } from './model';

export interface ApprovalBooks {
  documents: {
    id: string;
    /** Of the document itself. */
    status: string;
    approval: string | null;
    approved: { version: Version; by: string; byPressing: boolean;
      /** Whether *their own documents too* was on, and whoever approved was an approver of the row that counted. Left out, it is not looked at. */
      ownToo?: boolean;
      /** It did not count at a press after the document had gone on, and stays for its name only. */
      isSpent?: boolean;
    } | null;
    /** An approval that did not count at a press that asked, or before the document had ever gone on by it: the document has none since. Left out, it is not looked at whether one is missing. */
    isGone?: boolean;
    requests: { version: Version; outcome: string; by: string | null; /** Those of the row that counted who were active and held *Approver* when it was asked, and the switch then. */ approvers?: string[]; ownToo?: boolean }[];
  }[];
}

export const approvalBooksOf = (model: Model): ApprovalBooks => {
  const kinds: [ids: string[], statusOf: (id: string) => string][] = [
    [model.orders(), (id) => model.order(id).status], [model.requests(), (id) => model.request(id).status], [model.movements(), (id) => model.movement(id).status],
  ];
  const statuses = new Map(kinds.flatMap(([ids, statusOf]) => ids.map((id) => [id, statusOf(id)] as const)));
  return {
    documents: model.approval.documents().map((id) => {
      const { approved, isGone, requests } = model.approval.kept(id);
      return { id, status: statuses.get(id) ?? 'gone', approval: model.approval.of(id).approval, approved, isGone, requests };
    }),
  };
};

/** What does not hold, in words. */
export function brokenApprovals({ documents }: ApprovalBooks): string[] {
  return documents.flatMap(({ id, status, approval, approved, isGone, requests }) => {
    const found: string[] = [];
    const open = requests.filter(({ outcome }) => outcome === 'pending').length;
    if (status === 'gone') found.push(`${id} is deleted, and its approval is not`);
    if (approval === 'pending' && status !== 'draft') found.push(`${id} waits and is ${status}`);
    if (open !== (approval === 'pending' ? 1 : 0)) found.push(`${id} is ${approval} with ${open} open requests`);
    const last = requests.filter(({ outcome }) => outcome === 'approved').at(-1);
    if (approved === null ? last !== undefined && isGone === false : !approved.byPressing && !(last?.by === approved.by && isDeepStrictEqual(last.version, approved.version))) {
      found.push(`${id}: what was approved is not what was asked for`);
    }
    // Rule 345: what did not count is gone, and nothing says *approved* without an approval.
    if (approval === 'approved' && approved === null) found.push(`${id} says approved and has no approval`);
    if (isGone && approved !== null) found.push(`${id}: the approval by ${approved.by} did not count, and is there`);
    if (approved?.isSpent && approval === 'pending') found.push(`${id} asks anew, and the approval by ${approved.by} is still there`);
    // As things were when the button asked, whatever the switch and the rows say by now.
    if (approved && !approved.byPressing && approved.ownToo !== undefined && last?.approvers && last.ownToo !== undefined
      && approved.ownToo !== (last.ownToo && last.approvers.includes(approved.by))) found.push(`${id}: whether ${approved.by} may approve their own is not as it was when it was asked`);
    return found;
  });
}
