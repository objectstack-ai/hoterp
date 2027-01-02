import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { openAccountsOffice, runAccountsOffice } from '../money/accounts-office';
import { credit } from '../money/credit/credit';
import { goods } from '../orders/goods/acts';
import type { Orderroom } from '../orders/orderroom';
import { requesting } from '../requests/acts';
import { approvalsOutOfStep } from './in-step';

/** The kinds of document that wait for somebody's agreement, as `erp_approval_rule.kind` names them. */
export type Kind = 'purchase_order' | 'sales_order' | 'purchase_request' | 'issue' | 'transfer';
type Decision = 'approve' | 'reject' | 'recall';
export interface RowOf {
  above?: number;
  approvers: string[];
  active?: boolean;
}
const OBJECTS = {
  purchase_order: 'erp_purchase_order', sales_order: 'erp_sales_order', purchase_request: 'erp_purchase_request', issue: 'erp_stock_movement', transfer: 'erp_stock_movement',
} as const;

const BUTTONS = {
  purchase_order: 'erp_confirm_purchase_order', sales_order: 'erp_confirm_sales_order', purchase_request: 'erp_submit_request', issue: 'erp_post_movement', transfer: 'erp_post_movement',
} as const;

/** Who signs in and holds what: the only thing the two rooms do each in their own way. */
interface Office {
  signUp(name: string, sets: string[]): Promise<string>;
  makeApprover(user_id: string): Promise<unknown>;
  roleId(role: Role): Promise<string>;
}
/** What the examples of docs/stages/07/examples.md start with (EX-07-61 to 100): people who hold the position Approver, and rows of *Approvals*. */
const approvalRoom = (room: Orderroom, office: Office) => {
  const people: Record<string, string> = {};
  /** Somebody by the name the app has for them: in this process that is their name in small letters. */
  const nameOf = (said: string) => Object.keys(people).find((name) => name.toLowerCase() === said) ?? said;
  const again = {
    /** Somebody who signs in, with permission sets of their own, and *Approver* unless the example says otherwise. */
    async person(name: string, sets: string[], approver = true) {
      people[name] = await office.signUp(name, sets);
      if (approver) await again.makeApprover(name);
    },
    makeApprover: (name: string) => office.makeApprover(people[name]!),
    personId: (name: string) => people[name] ?? name,
    /** Makes somebody of the stockroom known by the name of their role. */
    async role(role: Role) {
      people[role] = await office.roleId(role);
      return people[role];
    },
    rule: (kind: Kind, { approvers, above = 0, ...others }: RowOf, by: string = 'accountsManager') =>
      room.call(by as Role, 'POST', '/data/erp_approval_rule', { kind, above, approvers: approvers.map((name) => people[name] ?? name), ...others }),
    /** Changes the one active row of a kind. */
    async changeRow(kind: Kind, { approvers, ...values }: Partial<RowOf>) {
      const [{ id }] = await room.rows('erp_approval_rule', { kind, active: true });
      return room.call('accountsManager', 'PATCH', `/data/erp_approval_rule/${id}`, { ...values, ...(approvers ? { approvers: approvers.map((name) => people[name] ?? name) } : {}) });
    },
    async requests(kind: Kind, id: string) {
      const found = await room.rows('sys_approval_request', { object_name: OBJECTS[kind], record_id: id });
      return found.sort((a, b) => Number(new Date(a.created_at)) - Number(new Date(b.created_at)));
    },
    /** Answers the open request of a document through the same door as the page of the platform. */
    async answer(kind: Kind, id: string, by: string, decision: Decision, comment?: string): Promise<Answer> {
      const open = (await again.requests(kind, id)).find(({ status }) => status === 'pending');
      if (!open) throw new Error('Nobody is asked about this document');
      return room.call(by as Role, 'POST', `/approvals/requests/${open.id}/${decision}`, comment ? { comment } : {});
    },
    /** The same, and fails the test when it is refused. */
    async answered(kind: Kind, id: string, by: string, decision: Decision, comment?: string) {
      const { ok, status, code, message } = await again.answer(kind, id, by, decision, comment);
      if (!ok) assert.fail(`${decision}: ${status} ${code} ${message}`);
    },
    approve: (kind: Kind, id: string, by = 'BOSS') => again.answered(kind, id, by, 'approve'),
    head: async (kind: Kind, id: string) => (await room.rows(OBJECTS[kind], { id }))[0],
    /** What the page of a document gives the window of its asking button, for whoever reads it now. */
    async page(kind: Kind, id: string, by: string): Promise<Record<string, unknown>> {
      const { data } = await room.call(by as Role, 'GET', `/data/${OBJECTS[kind]}/${id}`);
      const field = kind.endsWith('order') ? 'total_with_tax' : 'line_count';
      const { updated_at, [field]: shown } = data?.record ?? {};
      return { updated_at, ...(shown == null ? {} : { [field]: shown }) };
    },
    /** Presses the asking button in the window of a page, which was read just now unless the test has read it earlier. */
    async pressOnPage(kind: Kind, id: string, by: string, shown?: Record<string, unknown>) {
      return room.press(OBJECTS[kind], BUTTONS[kind], id, by as Role, shown ?? (await again.page(kind, id, by)));
    },
    confirm: (kind: 'purchase_order' | 'sales_order', id: string, by: string) => again.pressOnPage(kind, id, by),
    /** A press of the asking button, as an example tells what it did: `went on`, `asks BOSS` with whoever has a request then, or the code it was refused with. What else the answer says is behind that. */
    async pressed(kind: Kind, id: string, by: string, shown?: Record<string, unknown>): Promise<string> {
      const answer = await again.pressOnPage(kind, id, by, shown);
      if (!answer.ok) return answer.code!;
      const { outcome, person } = answer.data ?? {};
      if (!String(outcome ?? '').startsWith('asked')) return 'went on';
      return `asks ${(await again.askedFor(kind, id)).join(', ')}${outcome === 'asked' ? '' : ` (${outcome.slice(6)}: ${nameOf(person)})`}`;
    },
    /** Who can answer the open request of a document now, by name. */
    async askedFor(kind: Kind, id: string) {
      const open = (await again.requests(kind, id)).filter(({ status }) => status === 'pending');
      assert.ok(open.length < 2, 'at most one request is open');
      const names = new Map(Object.entries(people).map(([name, person]) => [person, name]));
      return open.flatMap(({ pending_approvers }) => String(pending_approvers).split(',').filter(Boolean).map((person) => names.get(person) ?? person)).sort();
    },
    /** The documents and the requests agree: *For the test kit* of part 7C. */
    async approvalsAreInStep() {
      assert.deepEqual(await approvalsOutOfStep(room.rows), []);
    },
  };
  return again;
};

