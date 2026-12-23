import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../fixtures/stock-company';
import { startApp, type Answer, type RunningApp, type User } from '../kit/app';

// One Post against edits, or a delete, of the same document a few milliseconds apart. A document differs when it says something else
// than its ledger rows, or when its ledger rows have no document.
const DOCUMENTS = 60;
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

describe.each([
  { hooks: 'closedStates alone', guards: '0' },
  { hooks: 'the hooks of the trial', guards: '1' },
])('a document changed while it is posted, with $hooks', ({ guards }) => {
  let app: RunningApp;
  let clerk: User;
  let company: Awaited<ReturnType<typeof runCompany>>;

  beforeAll(async () => {
    process.env.TRIAL_GUARDS = guards;
    app = await startApp('test/trials/objectstack.config.ts');
    company = await runCompany(app);
    clerk = company.users.clerk;
    const { movement } = await draft('receipt', 100_000);
    expect((await post(movement)).ok).toBe(true);
  });
  afterAll(() => app?.stop());

  const draft = async (movement_type: string, quantity: number) => {
    const { MAIN } = company.warehouses;
    const kind = movement_type === 'receipt' ? { reason: 'purchase', to_warehouse: MAIN } : { reason: 'sale', from_warehouse: MAIN };
    const movement = (await clerk.create('erp_stock_movement', { movement_type, ...kind })).id;
    const values = { stock_movement: movement, line_number: 1, item: company.items.DESK, quantity, unit: 'H87' };
    return { movement, line: (await clerk.create('erp_stock_movement_line', values)).id };
  };
  const post = (movement: string) => clerk.action('erp_stock_movement', 'erp_post_movement', {}, movement);

  /** Races DOCUMENTS documents, two at a time, and counts those that differ from the ledger and those that were posted. */
  const race = async (against: (movement: string, line: string, round: number) => Promise<Answer>[]) => {
    let next = 0;
    const result = { posted: 0, differ: 0 };
    const worker = async () => {
      for (let round = next++; round < DOCUMENTS; round = next++) {
        const { movement, line } = await draft('issue', 5);
        const [posting] = await Promise.all([post(movement), ...against(movement, line, round)]);
        if (posting.ok) result.posted++;
        const [row] = await app.database.query<{ same: boolean }>(`
          select (m.status is not distinct from 'posted') = (g.id is not null)
            and (g.id is null or (g.reason = m.reason and -g.quantity = l.quantity)) as same
          from (select '${movement}'::text as id) d
          left join erp_stock_movement m on m.id = d.id left join erp_stock_movement_line l on l.stock_movement = d.id
          left join erp_stock_ledger g on g.source_record = d.id`);
        if (row.same !== true) result.differ++;
      }
    };
    await Promise.all([worker(), worker()]);
    console.log(guards === '1' ? 'with hooks' : 'closedStates alone', JSON.stringify(result));
    return result;
  };
  const hold = (differ: number) => (guards === '1' ? expect(differ).toBe(0) : expect(differ).toBeGreaterThan(0));

  const REASONS = ['scrap', 'own_use', 'sample', 'other', 'sale'];
  const TEN = Array.from({ length: 10 }, (_, i) => i);

  it('its reason', async () => {
    const edits = (movement: string, _: string, round: number) =>
      TEN.map(async (i) => {
        await later(i * 25 + (round % 5) * 5);
        return clerk.call('PATCH', `/data/erp_stock_movement/${movement}`, { reason: REASONS[i % 5] });
      });
    hold((await race(edits)).differ);
  });
  it('the quantity of a line', async () => {
    const edits = (_: string, line: string, round: number) =>
      TEN.map(async (i) => {
        await later(i * 25 + (round % 5) * 5);
        return clerk.call('PATCH', `/data/erp_stock_movement_line/${line}`, { quantity: 10 + i });
      });
    hold((await race(edits)).differ);
  });
  it('a line deleted', async () => {
    hold((await race((_, line, round) => [later((round % 30) * 8).then(() => clerk.call('DELETE', `/data/erp_stock_movement_line/${line}`))])).differ);
  });
  it('the whole movement deleted', async () => {
    hold((await race((movement, _, round) => [later((round % 30) * 8).then(() => clerk.call('DELETE', `/data/erp_stock_movement/${movement}`))])).differ);
  });
});
