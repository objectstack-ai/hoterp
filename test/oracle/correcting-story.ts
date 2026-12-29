/** Random corrections: what `story.ts` tells of rules 408 to 410 when it is asked to with `corrections`. */
import { formatDecimal, parseDecimal } from './decimal';
import type { Answer, Day, Model } from './model';
import { savedAgain } from './money-story';
import type { PermissionSet } from './roles';
import type { AnyStep } from './story';

export type CorrectingWho = 'clerk' | 'manager' | 'accounts' | 'accounts manager';
export type CorrectingStep =
  /** *Correct*: `as` is the draft. Without a date, it is the one that the window proposes. The reversal is called `<document>, reversed for <as>`. */
  | { do: 'correct'; document: string; as: string; date?: Day; by: CorrectingWho }
  /** The draft is opened and a line saved with nothing changed. */
  | { do: 'save line anew'; draft: string; line: number }
  | { do: 'delete correction'; draft: string };
export const CORRECTING_STEPS = new Set<string>(['correct', 'save line anew', 'delete correction'] satisfies CorrectingStep['do'][]);

export function playCorrecting(model: Model, step: CorrectingStep): Answer {
  switch (step.do) {
    case 'correct': return model.correcting.correct(step.document, step.as, { date: step.date, by: [step.by] satisfies PermissionSet[] });
    case 'save line anew':
      model.correcting.saveAnew(step.draft, step.line);
      return { ok: true };
    case 'delete correction': return model.correcting.deleteDraft(step.draft);
  }
}

type What = 'movement' | 'document' | 'bill' | 'payment' | 'issue' | 'conversion';
interface One { id: string; status: string; date: Day; isReversal: boolean }
/** Documents that *Correct* is for, by their kind. */
export const correctable = (model: Model): Record<What, One[]> => {
  const plain = (all: { id: string; status: string; date: Day; reverses?: string | null }[]): One[] =>
    all.map(({ id, status, date, reverses }) => ({ id, status, date, isReversal: reverses != null }));
  return {
    movement: plain(model.movements().map((id) => model.movement(id))),
    document: plain(model.documents().map((id) => model.document(id))),
    bill: plain(model.money.bills().map((id) => model.money.showBill(id))),
    payment: plain(model.money.payments().map((id) => model.money.payment(id))),
    issue: plain(model.making.issues().map((id) => model.making.issue(id))),
    conversion: plain(model.converting.all().map((id) => model.converting.conversion(id)!)),
  };
};

