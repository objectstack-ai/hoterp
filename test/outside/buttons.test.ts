import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openShop } from './shop';
import { OUTSIDE_BUTTONS, PRESSED } from './who-may-press';

const OPERATION = 'erp_work_order_operation';
const actions = new Map(config.actions!.map((action) => [action.name, action]));
/** Buttons that a later card writes. What they do is tested there; here, that they say so. */
const EMPTY = OUTSIDE_BUTTONS.filter((name) => (actions.get(name)?.body as { source: string } | undefined)?.source.includes('NOT_BUILT_YET'));

describe('The buttons of outside work', () => {
  let room: Awaited<ReturnType<typeof openShop>>;
  let coat: string;
  beforeAll(async () => {
    room = await openShop();
    await room.ready();
    coat = (await room.operation((await room.usualOrder()).id, 20)).id;
  });
  afterAll(() => room?.close());
  const press = (name: string, by: Role) => (PRESSED[name].ticked ? room.pressTicked(OPERATION, name, [coat], by) : room.press(OPERATION, name, coat, by));

  // docs/stages/05/design.md, *Screens*
  it('an agent is offered to order outside work, after a person has said yes, and not to send it', () => {
    expect(OUTSIDE_BUTTONS.filter((name) => actions.get(name)!.ai?.exposed)).toEqual(['erp_order_outside_work']);
    expect(actions.get('erp_order_outside_work')!.ai).toMatchObject({ requiresConfirmation: true });
  });

  it.each(OUTSIDE_BUTTONS)('%s is refused to whoever may not press it', async (name) => {
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      if (PRESSED[name].may.includes(role)) continue;
      const answer = await press(name, role);
      expect(answer, role).toMatchObject({ ok: false });
      expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
      expect(answer.code, role).not.toBe('NOT_BUILT_YET');
    }
  });

  it.runIf(EMPTY.length).each(EMPTY)('%s says that it is not built yet', async (name) => {
    for (const role of PRESSED[name].may) expect(await press(name, role), role).toMatchObject({ ok: false, code: 'NOT_BUILT_YET', message: 'This is not built yet.' });
  });
});
