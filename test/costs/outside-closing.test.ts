import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openOutsideCosts, type OutsideCosts } from './outside-costs-room';

/** Outside work in a month that is closed, and on the account of production: rules 88, 91 and 293. What came before is in a month of its own, which no example looks at. */
describe('Outside work in the accounts', () => {
  let room: OutsideCosts;
  beforeAll(async () => { room = await openOutsideCosts(); });
  afterAll(() => room?.close());
  /** Gives COATING a group of its own with that account for purchases. */
  const bookedTo = async (purchase_account: string | null) => {
    const { id: item_group } = await room.create('masterData', 'erp_item_group', { name: `Coating ${purchase_account} ${Date.now()}` });
    await room.write('erp_item_group', { id: item_group, purchase_account });
    await room.write('erp_item', { id: room.idOf('COATING'), item_group });
  };
  beforeEach(async () => {
    await room.begin();
    await bookedTo('production');
    await month(-1);
  });
  afterEach(() => { vi.useRealTimers(); });
  const tomorrow = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
  /** Closes the month that ends on that day, and answers what is on the account of production, that of opening stock and that of what is not billed. */
  const month = async (ends: number) => {
    await room.closedThrough(day(ends));
    const booked = await room.booked(await room.exported());
    return [booked.production ?? 0, booked['opening stock'] ?? 0, booked['received, not billed'] ?? 0];
  };
  const made = async () => {
    const work = await room.welded();
    const { lines: [line] } = await room.ordered(work);
    await room.receiveWork([{ for: line!, good: 20 }]);
    await room.packed(work, 20);
    await room.finish(work);
    await room.run();
    return line!;
  };

  it('EX-05-55 the account of production comes to nothing when the bill is there', async () => {
    await room.billed(await made(), 6);
    tomorrow();
    expect(await month(-1)).toEqual([0, 0, 0]);
  });
  it('EX-05-55 with the bill in the next month', async () => {
    const line = await made();
    tomorrow();
    expect(await month(-1)).toEqual([0, 0, -120]);
    await room.billed(line, 6);
    tomorrow();
    expect(await month(-1)).toEqual([0, 0, 120]);
  });
  it('closed late, a day says what was not billed at its end, whatever was billed since (rule 293)', async () => {
    const line = await made();
    tomorrow();
    await room.billed(line, 6);
    await room.run();
    await room.closedThrough(day(-1));
    expect((await room.months()).at(-1)).toMatchObject({ outside_work_not_billed: '120.00' });
  });
  it('EX-05-133 settled outside, and the accounts wait until the job has seen it', async () => {
    await room.settled(await made(), 6);
    tomorrow();
    await room.closeThrough(day(-1));
    const refused = await room.closeAccounts(day(-1));
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain('COATING');
    expect(await month(-1)).toEqual([0, -120, 0]);
  });
  it('says of the service of an order that no run of the day helps it, while a material of that order is left out', async () => {
    const work = await room.welded();
    const { lines: [line] } = await room.ordered(work);
    await room.receiveWork([{ for: line!, good: 20 }]);
    await room.packed(work, 20);
    await room.finish(work);
    await room.run();
    await room.settled(line!, 6);
    tomorrow();
    await room.closeThrough(day(-1));
    const [{ item }] = await room.rows('erp_work_order_material');
    const cost = (await room.rows('erp_item_cost')).find((cost) => cost.item === item)!;
    await room.write('erp_item_cost', { id: cost.id, valued_through: null, runs_ended: 2 });
    await room.run().catch(() => undefined);
    await room.write('erp_item_cost', { id: cost.id, runs_ended: 2 });
    const refused = (await room.closeAccounts(day(-1))).message!;
    expect(refused).not.toContain('Try again in');
    expect(refused).toMatch(/could not be worked out: COATING, FRAME, TUBE\. It is tried again every night\./);
  });
  it('EX-05-60 billed before it is there', async () => {
    const work = await room.welded();
    const { lines: [line] } = await room.ordered(work);
    await room.billed(line!, 6);
    tomorrow();
    expect(await month(-1)).toEqual([260, 0, 0]);
    expect((await room.months()).at(-1)).toMatchObject({ outside_work_not_received: '120.00' });
    await room.receiveWork([{ for: line!, good: 20 }]);
    await room.packed(work, 20);
    await room.finish(work);
    await room.run();
    tomorrow();
    expect(await month(-1)).toEqual([-260, 0, 0]);
    expect((await room.months()).at(-1)).toMatchObject({ outside_work_not_received: '0.00' });
  });
  it('lists the services whose bills are not on the account of production', async () => {
    const listed = async () => ((await room.call('accountsManager', 'POST', `/actions/erp_settings/erp_services_elsewhere/${(await room.rows('erp_settings'))[0]!.id}`, {})).data as { services: object[] }).services;
    expect(await listed()).toEqual([]);
    await bookedTo('services');
    expect(await listed()).toEqual([expect.objectContaining({ service: 'COATING', account: 'services' })]);
    // Nobody has entered an account yet, so none of them is booked there.
    const [settings] = await room.rows('erp_settings') as [{ id: string; production_account: string }];
    await room.write('erp_settings', { id: settings.id, production_account: null });
    try {
      await bookedTo(null);
      expect(await listed()).toEqual([expect.objectContaining({ service: 'COATING', account: '' })]);
    } finally {
      await room.write('erp_settings', { id: settings.id, production_account: settings.production_account });
    }
  });
});