/** In this process, on an empty database. */
export const openApprovalRoom = async (...app: Parameters<typeof openAccountsOffice>) => {
  const room = await openAccountsOffice(...app);
  const idOf = async (email: string) => String((await room.stack.rows('sys_user', { email }))[0].id);
  const again = approvalRoom(room, {
    async signUp(name, sets) {
      const email = `${name.toLowerCase()}@example.com`;
      (room.tokens as Record<string, string>)[name] = await room.stack.signUp(email);
      const user_id = await idOf(email);
      for (const permission_set of sets) await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
      return user_id;
    },
    makeApprover: (user_id) => room.stack.seed('sys_user_position', [{ user_id, position: 'erp_approver' }]),
    roleId: (role) => idOf(`${role.toLowerCase()}@example.com`),
  });
  const acts = { ...requesting(room), ...goods(room), ...credit(room) };
  /** *Their Own Documents Too* in Settings. */
  const ownDocumentsToo = async (on: boolean) => {
    const [row] = await room.rows('erp_settings');
    if (!row) await room.stack.seed('erp_settings', [{ key: 'settings' }]);
    const [{ id }] = row ? [row] : await room.rows('erp_settings');
    const { ok, message } = await room.call('accountsManager', 'PATCH', `/data/erp_settings/${id}`, { own_documents_too: on });
    assert.ok(ok, message);
  };
  return {
    ...room,
    ...acts,
    ...again,
    /** As it was at the start: no documents, no rows, and nobody's credit is limited. */
    async empty() {
      const engine = room.stack.kernel.getService<any>('objectql');
      await engine.delete('erp_approval_rule', { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
      await ownDocumentsToo(false);
      await engine.update('erp_customer', { credit_limit: null, on_hold: false }, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
      await room.empty();
    },
    ownDocumentsToo,
    /** *Approvals* as the examples have them: a row for each, which has to be saved. */
    async rules(rows: Partial<Record<Kind, RowOf[]>>) {
      for (const [kind, some] of Object.entries(rows) as [Kind, RowOf[]][])
        for (const row of some) {
          const { ok, message } = await again.rule(kind, row);
          assert.ok(ok, message);
        }
    },
    async changeRule(where: Record<string, unknown>, { approvers, ...values }: Partial<RowOf>) {
      const [{ id }] = await room.rows('erp_approval_rule', where);
      const { ok, message } = await room.call('accountsManager', 'PATCH', `/data/erp_approval_rule/${id}`, { ...values, ...(approvers ? { approvers: approvers.map(again.personId) } : {}) });
      assert.ok(ok, message);
    },
    async stopApprover(name: string) {
      const engine = room.stack.kernel.getService<any>('objectql');
      await engine.delete('sys_user_position', { where: { user_id: again.personId(name), position: 'erp_approver' }, multi: true, context: { isSystem: true } });
    },
  };
};
export type ApprovalRoom = Awaited<ReturnType<typeof openApprovalRoom>>;

/** In the built app on PostgreSQL, for what several people do at once. */
export const runApprovalRoom = async (...app: Parameters<typeof runAccountsOffice>) => {
  const room = await runAccountsOffice(...app);
  const idOf = async (user: User) => String((await room.rows('sys_user', { email: user.email }))[0].id);
  const again = approvalRoom(room, {
    async signUp(name, [set]) {
      const [user] = await room.app.users(1, set);
      (room.users as Record<string, User>)[name] = user;
      return idOf(user);
    },
    makeApprover: (user_id) => room.app.owner.create('sys_user_position', { user_id, position: 'erp_approver' }),
    roleId: (role) => idOf(room.users[role]),
  });
  return { ...room, ...requesting(room), ...goods(room), ...credit(room), ...again };
};
