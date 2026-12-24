import assert from 'node:assert/strict';
import { PartsBroughtBackByMachine, PartsTakenByMachine } from '../../../src/reports/index';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import type { Workshop } from '../workshop';

/** Quantities by item code. */
export type Goods = Record<string, number>;

/** What a test of rules 172 and 173 needs on top of the workshop: Ask for Parts, what it made, and the two numbers. */
export const asking = (room: Workshop) => {
  const partNamed = async (job: string, item: string) =>
    (await room.partsOf('erp_maintenance_job', job)).find((part) => room.codeOf(part.item) === item) ?? assert.fail(`No part ${item}`);

  /** The rows of a dataset for one machine or one job, as whoever asks sees them. */
  const numbers = (by: Role, dataset: string, measure: string, dimensions: string[], about: Record<string, string>) =>
    room.call(by, 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions, measures: [measure], runtimeFilter: about } });
  const byItem = async (report: typeof PartsTakenByMachine, about: Record<string, string>): Promise<Goods> => {
    const [measure] = report.values!;
    const answer = await numbers('technician', report.dataset!, measure, ['item_code', 'unit'], about);
    assert.ok(answer.ok, answer.message);
    return Object.fromEntries(answer.data.rows.map((row: Record<string, unknown>) => [row.item_code, Number(row[measure])]));
  };
  const both = async (about: Record<string, string>) => {
    const [taken, broughtBack] = [await byItem(PartsTakenByMachine, about), await byItem(PartsBroughtBackByMachine, about)];
    const used = Object.fromEntries(Object.keys({ ...taken, ...broughtBack }).sort()
      .map((item): [string, number] => [item, Math.round(((taken[item] ?? 0) - (broughtBack[item] ?? 0)) * 1e5) / 1e5]).filter(([, quantity]) => quantity !== 0));
    return { taken, broughtBack, used };
  };

  return {
    ask: (job: string, by: Role | User = 'technician', warehouse = 'MAIN') =>
      room.press('erp_maintenance_job', 'erp_ask_for_maintenance_parts', job, by, { from_warehouse: room.idOf(warehouse) }),
    /** The drafts that were made for a job, in order of their numbers, each with its lines: `[['BELT', 1]]`. */
    async draftsOf(job: string) {
      const drafts = (await room.rows('erp_stock_movement', { maintenance_job: job, status: 'draft' })).sort((a, b) => (a.movement_number < b.movement_number ? -1 : 1));
      return Promise.all(drafts.map(async ({ id }) =>
        (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number).map((line): [string, number] => [room.codeOf(line.item)!, Number(line.quantity)])));
    },
    partNamed,
    addPart: (job: string, item: string, quantity: number, more: Record<string, unknown> = {}, by: Role | User = 'technician') =>
      room.call(by, 'POST', '/data/erp_maintenance_job_part', { maintenance_job: job, item: room.idOf(item), quantity, ...more }),
    changePart: (id: string, values: Record<string, unknown>, by: Role | User = 'technician') => room.call(by, 'PATCH', `/data/erp_maintenance_job_part/${id}`, values),
    removePart: (id: string, by: Role | User = 'technician') => room.call(by, 'DELETE', `/data/erp_maintenance_job_part/${id}`),
    /** By the stock manager: a stock clerk deletes the drafts that they made themselves, and a technician made these. */
    remove: (movement: string, by: Role | User = 'manager') => room.call(by, 'DELETE', `/data/erp_stock_movement/${movement}`),
    removeLine: (line: string, by: Role | User = 'clerk') => room.call(by, 'DELETE', `/data/erp_stock_movement_line/${line}`),
    numbers,
    onJob: (job: string) => both({ maintenance_job: job }),
    onMachine: (code: string) => both({ equipment: room.idOf(code) }),
  };
};
