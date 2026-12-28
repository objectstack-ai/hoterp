import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { exporting } from '../money/export/acts';

/** "Every closing that stands has its journal in one export": rule 91 of docs/stages/03/design.md, while somebody closes, reopens or takes back beside an export. The costing job runs every three seconds here. */
describe('Cost journals while others close and reopen the accounts', () => {
  const start = async () => {
    const costs = await runCosts('test/costs/objectstack.config.ts');
    return { ...costs, ...exporting(costs) };
  };
  let room: Awaited<ReturnType<typeof start>>;
  let managers: User[];
  beforeAll(async () => {
    room = await start();
    managers = await room.app.users(2, 'erp_accounts_manager');
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1000, unit_cost: 10 }], { reason: 'opening_stock', date: day(-100) });
  });
  afterAll(() => room?.close());

  const said = ({ ok, status, code, message }: Answer) => (ok ? 'ok' : `${status} ${code} ${message}`);
  const close = (closed_through: string) => managers[0].call('POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through } });
  /** Somebody takes a few for themselves, long enough ago for the closing, and the job has seen it. */
  const used = async (on: string, quantity: number) => {
    await room.issue('MAIN', [{ item: 'DESK', quantity }], { reason: 'own_use', date: on });
    // ⛔ Not after they are moved back: the job would take them for goods that it has seen.
    await vi.waitFor(async () => {
      expect(await room.app.database.query('select l.id from erp_stock_ledger l where not exists (select 1 from erp_value_ledger v where v.stock_ledger = l.id)')).toEqual([]);
    }, { timeout: 40_000, interval: 100 });
    await room.app.database.query(`update erp_stock_ledger set posted_at = posted_at - interval '10 minutes' where posted_at > now() - interval '5 minutes';
      update erp_value_ledger set posted_at = posted_at - interval '10 minutes' where posted_at > now() - interval '5 minutes' and kind <> 'average'`);
  };
  const closed = (through: string) => vi.waitFor(async () => expect(await close(through)).toMatchObject({ ok: true }), { timeout: 40_000, interval: 300 });
  const later = (wait: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
  const soon = (within = 80) => new Promise((resolve) => setTimeout(resolve, Math.random() * within));
  /** Every closing is in one export at most. Those that stand are in one, and all journals together say what stock is worth on the last day that is closed. */
  const allIsIn = async () => {
    expect(await room.make()).toMatchObject({ ok: true, data: { status: 'made' } });
    const exports = await room.rows('erp_accounting_export');
    const taken = exports.flatMap(({ status, closings }) => (status === 'made' ? ((closings as string[] | null) ?? []) : []));
    expect(new Set(taken).size).toBe(taken.length);
    for (const { status, closings } of exports) if (status !== 'made') expect(closings ?? []).toEqual([]);
    const closings = (await room.rows('erp_accounts_closing')).sort((a, b) => Number(new Date(a.created_at)) - Number(new Date(b.created_at)));
    const dayOf = (one: Record<string, any>) => new Date(one.closed_through).toISOString().slice(0, 10);
    const standing = closings.filter((one, i) => !one.reopens && !closings.slice(i + 1).some((later) => later.reopens && dayOf(later) < dayOf(one)));
    expect(standing.map(({ id }) => id).filter((id) => !taken.includes(id))).toEqual([]);
    const [{ booked }] = await room.app.database.query<{ booked: string }>(`select coalesce(sum(coalesce(r.debit, 0) - coalesce(r.credit, 0)), 0) as booked from erp_export_row r join erp_export_file f on f.id = r.export_file
      join erp_accounting_export e on e.id = f.accounting_export where f.sheet = 'cost_journal' and e.status = 'made' and r.booked_for = 'stock'`);
    const [{ worth }] = await room.app.database.query<{ worth: string }>(`select sum(amount) as worth from erp_value_ledger where value_date <= '${dayOf(standing.at(-1)!)}'`);
    expect(Number(booked)).toBe(Number(worth));
  };

  it('beside a closing: the journal is in this export or in the next one', async () => {
    const seen = { 'in this one': 0, 'in the next one': 0 };
    for (let round = 0; round < 20; round++) {
      const through = day(round - 90);
      await used(through, 1 + (round % 3));
      await room.closeThrough(through);
      // The closing is refused until the job has seen the goods, so both are pressed again until it is not. In the first rounds the closing has a start of up to half a second, and in the last ones the export has: a closing that is written before the export has collected everything is in it, and one after that waits.
      const answers: Answer[] = [];
      const made = await vi.waitFor(async () => {
        const [closing, answer] = await Promise.all([later(40 * (round - 12)).then(() => close(through)), later(40 * (12 - round)).then(() => room.make())]);
        answers.push(answer);
        expect(closing).toMatchObject({ ok: true });
        return answer;
      }, { timeout: 40_000, interval: 300 });
      for (const answer of answers) expect(answer, `round ${round} ${said(answer)}`).toMatchObject({ ok: true, data: { status: 'made' } });
      seen[(await room.sheet(made.data.id, 'cost_journal')).length ? 'in this one' : 'in the next one']++;
      await allIsIn();
    }
    console.log('A journal beside a closing:', JSON.stringify(seen));
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
  }, 300_000);

  it('beside a reopening, and closed again with a change', async () => {
    for (let round = 0; round < 20; round++) {
      const through = day(round - 65);
      await used(through, 2);
      await room.closeThrough(through);
      await closed(through);
      const [reopened, made] = await Promise.all([soon().then(() => close(day(round - 66))), soon().then(() => room.make())]);
      expect([said(reopened), said(made)], `round ${round}`).toEqual(['ok', 'ok']);
      // Stock is still closed. What the job writes late counts from that day on.
      await closed(through);
      await allIsIn();
    }
  }, 300_000);

  it('beside Take Back', async () => {
    let takenBack = 0;
    for (let round = 0; round < 20; round++) {
      const through = day(round - 40);
      await used(through, 3);
      await room.closeThrough(through);
      const newest = (await room.rows('erp_accounting_export', { status: 'made' })).sort((a, b) => (a.export_number < b.export_number ? 1 : -1))[0].id as string;
      const [, back] = await Promise.all([soon().then(() => closed(through)), soon().then(() => room.takeBack(newest, managers[1])), soon().then(() => room.make())]);
      if (back.ok) takenBack++;
      else expect(['EXPORT_BUSY', 'EXPORT_NOT_NEWEST'], said(back)).toContain(back.code);
      await vi.waitFor(async () => expect(await room.rows('erp_accounting_export', { busy: true })).toEqual([]), { timeout: 20_000 });
      await allIsIn();
    }
    expect(takenBack).toBeGreaterThan(0);
  }, 300_000);

  it('waits for its turn while somebody reopens, so no journal is made for a day that is open and skipped after that', async () => {
    const [before, exported, later] = [day(-19), day(-18), day(-17)];
    for (const [on, quantity] of [[before, 1], [exported, 2], [later, 3]] as const) {
      await used(on, quantity);
      if (on === later) break;
      await room.closeThrough(on);
      await closed(on);
      if (on === before) await allIsIn();
    }
    await room.closeThrough(later);
    const holder = new Client({ connectionString: room.app.database.url });
    await holder.connect();
    try {
      // The reopening has its turn, and is held where it writes. The export finds the closing, which still counts for it, only when the turn is its own.
      await holder.query('begin; lock table erp_accounts_closing in share mode');
      const waiting = (count: number) =>
        expect.poll(async () => (await room.app.database.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")).length, { timeout: 7_000, interval: 50 }).toBe(count);
      const reopening = close(before);
      await waiting(1);
      const making = room.make();
      await waiting(2);
      await holder.query('commit');
      const [reopened, made] = await Promise.all([reopening, making]);
      expect(reopened).toMatchObject({ ok: true, data: { reopened: before } });
      expect(made).toMatchObject({ ok: true, data: { status: 'made' } });
      expect((await room.rows('erp_accounting_export', { id: made.data.id }))[0].closings ?? []).toEqual([]);
    } finally {
      await holder.end();
    }
    expect(await close(later)).toMatchObject({ ok: true, data: { closed: later } });
    await allIsIn();
  }, 120_000);
});
