import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { ordering } from '../outside/ordering';
import { runShop } from '../outside/shop';
import { askOverMcp } from '../reverse/reversing';

/** What an AI assistant is offered of the plan and of outside work, on behalf of a person who signed in: docs/stages/05/design.md, *Screens*. */
describe('An AI assistant with the plan and with outside work', () => {
  let room: Awaited<ReturnType<typeof runShop>> & ReturnType<typeof ordering>;
  let coat: string;
  beforeAll(async () => {
    const shop = await runShop();
    room = { ...shop, ...ordering(shop) };
    await room.ready();
    coat = (await room.operation((await room.usualOrder()).id, 20)).id;
  });
  afterAll(() => room?.close());
  const ask = (by: Role, name: string, args: object) => askOverMcp(room.app.origin, room.users[by], name, args);

  // *Request* is left to people: the design names the four that an agent is offered.
  const BUTTONS = ['erp_order_suggestions', 'erp_request_suggestions', 'erp_make_suggestions', 'erp_calculate_plan', 'erp_order_outside_work'];
  it.each<[Role, string[]]>([
    ['purchasing', ['erp_calculate_plan', 'erp_order_suggestions', 'erp_order_outside_work']],
    ['production', ['erp_calculate_plan', 'erp_make_suggestions']],
    ['clerk', []],
    ['shopFloor', []],
  ])('finds for %s the buttons an agent is offered for this position', async (by, may) => {
    const found = await ask(by, 'list_actions', {});
    expect(BUTTONS.filter((name) => found.includes(`${name}\\"`)).sort()).toEqual([...may].sort());
  });

  it('orders no outside work and calculates no plan without the yes of the person, which it cannot give for them', async () => {
    expect(await ask('purchasing', 'run_action', { objectName: 'erp_work_order_operation', actionName: 'erp_order_outside_work', recordId: coat })).toContain('ACTION_CONFIRMATION_REQUIRED');
    expect(await ask('purchasing', 'run_action', { objectName: 'erp_suggestion', actionName: 'erp_calculate_plan' })).toContain('ACTION_CONFIRMATION_REQUIRED');
    // The page of the manual on assistants says so.
    expect(await ask('purchasing', 'run_action', { objectName: 'erp_work_order_operation', actionName: 'erp_order_outside_work', recordId: coat, confirm: true })).toContain('you cannot confirm an action for the person');
    expect(await room.rows('erp_purchase_order')).toEqual([]);
    expect(await room.rows('erp_planning_run')).toEqual([]);
  });

  it('reads what has to be ordered outside, and the plan for whoever may', async () => {
    const toOrder = { objectName: 'erp_work_order_operation', where: { to_order_quantity: { $gt: 0 } }, fields: ['title', 'supplier_name', 'to_order_quantity'] };
    expect(await ask('purchasing', 'query_records', toOrder)).toContain('Bright Coating');
    const plan = { objectName: 'erp_suggestion', where: { status: 'open' } };
    expect(await ask('purchasing', 'query_records', plan)).not.toMatch(/"isError":true/);
    expect(await ask('clerk', 'query_records', plan)).toMatch(/"isError":true/);
  });
});
