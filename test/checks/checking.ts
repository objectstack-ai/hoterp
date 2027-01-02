import { expect } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';

// Without it an app that starts has no jobs; the deployment files set it.
process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';

/** What a test does that checks the kept numbers of its room: presses *Check Now*, lets the job work the check, and rebuilds. */
export const checking = (room: {
  call(by: Role, method: 'GET' | 'POST', path: string, body?: object): Promise<Answer>;
  rows(object: string, where?: Record<string, unknown>): Promise<Record<string, any>[]>;
  stack: { kernel: { getService<T>(name: string): T } };
}) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const remove = (object: string, where: object = { id: { $ne: '' } }) => engine.delete(object, { where, multi: true, ...system });
  return {
    remove,
    /** Before every test. */
    async forgetChecks() {
      for (const object of ['erp_difference', 'erp_check_notice', 'erp_check']) await remove(object);
    },
    /** Answers the open differences: kind, name, kept and worked out. */
    async differences() {
      const { ok, message, data } = await room.call('manager', 'POST', '/actions/erp_check/erp_check_now', { params: {} });
      expect(ok, message).toBe(true);
      await room.stack.kernel.getService<any>('job').trigger('erp_work_on_checks');
      const [check] = await room.rows('erp_check', { check_number: data.check });
      const open = await room.rows('erp_difference', { status: 'open' });
      expect(check).toMatchObject({ status: 'done', found: open.length });
      return open.map(({ kind, record_name, kept, worked_out }) => [kind, record_name, kept, worked_out]).sort();
    },
    /** *Rebuild from the Ledger* on all that is open. */
    async rebuilt(by: Role = 'manager') {
      const _selectedIds = (await room.rows('erp_difference', { status: 'open' })).map(({ id }) => id);
      const { ok, message, data } = await room.call(by, 'POST', '/actions/erp_difference/erp_rebuild', { params: { _selectedIds, note: 'Counted' } });
      expect(ok, message).toBe(true);
      return data;
    },
    /** Makes a kept number wrong underneath. */
    async spoil(object: string, id: string, field: string, by: number) {
      const [row] = await room.rows(object, { id });
      await engine.update(object, { id, [field]: Number(row[field]) + by }, system);
    },
  };
};
