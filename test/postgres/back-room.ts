import { expect } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runReworkRoom } from '../quality/rework-room';

const ROUNDS = 20;

/** For what several people do at once with goods of a rework that come back: the end of rule 214 of docs/stages/06-quality/design.md. Every race is run twenty times. */
export const runBackRoom = async () => {
  const room = await runReworkRoom();
  const [deciders, clerks] = await Promise.all([room.app.users(4, 'erp_quality_manager'), room.app.users(4, 'erp_stock_clerk')]);
  const press = (action: 'post' | 'reverse', issue: string, by: Role | User) => room.press('erp_material_issue', `erp_${action}_material_issue`, issue, by);
  const drafted = async (hold: string, order: string, quantity: number) => {
    const { ok, message, data } = await room.rework(hold, order, quantity);
    expect(ok, message).toBe(true);
    return data.id as string;
  };
  /**
   * For each round an item of its own, of which 20 are in stock and 8 of those held, and an order that needs 12: 6 of the held ones are out with it, by two decisions of 3, and 2 others are
   * issued.
   */
  let made = 0;
  const out = async () => {
    const item = `BACK-${++made}`;
    room.know(item, (await room.create('masterData', 'erp_item', { code: item, name: item, base_unit: 'H87', decimals: 0 })).id);
    await room.holds(item, 20);
    const { ok, message, data } = await room.hold(item, 8);
    expect(ok, message).toBe(true);
    const { id: order } = await room.work(12, [[item, 1]], { reserve_stock: 'by_hand' });
    const issues: string[] = [];
    for (let i = 0; i < 2; i++) {
      issues.push(await drafted(data.id, order, 3));
      expect(await press('post', issues[i], 'clerk')).toMatchObject({ ok: true });
    }
    await room.issues.issued(order, [{ item, quantity: 2 }]);
    return { item, hold: data.id as string, order, issues };
  };
  const rounds = async <Ready>(prepare: (round: number) => Promise<Ready>, race: (ready: Ready, round: number) => Promise<void>) => {
    for (let round = 0; round < ROUNDS; round++) await race(await prepare(round), round);
  };
  /** *Return*, with the line of the hold lowered and the other deleted. Two of them can be there at once: the second has what the first leaves. */
  const back = async (order: string, quantity: number) => {
    const { id, ...refusal } = await room.issues.returnMaterials(order);
    expect(refusal.code, refusal.message).toBeUndefined();
    const [ofHold, ...others] = await room.issues.lines(id);
    expect(ofHold.hold).toBeTruthy();
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${ofHold.id}`, { quantity })).toMatchObject({ ok: true });
    for (const other of others) expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue_line/${other.id}`)).toMatchObject({ ok: true });
    return id as string;
  };
  const stock = async (item: string) => {
    const { on_hand, held, usable } = await room.at(item);
    return [on_hand, held, usable];
  };
  const reworks = async (hold: string) => (await room.decisionsOn(hold)).filter(({ decision }) => decision === 'rework').map(({ quantity, taken_back }) => [quantity, taken_back]);
  const says = (answers: { message?: string }[]) => answers.map(({ message }) => message).join('\n');
  return {
    ...room, deciders, clerks, act: press, out, back, rounds, stock, reworks, says,
    async addsUpAfterRaces() {
      await room.addsUp();
      await room.heldAddsUp();
      await room.workAddsUp();
      await room.reworkAddsUp();
    },
    async closeAfterRaces() {
      expect(room.app.serverLog()).not.toMatch(/deadlock/i);
      await room.close();
    },
  };
};
