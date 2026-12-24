import { ReverseMovement } from '../../src/actions/reverse-movement.action';
import type { User } from '../kit/app';
import type { Role } from '../fixtures/stock-company';
import type { Stockroom } from '../movements/stockroom';
import { refusedWith, type Acts } from '../movements/storyteller';

/** What the stockroom of the movements does not do: Reverse, as the stock manager, and Copy, as the clerk. */
export const reversing = ({ call }: Pick<Stockroom, 'call'>) => ({
  reverse: (movement: string, params: { movement_date?: string } = {}, by: Role | User = 'manager') =>
    call(by, 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${movement}`, { params }),
  copy: (movement: string, by: Role | User = 'clerk') =>
    call(by, 'POST', `/actions/erp_stock_movement/erp_copy_movement/${movement}`, { params: {} }),
});

/** Reverse, as the step of a random story. */
export const reverse: Acts['reverse'] = async ({ movement, as, date, by }, { room, documents }) => {
  const { id } = documents.get(movement)!;
  const answer = await room.call(by, 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: { movement_date: date } });
  if (answer.ok) documents.set(as, { id: answer.data.id, whole: true });
  // A story also has a clerk try it.
  return refusedWith(answer, [...Object.keys(ReverseMovement.refusals!), 'PERMISSION_DENIED']);
};

/** Calls a tool as an AI agent of this user does, and answers the text of what it got back. */
export const askOverMcp = async (origin: string, user: User, name: string, args: object) => {
  const { token } = (await user.call('POST', '/auth/sign-in/email', { email: user.email, password: user.password })).data;
  const answer = await fetch(`${origin}/api/v1/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  return answer.text();
};
