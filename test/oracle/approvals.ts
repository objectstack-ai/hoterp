/**
 * Money that goes out: rule 95 of docs/stages/03/design.md, written from the design alone. Which payments and which suppliers' bills wait for
 * the accounts manager, and when an approval still holds. What it is worked out from is in `money.ts` and `bills.ts`. ⛔ A card that writes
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
 * purchase order by how much it was above what was left to pay in advance on the order.
 */
export interface Approval { by: PermissionSet[]; at: number; amount: bigint; leftOver: bigint; above: { line: number; above: bigint }[] }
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
}

export type Approvals = ReturnType<typeof createApprovals>;

export function createApprovals({ allow, now }: Stock['inside'], data: MoneyData['inside'], { set, act }: Undo, homeCurrency: string) {
  const amounts: Record<keyof ApprovalAmounts, bigint | null> = { payments: null, bills: null };

  /** Why somebody has to approve, or `null` when nobody has to. */
  const reasonFor = ({ against, currency, date, amount, leftOver, advances }: Asked): string | null => {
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
  const holds = (approval: Approval | null, asked: Asked) =>
    approval !== null && asked.amount <= approval.amount && asked.leftOver <= approval.leftOver && beyondKept(approval, asked).length === 0;
  const saysOrder = (one: Asked['advances'][number]) => `${formatDecimal(one.left)} are left to pay in advance on ${one.order}, so the line is above by ${formatDecimal(aboveOf(one))}`;

  const ordersOf = (advances: Asked['advances']) => advances.map((one) => ({ line: one.line, order: one.order, left: formatDecimal(one.left), above: formatDecimal(aboveOf(one)) }));

  const inside = {
    amounts,
    /** `asked` is `null` for what nobody ever has to approve. */
    stateOf: (approval: Approval | null, asked: Asked | null): ApprovalState =>
      asked === null || reasonFor(asked) === null ? 'not needed' : holds(approval, asked) ? 'given' : 'needed',
    /** For Post: works it out anew. */
    check: (approval: Approval | null, asked: Asked | null) => {
      const reason = asked && reasonFor(asked);
      if (!asked || reason === null || holds(approval, asked)) return;
      const before = approval === null ? '' : `, with ${formatDecimal(asked.leftOver)} left over, and ${formatDecimal(approval.amount)} with ${formatDecimal(approval.leftOver)} left over were approved`
        + beyondKept(approval, asked).map((one) => `; ${saysOrder(one)}, and by ${formatDecimal(keptOn(approval, one.line))} when it was approved`).join('');
      refuse(95, `${asked.id} needs an approval by the accounts manager: ${reason}${before}`);
    },
    /** *Approve*: a new approval, or `null` on a draft that needs none. */
    approve: (asked: Asked | null, by: PermissionSet[]): Approval | null =>
      (asked === null || reasonFor(asked) === null ? null
        : { by: [...by], at: now(), amount: asked.amount, leftOver: asked.leftOver, above: asked.advances.map((one) => ({ line: one.line, above: aboveOf(one) })) }),
    show: (approval: Approval | null) => approval && {
      ...approval, amount: formatDecimal(approval.amount), leftOver: formatDecimal(approval.leftOver), above: approval.above.map(({ line, above }) => ({ line, above: formatDecimal(above) })),
    },
    /** What *Approve* answers. */
    told: ({ amount, leftOver, advances }: Asked): NonNullable<Done['approved']> => ({
      amount: formatDecimal(amount), leftOver: formatDecimal(leftOver), orders: ordersOf(advances),
    }),
    /** What the page of a draft shows before *Approve*, as things are now. `null` when nobody has to approve it. */
    shown: (asked: Asked | null, seesPrices: boolean) =>
      (asked === null || reasonFor(asked) === null ? null : { leftOver: formatDecimal(asked.leftOver), ...(seesPrices ? { orders: ordersOf(asked.advances) } : {}) }),
    /**
     * Post of a draft: one that is refused for want of an approval says *needed* from then on. It is the only thing that a refusal leaves
     * behind, so it is written after `act` has taken back the rest.
     */
    postingOf: (draft: () => { approvalState: ApprovalState }, post: () => Answer): Answer => {
      const answer = post();
      if (!answer.ok && answer.rule === 95) draft().approvalState = 'needed';
      return answer;
    },
  };

  /** The buttons *Approve* and *Take Approval Back* on one kind of draft. */
  const buttons = <D extends { id: string; status: string; approval: Approval | null; approvalState: ApprovalState }>(find: (id: string) => D, askedOf: (draft: D) => Asked | null) => {
    const draftOf = (id: string): D => {
      const draft = find(id);
      return draft.status === 'draft' ? draft : refuse(8, `${id} is already ${draft.status}`);
    };
    const write = (draft: D, approval: Approval | null) => set(draft as Pick<D, 'approval' | 'approvalState'>, { approval, approvalState: inside.stateOf(approval, askedOf(draft)) });
    return {
      approve: (id: string, by: PermissionSet[] = ADMINISTRATOR) => act((): Done | void => {
        allow(by, 'approve a payment or bill');
        const draft = draftOf(id);
        const asked = askedOf(draft);
        const approval = inside.approve(asked, by);
        if (asked === null || approval === null) return { needsNone: true };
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
