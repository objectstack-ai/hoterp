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
    } | null;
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
      const { approved, requests } = model.approval.kept(id);
      return { id, status: statuses.get(id) ?? 'gone', approval: model.approval.of(id).approval, approved, requests };
    }),
  };
};

/** What does not hold, in words. */
export function brokenApprovals({ documents }: ApprovalBooks): string[] {
  return documents.flatMap(({ id, status, approval, approved, requests }) => {
    const found: string[] = [];
    const open = requests.filter(({ outcome }) => outcome === 'pending').length;
    if (status === 'gone') found.push(`${id} is deleted, and its approval is not`);
    if (approval === 'pending' && status !== 'draft') found.push(`${id} waits and is ${status}`);
    if (open !== (approval === 'pending' ? 1 : 0)) found.push(`${id} is ${approval} with ${open} open requests`);
    const last = requests.filter(({ outcome }) => outcome === 'approved').at(-1);
    if (approved === null ? last !== undefined : !approved.byPressing && !(last?.by === approved.by && isDeepStrictEqual(last.version, approved.version))) {
      found.push(`${id}: what was approved is not what was asked for`);
    }
    // Rule 345: as things were when the button asked, whatever the switch and the rows say by now.
    if (approved && !approved.byPressing && approved.ownToo !== undefined && last?.approvers && last.ownToo !== undefined
      && approved.ownToo !== (last.ownToo && last.approvers.includes(approved.by))) found.push(`${id}: whether ${approved.by} may approve their own is not as it was when it was asked`);
    return found;
  });
}
