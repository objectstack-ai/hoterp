import { describe, expect, it } from 'vitest';
import { approvalBooksOf, brokenApprovals, type ApprovalBooks } from './approval-holds';
import { approvalCompany, approvalStory, playApproval, type ApprovalStep } from './approval-story';
import type { Answer, Model } from './model';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const retell = (seed: number, look: (model: Model, step: ApprovalStep, answer: Answer) => void = () => {}, before: (model: Model, step: ApprovalStep) => void = () => {}) => {
  const model = approvalCompany();
  for (const step of approvalStory({ seed })) {
    before(model, step);
    look(model, step, playApproval(model, step));
  }
  return model;
};
const kindsOf = (id: string) => ({ P: ['purchase order'], S: ['sales order'], R: ['purchase request'], M: ['issue', 'transfer'] })[id[0]]!;
const isButton = (step: ApprovalStep) => step.do === 'confirm' || step.do === 'submit' || step.do === 'post';

describe('random approvals', () => {
  it.each(SEEDS)('hold together after every step, seed %i', (seed) => {
    retell(seed, (model, step, answer) => expect(brokenApprovals(approvalBooksOf(model)), JSON.stringify([step, answer])).toEqual([]));
  });

  it('a button that asks leaves the document, the stock and the reservations as they were', () => {
    const seen = (model: Model, id: string) => JSON.stringify([model.balances(), model.orders().map((one) => model.order(one)), id[0] === 'M' ? model.movement(id) : id[0] === 'R' ? model.request(id) : null]);
    for (const seed of SEEDS.slice(0, 15)) {
      let was = '';
      retell(seed, (model, step, answer) => {
        if (isButton(step) && 'id' in step && (!answer.ok || answer.asked)) expect(seen(model, step.id), JSON.stringify([step, answer])).toBe(was);
      }, (model, step) => {
        if (isButton(step) && 'id' in step) was = seen(model, step.id);
      });
    }
  });

  it('nobody is asked who presses, or wrote it where the row does not say so', () => {
    for (const seed of SEEDS) retell(seed, (model, step, answer) => {
      if (!answer.ok || !answer.asked || !('id' in step)) return;
      expect(answer.asked).not.toContain(step.who);
      const { writers } = model.approval.of(step.id);
      const rows = model.approval.rules().filter(({ active, ownToo, kind }) => active && ownToo && kindsOf(step.id).includes(kind));
      for (const who of answer.asked) if (writers.includes(who)) expect(rows.some(({ approvers }) => approvers.includes(who)), `${who} of ${step.id}`).toBe(true);
    });
  });

  it('are the same for the same seed', () => expect(approvalStory({ seed: 5 })).toEqual(approvalStory({ seed: 5 })));

  it('come to everything that the rules tell apart', () => {
    const seen = new Map<string, number>();
    const count = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
    const earlier = { requests: 0, approval: null as string | null };
    for (const seed of SEEDS) retell(seed, (model, step, answer) => {
      if (!answer.ok) return count(answer.toRead ?? `refused by ${answer.rule}`);
      if (answer.asked) count(`${step.do} asks`);
      if (answer.notCounted) count(answer.notCounted.why);
      if (!isButton(step) || !('id' in step) || answer.asked) return;
      const { byPressing, requests } = model.approval.of(step.id);
      if (byPressing) count('approved by pressing');
      if (requests.length > 0 && earlier.approval === 'rejected') count('goes on after a rejection');
      if (requests.length > 0 && earlier.approval === 'approved') count(`${step.do} after an approval`);
    }, (model, step) => {
      earlier.approval = 'id' in step && model.approval.documents().includes(step.id) ? model.approval.of(step.id).approval : null;
    });
    for (const what of ['refused by 341', 'refused by 344', 'refused by 345', 'confirm asks', 'submit asks', 'post asks', 'wrote it', 'no approver', 'inactive', 'handed on', 'just changed', 'not opened', 'approved by pressing', 'goes on after a rejection', 'confirm after an approval', 'submit after an approval', 'post after an approval']) {
      expect(seen.get(what) ?? 0, `${what}: ${JSON.stringify([...seen])}`).toBeGreaterThan(0);
    }
  });
});

describe('the checks notice', () => {
  // The first story that ends with a document that waits.
  const books = SEEDS.map((seed) => () => approvalBooksOf(retell(seed))).reduce<ApprovalBooks | null>((found, told) => (found?.documents.some(({ approval }) => approval === 'pending') ? found : told()), null)!;
  const spoilt = (find: (one: ApprovalBooks['documents'][number]) => boolean, edit: (one: ApprovalBooks['documents'][number]) => void) => {
    const wrong = structuredClone(books);
    const one = wrong.documents.find(find)!;
    edit(one);
    return expect(brokenApprovals(wrong).length);
  };
  it('one that waits and went on, one without a request or with two, and another version', () => {
    expect(brokenApprovals(books)).toEqual([]);
    const waits = ({ approval }: { approval: string | null }) => approval === 'pending';
    spoilt(waits, (one) => (one.status = 'confirmed')).toBeGreaterThan(0);
    spoilt(waits, (one) => (one.requests.at(-1)!.outcome = 'withdrawn')).toBeGreaterThan(0);
    spoilt(waits, (one) => one.requests.push(one.requests.at(-1)!)).toBeGreaterThan(0);
    spoilt(({ approved }) => approved !== null && !approved.byPressing, (one) => Object.assign(one.approved!, { version: { ...one.approved!.version, lines: [] } })).toBeGreaterThan(0);
  });
});
