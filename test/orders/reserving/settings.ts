import type { Answer } from '../../kit/app';

interface Room {
  rows(object: string, where?: Record<string, unknown>): Promise<Record<string, any>[]>;
  call(by: 'masterData', method: string, path: string, body?: unknown): Promise<Answer>;
  /** Of a company in this process, which begins without any data. The built app has the row. */
  stack?: { seed(object: string, rows: Record<string, unknown>[]): Promise<unknown> };
}

/** Settings, *reserve at most n days ahead*: null for every order, however far ahead (rule 266 of docs/stages/05/design.md). */
export const reserveAhead = async ({ rows, call, stack }: Room, days: number | null) => {
  let [settings] = await rows('erp_settings', {});
  if (!settings) {
    if (days === null) return;
    await stack!.seed('erp_settings', [{ key: 'settings' }]);
    [settings] = await rows('erp_settings', {});
  }
  const { ok, message } = await call('masterData', 'PATCH', `/data/erp_settings/${settings.id}`, { reserve_days_ahead: days });
  if (!ok) throw new Error(message);
};
