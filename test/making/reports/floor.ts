import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { openJobs } from '../work-orders/jobs';

type Row = Record<string, any>;
type By = Role | User;
type Work = [order: string, number: number, good_quantity: number, scrapped?: number, others?: Row, by?: By];

/** The shop floor as the examples write it: "Assemble 6" is `did(order, 10, 6)`, "Check 4 + 1" is `did(order, 20, 4, 1)`. */
export const openFloor = async (...app: Parameters<typeof openJobs>) => {
  const jobs = await openJobs(...app);
  const { press, create, operation, rows, idOf } = jobs;
  /** What a button answers, and fails the test when it is refused. */
  const good = async (answer: Promise<Answer>) => {
    const { ok, code, message, data } = await answer;
    assert.ok(ok, `${code} ${message}`);
    return data?.result ?? data;
  };
  const scrap = (scrapped_quantity: number) => (scrapped_quantity ? { scrapped_quantity, scrap_reason: 'work' } : {});
  /** Report on a row of *To Do*. */
  const report = async (...[order, number, good_quantity, scrapped = 0, others = {}, by = 'shopFloor']: Work) =>
    press('erp_work_order_operation', 'erp_report_operation', (await operation(order, number)).id, by, { good_quantity, ...scrap(scrapped), ...others });
  /** A report entered as a document. Answers its id. */
  const draftReport = async (...[work_order, number, good_quantity, scrapped = 0, others = {}, by = 'shopFloor']: Work): Promise<string> =>
    (await create(by, 'erp_production_report', { work_order, operation: (await operation(work_order, number)).id, good_quantity, ...scrap(scrapped), ...others })).id;
  const postReport = (id: string, by: By = 'shopFloor') => press('erp_production_report', 'erp_post_production_report', id, by);
  const floor = {
    good,
    report,
    draftReport,
    postReport,
    did: (...work: Work) => good(report(...work)),
    /** Entered as a document for another day, and posted. */
    dated: async (report_date: string, ...[order, number, pieces, scrapped, others, by]: Work) =>
      postReport(await draftReport(order, number, pieces, scrapped, { report_date, ...others }, by), by),
    start: async (order: string, number: number, by: By = 'shopFloor') => press('erp_work_order_operation', 'erp_start_operation', (await operation(order, number)).id, by),
    stop: (id: string, by: By = 'shopFloor') => press('erp_production_report', 'erp_stop_work', id, by),
    reverse: (id: string, report_date?: string, by: By = 'production') => press('erp_production_report', 'erp_reverse_production_report', id, by, report_date ? { report_date } : {}),
    reportOf: async (id: string) => (await rows('erp_production_report', { id }))[0],
    /** Good, scrapped, minutes, ready and left to do of an operation. */
    progress: async (order: string, number: number) => {
      const step = await operation(order, number);
      return ['good_quantity', 'scrapped_quantity', 'minutes_reported', 'ready_quantity', 'left_to_do_quantity'].map((field) => Number(step[field] ?? 0));
    },
    /** The batches of an item: number, made on, expires on. */
    batchesOf: async (item: string) => {
      const found = await rows('erp_batch', { item: idOf(item) });
      for (const { id, batch_number } of found) jobs.know(batch_number, id);
      const dayOf = (value: unknown) => (value ? String(value).slice(0, 10) : null);
      return Object.fromEntries(found.map(({ batch_number, made_on, expires_on }) => [batch_number, [dayOf(made_on), dayOf(expires_on)]]));
    },
  };
  return { ...jobs, ...floor };
};
export type Floor = Awaited<ReturnType<typeof openFloor>>;

export const refused = (code: string, message?: unknown) => ({ ok: false, code, ...(message ? { message } : {}) });
