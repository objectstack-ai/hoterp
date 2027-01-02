import { afterAll, beforeAll, expect, it } from 'vitest';
import { asking } from '../equipment/parts/asking';
import { openWorkshop } from '../equipment/workshop';
import { openHeldRoom } from '../quality/held-room';

/** EX-07-98 of docs/stages/07/examples.md: *issue* has a row, and each case has a room of its own. */
type Stack = Awaited<ReturnType<typeof openHeldRoom>>['stack'] | Awaited<ReturnType<typeof openWorkshop>>['stack'];
const issuesAskSomebody = async (stack: Stack) => {
  await stack.signUp('boss@example.com');
  const [{ id }] = await stack.rows('sys_user', { email: 'boss@example.com' });
  await stack.seed('sys_user_position', [{ user_id: id, position: 'erp_approver' }]);
  await stack.seed('erp_approval_rule', [{ kind: 'issue', above: 0, approvers: [id], active: true }]);
};

let held: Awaited<ReturnType<typeof openHeldRoom>>;
let workshop: Awaited<ReturnType<typeof openWorkshop>>;
beforeAll(async () => {
  held = await openHeldRoom();
  workshop = await openWorkshop();
});
afterAll(async () => {
  await held?.close();
  await workshop?.close();
});

it('EX-07-98 a: goods on hold are scrapped without a question', async () => {
  const receipt = await held.receive('MAIN', [{ item: 'PANEL', quantity: 100 }], { supplier: held.idOf('BOARDMILL') });
  const { hold } = await held.finishedOf(receipt.lines[0], 20);
  await issuesAskSomebody(held.stack);
  const answer = await held.decide(hold, 'scrap', 4);
  expect(answer.ok, answer.message).toBe(true);
  expect(await held.at('PANEL')).toMatchObject({ on_hand: 96 });
});

it('EX-07-98 b: the draft that Ask for Parts has made asks', async () => {
  const parts = asking(workshop);
  await workshop.receive('MAIN', [{ item: 'BELT', quantity: 2 }]);
  await issuesAskSomebody(workshop.stack);
  const job = await workshop.job({ machine: 'SAW' });
  expect(await parts.addPart(job.id, 'BELT', 1)).toMatchObject({ ok: true });
  expect(await parts.ask(job.id)).toMatchObject({ ok: true });
  const [draft] = await workshop.rows('erp_stock_movement', { maintenance_job: job.id });
  expect(await workshop.post(draft.id)).toMatchObject({ ok: true, data: { outcome: 'asked', people: 'boss' } });
  expect(await workshop.status(draft.id)).toBe('draft');
});
