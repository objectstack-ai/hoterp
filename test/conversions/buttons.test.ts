import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openConversions, type Conversionroom } from './conversion-room';
import { CONVERSION_BUTTONS, PRESSED } from './who-may-press';

describe('The buttons of conversions', () => {
  let room: Conversionroom;
  const records: Record<string, string> = {};
  beforeAll(async () => {
    room = await openConversions();
    await room.bought('DESK', 10, 100);
    records.posted = (await room.converted(['1 DESK'], ['1 NEW'])).id;
    records.draft = (await room.drafted([], [])).id;
    records.balance = (await room.rows('erp_stock_balance', { item: room.idOf('DESK') }))[0].id;
  });
  afterAll(() => room?.close());

  it('are all named here, but the one that prints', () => {
    const theirs = config.actions!.filter(({ name, objectName }) => (objectName === 'erp_conversion' && name !== 'erp_print_conversion') || name === 'erp_convert_stock').map(({ name }) => name);
    expect([...CONVERSION_BUTTONS].sort()).toEqual(theirs.sort());
  });

  it.each(PRESSED)('$action, $on: only $may', async ({ action, object, on, may, says }) => {
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      const answer = await room.call(role, 'POST', `/actions/${object}/${action}${on ? `/${records[on]}` : ''}`, { params: {} });
      if (may.includes(role)) expect(answer, role).toMatchObject(says);
      else expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
    }
  });
});