/** What `story()` lends. */
export interface CorrectingTools {
  model: Model;
  tell: (step: AnyStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  on: (kind: 'dates in the past' | 'master data') => boolean;
  newId: (letter: string) => string;
  today: () => Day;
  addDays: (day: Day, days: number) => Day;
  unitsOf: (item: string) => Record<string, string>;
  /** The story keeps its own list of the movements that it may reverse. */
  wasCorrected: (movement: string) => void;
  wasPosted: (movement: string) => void;
}

const LETTERS: Record<What, string> = { movement: 'M', document: 'D', bill: 'N', payment: 'Y', issue: 'I', conversion: 'V' };
const lessOf = (value: string | number) => String(Math.max(1, Math.floor(Number(value) / 2)));

export function correctingTellers({ model, tell, between, chance, pick, slip, on, newId, today, addDays, unitsOf, wasCorrected, wasPosted }: CorrectingTools): [weight: number, teller: () => void][] {
  const isMoney = (what: What) => what === 'bill' || what === 'payment';
  const post = (what: What, id: string): Answer => {
    switch (what) {
      case 'movement': return tell({ do: 'post', movement: id, by: 'manager' });
      case 'document': return tell({ do: 'post document', document: id, by: 'manager' });
      case 'bill': return tell({ do: 'post money bill', bill: id, by: 'accounts manager' });
      case 'payment': return tell({ do: 'post payment', payment: id, by: 'accounts manager' });
      case 'issue': return tell({ do: 'post material issue', issue: id, by: 'manager' });
      case 'conversion': return tell({ do: 'post conversion', conversion: id, by: 'manager' });
    }
  };
  /** What was wrong: mostly a quantity, a price or an amount of the first line. */
  const mend = (what: What, id: string): void => {
    switch (what) {
      case 'movement': {
        const { reverses: _, status: _status, ...draft } = model.movement(id);
        const [first, ...rest] = draft.lines;
        return void tell({ do: 'save', movement: { ...draft, lines: [{ ...first, quantity: lessOf(first.quantity) }, ...rest] }, by: 'manager' });
      }
      case 'document': {
        const { kind, partner, warehouse, date, lines } = model.document(id);
        if (kind === 'return' || warehouse === undefined) return;
        const [first, ...rest] = lines;
        const again = [{ ...first, quantity: lessOf(first.quantity) }, ...rest];
        return void tell({ do: 'save document', document: { id, kind, partner, warehouse, date, lines: again }, by: 'manager' });
      }
      case 'bill': {
        const bill = savedAgain(model, id);
        const [first, ...rest] = bill.lines ?? [];
        if (first === undefined) return;
        if (bill.side === 'purchase') delete bill.paper;
        const change = first.price !== undefined && first.amount === undefined && chance(0.6) ? { price: lessOf(String(first.price)) } : first.quantity !== undefined ? { quantity: lessOf(first.quantity) } : {};
        return void tell({ do: 'save money bill', bill: { ...bill, lines: [{ ...first, ...change }, ...rest] }, by: 'accounts manager' });
      }
      case 'payment': {
        const { kind, partner, date, account, currency, amount, inAccount, reference, lines } = model.money.payment(id);
        const more = formatDecimal(parseDecimal(String(amount))! + parseDecimal(String(between(1, 90)))!);
        return void tell({
          do: 'save payment', payment: { id, kind, partner, date, account, currency, amount: more, inAccount: inAccount ?? undefined, reference: reference ?? undefined, lines }, by: 'accounts manager',
        });
      }
      case 'issue': {
        const { order, kind, warehouse, date, lines } = model.making.issue(id);
        const [first, ...rest] = lines;
        return void tell({ do: 'save material issue', issue: { id, order, kind, warehouse, date, lines: [{ ...first, quantity: lessOf(first.quantity) }, ...rest] }, by: 'manager' });
      }
      case 'conversion':
    }
  };
  /** The first line in another unit than its item's, for a draft of goods. */
  const lineInUnit = (what: What, id: string) => {
    const lines = what === 'movement' ? model.movement(id).lines.map((line, at) => ({ ...line, line: line.line ?? at + 1 })) : what === 'document' ? model.document(id).lines : [];
    return lines.find(({ item, unit }) => unit !== undefined && unitsOf(item)[unit] !== undefined);
  };
  /** Rule 408: the unit holds something else by now, so the line asks to be saved anew. Afterwards it holds what it held. */
  const changeUnit = (what: What, id: string) => {
    const line = lineInUnit(what, id);
    if (!line || !on('master data')) return false;
    const holds = unitsOf(line.item)[line.unit!];
    const other = String(Number(holds) * 2);
    if (!tell({ do: 'change unit', item: line.item, unit: line.unit!, holds: other }).ok) return false;
    const answer = post(what, id);
    if (!answer.ok && answer.rule === 408 && chance(0.6)) {
      tell({ do: 'save line anew', draft: id, line: line.line! });
      if (post(what, id).ok && what === 'movement') wasPosted(id);
    }
    tell({ do: 'change unit', item: line.item, unit: line.unit!, holds });
    return true;
  };

  const tellCorrection = () => {
    const all = correctable(model);
    const isGood = ({ status, isReversal }: One) => (status === 'posted' && !isReversal) || slip(0.02);
    const kinds = (Object.keys(all) as What[]).map((what) => ({ what, some: all[what].filter(isGood) })).filter(({ some }) => some.length > 0);
    if (kinds.length === 0) return;
    const { what, some } = pick(kinds);
    const { id, date } = pick(some);
    const as = newId(LETTERS[what]);
    const chosen = chance(0.7) ? undefined : slip(0.15) ? addDays(date, -1) : on('dates in the past') && chance(0.5) ? date : today();
    const by: CorrectingWho = isMoney(what) ? (slip(0.05) ? 'accounts' : 'accounts manager') : slip(0.05) ? 'clerk' : 'manager';
    if (!tell({ do: 'correct', document: id, as, ...(chosen === undefined ? {} : { date: chosen }), by }).ok) return;
    if (what === 'movement') wasCorrected(id);
    if (chance(0.1)) return void tell({ do: 'delete correction', draft: as });
    // Some drafts are left lying.
    if (chance(0.1)) return;
    if (chance(0.15) && changeUnit(what, as)) return;
    if (chance(0.6)) mend(what, as);
    const answer = post(what, as);
    if (answer.ok && what === 'movement') wasPosted(as);
    else if (!answer.ok && chance(0.5)) tell({ do: 'delete correction', draft: as });
  };
  const tellOldCorrection = () => {
    const waiting = model.correcting.notPosted();
    if (waiting.length === 0) return;
    const draft = pick(waiting);
    if (chance(0.3)) return void tell({ do: 'delete correction', draft });
    const all = correctable(model);
    const what = (Object.keys(all) as What[]).find((one) => all[one].some(({ id }) => id === draft))!;
    if (post(what, draft).ok && what === 'movement') wasPosted(draft);
  };
  return [[20, tellCorrection], [2, tellOldCorrection]];
}
