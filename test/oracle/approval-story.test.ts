import { describe, expect, it } from 'vitest';
import { approvalBooksOf, brokenApprovals, type ApprovalBooks } from './approval-holds';
import { approvalCompany, approvalStory, playApproval, type ApprovalStep } from './approval-story';
import type { Answer, Colleague, Model } from './model';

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

  it('nobody is asked who presses, or wrote it while *their own documents too* is off', () => {
    for (const seed of SEEDS) retell(seed, (model, step, answer) => {
      if (!answer.ok || !answer.asked || !('id' in step)) return;
      expect(answer.asked).not.toContain(step.who);
      const { writers } = model.approval.of(step.id);
      const rows = model.approval.rules().filter(({ active, kind }) => active && kindsOf(step.id).includes(kind));
      for (const who of answer.asked) {
        expect(rows.some(({ approvers }) => approvers.includes(who)), `${who} of ${step.id}`).toBe(true);
        if (writers.includes(who)) expect(model.approval.settings().ownToo, `${who} of ${step.id}`).toBe(true);
      }
    });
  });

  it('stop asking is for whoever asked, whoever may change the document and an administrator, and nothing else changes by it', () => {
    let was = { askedBy: null as string | null, writers: [] as string[], waits: false };
    for (const seed of SEEDS) {
      const administrators = new Set<string>();
      retell(seed, (model, step, answer) => {
        if (step.do === 'save colleague') administrators[step.colleague.administrator && step.colleague.active !== false ? 'add' : 'delete'](step.colleague.who);
        if (step.do !== 'stop asking') return;
        // Everybody of a story writes orders and movements. A request is changed by whoever wrote it first.
        const may = was.waits && (step.who === was.askedBy || administrators.has(step.who) || step.id[0] !== 'R' || step.who === was.writers[0]);
        expect(answer.ok, JSON.stringify([seed, step, was])).toBe(may);
        expect(model.approval.of(step.id)).toMatchObject({ writers: was.writers, approval: may ? 'withdrawn' : 'pending' });
      }, (model, step) => {
        if (step.do !== 'stop asking') return;
        const { askedBy, writers, approval } = model.approval.of(step.id);
        was = { askedBy, writers, waits: approval === 'pending' };
      });
    }
  });

  it('hand on moves one place: of somebody else who is asked, or their own', () => {
    let askedOf: string[] = [];
    for (const seed of SEEDS) retell(seed, (model, step, answer) => {
      if (step.do !== 'hand on') return;
      const whose = step.of ?? step.who;
      expect(step.of).not.toBe(step.who);
      expect(askedOf).toContain(whose);
      const after = answer.ok ? askedOf.map((one) => (one === whose ? step.to : one)) : askedOf;
      expect(model.approval.of(step.id).askedOf, JSON.stringify([seed, step])).toEqual([...new Set(after)]);
      if (step.of && step.who !== 'ADA') expect(answer.ok).toBe(false);
    }, (model, step) => {
      if (step.do === 'hand on') askedOf = model.approval.of(step.id).askedOf;
    });
  });

  it('what an approval keeps of the switch stays as it was', () => {
    const isOwn = (model: Model, id: string) => model.approval.kept(id).approved?.ownToo;
    for (const seed of SEEDS) {
      let was = new Map<string, boolean | undefined>();
      retell(seed, (model, step, answer) => {
        if (step.do === 'save settings') expect(model.approval.settings()).toEqual({ ownToo: step.ownToo });
        for (const id of model.approval.documents()) {
          const isMade = 'id' in step && step.id === id && answer.ok && (step.do === 'approve' || answer.byPressing);
          // What did not count at a press is gone, or stays as it was.
          if (!isMade && model.approval.kept(id).isGone) expect(isOwn(model, id)).toBeUndefined();
          else if (!isMade) expect(isOwn(model, id), JSON.stringify([seed, step, id])).toBe(was.get(id));
          else if (answer.byPressing) expect(isOwn(model, id)).toBe(model.approval.settings().ownToo);
        }
      }, (model) => {
        was = new Map(model.approval.documents().map((id) => [id, isOwn(model, id)]));
      });
    }
  });

  it('an approval that does not count at a press never counts again once the press goes through, and its name stays only where the document has gone on', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const people = new Map<string, Colleague>();
      /** Documents that have gone on since their approval was given. */
      const gone = new Set<string>();
      let was: { counts: boolean; kept: ReturnType<Model['approval']['kept']>; approval: string | null } | null = null;
      retell(seed, (model, step, answer) => {
        if (step.do === 'save colleague') people.set(step.colleague.who, step.colleague);
        const isOn = isButton(step) && 'id' in step && answer.ok && !answer.asked;
        const hadGoneOn = 'id' in step && gone.has(step.id);
        if (isOn) gone.add(step.id);
        if (step.do === 'approve' && answer.ok) gone.delete(step.id);
        if (!was || !('id' in step) || !model.approval.documents().includes(step.id)) return;
        const [now, { approval }, told] = [model.approval.kept(step.id), model.approval.of(step.id), JSON.stringify([seed, step, answer])];
        if (!answer.ok) return expect([now, approval], told).toEqual([was.kept, was.approval]);
        if (answer.byPressing) expect(now.approved, told).toMatchObject({ by: step.who, byPressing: true });
        else expect(now.approved, told).toEqual(was.counts ? was.kept.approved : isOn && hadGoneOn ? { ...was.kept.approved, isSpent: true } : null);
        if (was.counts) return;
        if (answer.asked) expect(approval, told).toBe('pending');
        else if (hadGoneOn) expect(approval, told).toBe(was.approval);
        else expect([null, 'rejected', 'withdrawn'], told).toContain(approval);
        seen.add(answer.asked ? 'asked again' : `${answer.byPressing ? 'approved anew' : 'went on'}${hadGoneOn ? ', the name stays' : ''}`);
        if (was.kept.approved!.isSpent) seen.add(answer.asked ? 'asked after that' : 'went on after that');
      }, (model, step) => {
        was = null;
        if (!isButton(step) || !('id' in step) || !model.approval.documents().includes(step.id)) return;
        const kept = model.approval.kept(step.id);
        if (!kept.approved) return;
        // Rule 345 once more, from what the page and the settings say.
        const { by, byPressing, ownToo, isSpent } = kept.approved;
        const { writers, requests, approval } = model.approval.of(step.id);
        const { active = true, approver = false, administrator = false } = people.get(by)!;
        const wrote = writers.includes(by);
        const request = byPressing ? undefined : requests.filter(({ outcome }) => outcome === 'approved').at(-1);
        const isMoved = request?.handedOnBy.some((who) => who === request.askedBy || writers.includes(who)) ?? false;
        was = { kept, approval, counts: !isSpent && active && !isMoved && (wrote ? approver && ownToo! : approver || administrator) };
      });
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(['approved anew', 'asked again', 'went on', 'went on, the name stays', 'went on after that']));
  });

  it('are the same for the same seed', () => expect(approvalStory({ seed: 5 })).toEqual(approvalStory({ seed: 5 })));

  it('come to everything that the rules tell apart', () => {
    const seen = new Map<string, number>();
    const count = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
    const earlier = { approval: null as string | null, askedBy: null as string | null, isOwn: false, ownToo: false, askedOf: [] as string[] };
    for (const seed of SEEDS) retell(seed, (model, step, answer) => {
      if (step.do === 'stop asking') count(answer.ok ? (step.who === earlier.askedBy ? 'stopped by who asked' : 'stopped by somebody else') : 'not stopped');
      if (step.do === 'save settings') count(`turned ${step.ownToo ? 'on' : 'off'}`);
      if (!answer.ok) return count(answer.toRead ?? `refused by ${answer.rule}`);
      if (answer.asked) count(`${step.do} asks`);
      if (answer.notCounted) count(answer.notCounted.why);
      if (answer.notCounted?.why === 'handed on' && model.approval.settings().ownToo) count('handed on, the switch is on');
      if (answer.notCounted?.why === 'no approver' && 'id' in step && earlier.ownToo && earlier.isOwn) count(`no approver any more, their own${answer.notCounted.who === 'ADA' ? ', an administrator' : ''}`);
      if (step.do === 'hand on') count(step.of ? (earlier.askedOf.includes(step.who) ? 'moved beside their own place' : 'moved as administrator') : 'handed on their own place');
      if (!isButton(step) || !('id' in step) || answer.asked) return;
      const { byPressing, requests } = model.approval.of(step.id);
      if (byPressing) count('approved by pressing');
      if (earlier.isOwn) count(`their own goes on, the switch is ${model.approval.settings().ownToo ? 'on' : 'off'}`);
      if (requests.length > 0 && earlier.approval === 'rejected') count('goes on after a rejection');
      if (requests.length > 0 && earlier.approval === 'approved') count(`${step.do} after an approval`);
    }, (model, step) => {
      const of = 'id' in step && model.approval.documents().includes(step.id) ? model.approval.of(step.id) : null;
      Object.assign(earlier, { approval: of?.approval ?? null, askedBy: of?.askedBy ?? null, askedOf: of?.askedOf ?? [], ownToo: of !== null && 'id' in step && (model.approval.kept(step.id).approved?.ownToo ?? false), isOwn: of !== null && of.approval === 'approved' && of.writers.includes(of.approvedBy!) });
    });
    for (const what of ['refused by 341', 'refused by 344', 'refused by 345', 'confirm asks', 'submit asks', 'post asks', 'wrote it', 'no approver', 'inactive', 'handed on', 'just changed', 'not opened', 'approved by pressing', 'goes on after a rejection', 'confirm after an approval', 'submit after an approval', 'post after an approval',
      'turned on', 'turned off', 'stopped by who asked', 'stopped by somebody else', 'not stopped', 'their own goes on, the switch is on', 'their own goes on, the switch is off',
      'handed on, the switch is on', 'no approver any more, their own, an administrator', 'moved beside their own place', 'moved as administrator', 'handed on their own place']) {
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
  it('one that waits and went on, one without a request or with two, and another version, or another switch', () => {
    expect(brokenApprovals(books)).toEqual([]);
    const waits = ({ approval }: { approval: string | null }) => approval === 'pending';
    spoilt(waits, (one) => (one.status = 'confirmed')).toBeGreaterThan(0);
    spoilt(waits, (one) => (one.requests.at(-1)!.outcome = 'withdrawn')).toBeGreaterThan(0);
    spoilt(waits, (one) => one.requests.push(one.requests.at(-1)!)).toBeGreaterThan(0);
    spoilt(({ approved }) => approved !== null && !approved.byPressing, (one) => Object.assign(one.approved!, { version: { ...one.approved!.version, lines: [] } })).toBeGreaterThan(0);
    spoilt(({ approved }) => approved !== null, (one) => (one.isGone = true)).toBeGreaterThan(0);
    spoilt(({ approved, approval }) => approved !== null && approval !== 'pending', (one) => {
      one.approval = 'pending';
      one.requests.push({ ...one.requests.at(-1)!, version: one.approved!.version, outcome: 'pending', by: null });
      one.status = 'draft';
      one.approved!.isSpent = true;
    }).toBe(1);
    spoilt(({ approved }) => approved !== null && !approved.byPressing, (one) => (one.approved = null)).toBeGreaterThan(0);
    spoilt(({ approval, approved }) => approval === 'approved' && approved !== null, (one) => Object.assign(one, { approved: null, isGone: true })).toBeGreaterThan(0);
    spoilt(({ approved }) => approved !== null && !approved.byPressing, (one) => (one.approved!.ownToo = !one.approved!.ownToo)).toBeGreaterThan(0);
  });
});
