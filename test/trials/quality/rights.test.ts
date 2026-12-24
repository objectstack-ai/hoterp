import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../../fixtures/config';
import { bootCompany, type Company, type Role } from '../../fixtures/stock-company';
import { writeFileSync, appendFileSync } from 'node:fs';
const log = (...x: unknown[]) => appendFileSync('/tmp/rights.log', x.map((y) => typeof y === 'string' ? y : JSON.stringify(y)).join(' ') + '\n');
describe('one set writes single fields of an item', () => {
  let stack: VerifyStack; let company: Company & { tokens: Record<Role, string> };
  beforeAll(async () => { writeFileSync('/tmp/rights.log', ''); stack = await bootStack(config); company = await bootCompany(stack); });
  afterAll(() => stack?.stop());
  const call = async (role: Role, method: string, path: string, body?: unknown) => {
    const answer = await stack.apiAs(company.tokens[role], method, `/data/${path}`, body);
    return { status: answer.status, body: await answer.json().catch(() => ({})) as any };
  };
  it('try', async () => {
    const [{ id: keeper }] = await stack.rows('sys_user', { email: 'qualitymanager@example.com' });
    const plan = await call('qualityManager', 'POST', 'erp_inspection_plan', { name: 'LOOK', responsible: keeper });
    log('plan', plan);
    const id = (plan.body.record ?? plan.body.data?.record).id;
    const item = `erp_item/${company.items.DESK}`;
    const see = async (what: string) => { const [r] = await stack.rows('erp_item', { id: company.items.DESK }); log(what, r.name, r.inspect_when_received, r.active); };
    for (const role of ['qualityManager', 'masterData', 'clerk'] as Role[]) {
      const a = await call(role, 'PATCH', item, { inspect_when_received: id }); log(role, 'plan', a.status, a.body.error ?? a.body.code ?? '', a.body.message ?? ''); await see(role);
      const b = await call(role, 'PATCH', item, { name: `By ${role}` }); log(role, 'name', b.status, b.body.error ?? b.body.code ?? ''); await see(role);
      const c = await call(role, 'PATCH', item, { name: `Both ${role}`, inspect_when_received: null }); log(role, 'both', c.status, c.body.error ?? c.body.code ?? ''); await see(role);
    }
    const [md] = await stack.rows('sys_user', { email: 'masterdata@example.com' });
    await stack.seed('sys_user_permission_set', [{ user_id: md.id, permission_set: 'erp_quality_manager' }]);
    const d = await call('masterData', 'PATCH', item, { name: 'Both sets', inspect_when_received: id }); log('both sets', d.status, d.body.error ?? ''); await see('both sets');
    for (const role of ['employee', 'purchasing', 'masterData'] as Role[]) {
      log(role, 'reads', (await call(role, 'GET', item + '?expand=inspect_when_received')).body.record?.inspect_when_received, (await call(role, 'GET', item)).body.record?.inspect_when_received);
    }
    const made = await call('qualityManager', 'POST', 'erp_item', { code: 'X', name: 'X', base_unit: 'H87' }); log('qm creates item', made.status);
    const madeMd = await call('masterData', 'POST', 'erp_item', { code: 'Y', name: 'Y', base_unit: 'H87' }); log('md creates item', madeMd.status);
    expect(1).toBe(1);
  }, 120000);
});
