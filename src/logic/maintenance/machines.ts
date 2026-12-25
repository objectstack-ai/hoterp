import type { AppRecord } from '@objectstack/spec/data';

export type Machine = AppRecord<'erp_equipment'>;
export type Job = AppRecord<'erp_maintenance_job'>;
export type Plan = AppRecord<'erp_maintenance_plan'>;

/** What messages call a machine. */
export const machineOf = ({ name, code }: { name: string; code: string }) => name + ' (' + code + ')';

/** The states in which a job can still be worked on. */
export const UNFINISHED: ('open' | 'in_progress')[] = ['open', 'in_progress'];
export const isUnfinished = ({ status }: Pick<Job, 'status'>) => status === 'open' || status === 'in_progress';
export const isClosed = ({ status }: { status?: Job['status'] }) => status === 'done' || status === 'cancelled';
