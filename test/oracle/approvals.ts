/**
 * Money that goes out: rules 95 and 95a of docs/stages/03/design.md, written from the design alone. Which payments and which suppliers' bills wait for
 * the accounts manager, when an approval still holds, and which suppliers' payments are on hold. What it is worked out from is in `money.ts` and `bills.ts`. ⛔ A card that writes
 * posting code does not edit it.
 */
import { formatDecimal } from './decimal';
import type { MoneyData } from './money-data';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import { refuse, type Answer, type Day, type Decimal, type Done, type Stock } from './stock';
import type { Undo } from './undo';

/** The two amounts in Settings, in the company currency. `null` is empty: nobody has to approve. */
export interface ApprovalAmounts { payments: Decimal | null; bills: Decimal | null }
/** What a draft says of it, as of its last save, or *needed* since a Post was refused for want of an approval. */
export type ApprovalState = 'not needed' | 'needed' | 'given';

/**
 * `amount`, `leftOver` and `above` are in the currency of the document. On a bill nothing is left over. `above` says of each line for a
 * purchase order by how much it was above what was left to pay in advance on the order. `hold` is the number of the hold that the supplier was
 * under when it was given (rule 95a), or `null`.
 */
export interface Approval { by: PermissionSet[]; at: number; amount: bigint; leftOver: bigint; above: { line: number; above: bigint }[]; hold: number | null }
/** Rule 95a: payments to a supplier are on hold. Holds are counted from 1 as they are set: the number stands for the moment. Another reason makes no new one. */
export interface Hold { supplier: string; number: number; reason: string }
/** What a document asks to be let through. */
export interface Asked {
  id: string;
  /** Which of the two amounts it is held against. */
  against: keyof ApprovalAmounts;
  currency: string;
  date: Day;
  /** Of a payment; or of the lines without goods of a bill, with their tax. */
  amount: bigint;
  leftOver: bigint;
  /** The lines for purchase orders, with what is left to pay in advance on each order. */
  advances: { line: number; order: string; amount: bigint; left: bigint }[];
  /** Of the supplier who is paid. */
  hold: Hold | null;
}

/** Rule 95: what the page of a draft showed when it was read, as *Approve* on it carries it: its *last changed*. */
export interface DraftPage { draft: object; writes: number }

export type Approvals = ReturnType<typeof createApprovals>;

export function createApprovals({ allow, now }: Stock['inside'], data: MoneyData['inside'], { set, act }: Undo, homeCurrency: string) {
  const amounts: Record<keyof ApprovalAmounts, bigint | null> = { payments: null, bills: null };

  /** How often an approval or a refusal has written into a draft. A save makes a draft anew. */
  const writes = new WeakMap<object, number>();
  const written = (draft: object) => void writes.set(draft, (writes.get(draft) ?? 0) + 1);
  const pageOf = (draft: object): DraftPage => ({ draft, writes: writes.get(draft) ?? 0 });
  const suppliers = new Map<string, Hold>();
  let counted = 0;

  /** Rule 95 alone: why somebody has to approve, or `null` when nobody has to. */
  const usualReason = ({ against, currency, date, amount, leftOver, advances }: Asked): string | null => {
    const most = amounts[against];
    if (most === null || amount <= 0n) return null;
    const exchange = data.exchangeOn(currency, date);
    if (!exchange) return `there is no exchange rate for ${currency} on ${date}`;
    // Zero means everything, also what is worth less than half a cent.
    if (most === 0n || data.toCompany(amount, exchange) > most) return `it is above ${formatDecimal(most)} ${homeCurrency}`;
    const beyond = advances.find((one) => one.amount > one.left);
    if (beyond) return saysOrder(beyond);
    return leftOver > 0n ? `${formatDecimal(leftOver)} are left over` : null;
  };
  const aboveOf = ({ amount, left }: Asked['advances'][number]) => (amount > left ? amount - left : 0n);
  /** What the approval keeps on a line: zero on one that it says nothing of. */
  const keptOn = (approval: Approval, line: number) => approval.above.find((one) => one.line === line)?.above ?? 0n;
  /** Each line by itself: what one order has to spare covers no other. */
  const beyondKept = (approval: Approval, { advances }: Asked) => advances.filter((one) => aboveOf(one) > keptOn(approval, one.line));
  const needsApproval = (asked: Asked | null): asked is Asked => asked !== null && (asked.hold !== null || usualReason(asked) !== null);
  /** Rule 95a: whether an approval was given in spite of the hold that there is. */
  const isForHold = (approval: Approval, { hold }: Asked) => hold === null || approval.hold === hold.number;
  /** What is left over and what is left on an order is asked about only where rule 95 asks, not for a hold. */
  const holds = (approval: Approval | null, asked: Asked) =>
    approval !== null && isForHold(approval, asked) && asked.amount <= approval.amount
    && (usualReason(asked) === null || (asked.leftOver <= approval.leftOver && beyondKept(approval, asked).length === 0));
  const saysOrder = (one: Asked['advances'][number]) => `${formatDecimal(one.left)} are left to pay in advance on ${one.order}, so the line is above by ${formatDecimal(aboveOf(one))}`;

  const ordersOf = (advances: Asked['advances']) => advances.map((one) => ({ line: one.line, order: one.order, left: formatDecimal(one.left), above: formatDecimal(aboveOf(one)) }));

  const saysHold = ({ supplier, reason }: Hold) => `payments to ${supplier} are on hold: ${reason}`;
  const ofHold = ({ hold }: Asked) => (hold === null ? {} : { hold: { supplier: hold.supplier, reason: hold.reason } });

  const inside = {
    amounts,
    holdOn: (supplier: string) => suppliers.get(supplier) ?? null,
    /** Rule 95a: a reason sets the hold or says something else of the one there is, `null` takes it off. */
    setHold: (supplier: string, reason: string | null) => {
      if (reason === null) return void suppliers.delete(supplier);
      if (reason.trim() === '') refuse(95, 'A hold needs a reason');
      suppliers.set(supplier, { supplier, number: suppliers.get(supplier)?.number ?? (counted += 1), reason: reason.trim() });
    },
    /** `asked` is `null` for what nobody ever has to approve. */
    stateOf: (approval: Approval | null, asked: Asked | null): ApprovalState =>
      !needsApproval(asked) ? 'not needed' : holds(approval, asked) ? 'given' : 'needed',
    /** For Post: works it out anew. */
    check: (approval: Approval | null, asked: Asked | null) => {
      if (!needsApproval(asked) || holds(approval, asked)) return;
      if (asked.hold !== null && !(approval && isForHold(approval, asked))) {
        refuse(95, `${saysHold(asked.hold)}. ${approval === null ? '' : `${asked.id} was approved before this hold. `}The accounts manager takes the hold off, or approves ${asked.id}`);
      }
      const reason = usualReason(asked) ?? 'it is above what was approved';
      const before = approval === null ? '' : `, with ${formatDecimal(asked.leftOver)} left over, and ${formatDecimal(approval.amount)} with ${formatDecimal(approval.leftOver)} left over were approved`
        + beyondKept(approval, asked).map((one) => `; ${saysOrder(one)}, and by ${formatDecimal(keptOn(approval, one.line))} when it was approved`).join('');
      refuse(95, `${asked.id} needs an approval by the accounts manager: ${reason}${before}`);
    },
    /** *Approve*: a new approval, or `null` on a draft that needs none. */
    approve: (asked: Asked | null, by: PermissionSet[]): Approval | null =>
      (!needsApproval(asked) ? null
        : { by: [...by], at: now(), amount: asked.amount, leftOver: asked.leftOver, above: asked.advances.map((one) => ({ line: one.line, above: aboveOf(one) })), hold: asked.hold?.number ?? null }),
    show: (approval: Approval | null) => approval && {
      ...approval, amount: formatDecimal(approval.amount), leftOver: formatDecimal(approval.leftOver), above: approval.above.map(({ line, above }) => ({ line, above: formatDecimal(above) })),
    },
    /** What *Approve* answers. */
    told: (asked: Asked): NonNullable<Done['approved']> => ({
      amount: formatDecimal(asked.amount), leftOver: formatDecimal(asked.leftOver), orders: ordersOf(asked.advances), ...ofHold(asked),
    }),
    /** What the page of a draft shows before *Approve*, as things are now. `null` when nobody has to approve it. */
    shown: (asked: Asked | null, seesPrices: boolean) =>
      (!needsApproval(asked) ? null : { leftOver: formatDecimal(asked.leftOver), ...(seesPrices ? { orders: ordersOf(asked.advances) } : {}), ...ofHold(asked) }),
    /**
     * Post of a draft: one that is refused for want of an approval says *needed* from then on. It is the only thing that a refusal leaves
     * behind, so it is written after `act` has taken back the rest.
     */
    postingOf: (draft: () => { approvalState: ApprovalState }, post: () => Answer): Answer => {
      const answer = post();
      if (!answer.ok && answer.rule === 95 && draft().approvalState !== 'needed') {
        draft().approvalState = 'needed';
        written(draft());
      }
      return answer;
    },
  };

  /** The buttons *Approve* and *Take Approval Back* on one kind of draft. */
  const buttons = <D extends { id: string; status: string; approval: Approval | null; approvalState: ApprovalState }>(find: (id: string) => D, askedOf: (draft: D) => Asked | null) => {
    const draftOf = (id: string): D => {
      const draft = find(id);
      return draft.status === 'draft' ? draft : refuse(8, `${id} is already ${draft.status}`);
    };
    const write = (draft: D, approval: Approval | null) => {
      set(draft as Pick<D, 'approval' | 'approvalState'>, { approval, approvalState: inside.stateOf(approval, askedOf(draft)) });
      written(draft);
    };
    return {
      page: (id: string) => pageOf(draftOf(id)),
      /** `page`: what `page` gave when they read the draft. Left out, they have just opened it; `null`, the press does not say. */
      approve: (id: string, by: PermissionSet[] = ADMINISTRATOR, { page }: { page?: DraftPage | null } = {}) => act((): Done | void => {
        allow(by, 'approve a payment or bill');
        const draft = draftOf(id);
        const asked = askedOf(draft);
        const approval = inside.approve(asked, by);
        if (asked === null || approval === null) return { needsNone: true };
        const now = pageOf(draft);
        if (page === null || (page && (page.draft !== now.draft || page.writes !== now.writes))) {
          refuse(95, `${id} was changed since it was read: read it again`, { toRead: page === null ? 'not opened' : 'just changed' });
        }
        write(draft, approval);
        return { approved: inside.told(asked) };
      }),
      takeBack: (id: string, by: PermissionSet[] = ADMINISTRATOR) => act(() => {
        allow(by, 'take an approval back');
        const draft = draftOf(id);
        if (draft.approval === null) refuse(95, `${id} has no approval to take back`);
        write(draft, null);
      }),
    };
  };

  return { inside: { ...inside, buttons } };
}
