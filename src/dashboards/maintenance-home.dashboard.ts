import type { Dashboard } from '@objectstack/spec/ui';

const UNFINISHED = { status: { $in: ['open', 'in_progress'] } };

/**
 * Where technicians and whoever plans maintenance begin. A click on a number lists exactly the records it counted. A job can be in two of them, such as an overdue
 * repair on a machine that stands still.
 */
export const MaintenanceHome: Dashboard = {
  name: 'erp_maintenance_home',
  label: 'Equipment Overview',
  description: 'Machines that stand still, the repairs and the maintenance that wait, and meters that nobody reads.',
  columns: 12,
  widgets: [
    {
      id: 'machines_standing_still',
      type: 'metric',
      title: 'Machines Standing Still',
      dataset: 'erp_equipment',
      values: ['standing_still'],
      filter: { standing_still_since: { $ne: null } },
      colorVariant: 'danger',
      layout: { x: 0, y: 0, w: 3, h: 2 },
    },
    {
      id: 'open_repairs',
      type: 'metric',
      title: 'Open Repairs',
      dataset: 'erp_maintenance_job',
      values: ['jobs'],
      filter: { ...UNFINISHED, kind: 'repair' },
      layout: { x: 3, y: 0, w: 3, h: 2 },
    },
    {
      // Every job that is overdue, a repair with a day of its own too: the list *Overdue*.
      id: 'overdue_jobs',
      type: 'metric',
      title: 'Overdue Maintenance',
      dataset: 'erp_maintenance_job',
      values: ['jobs'],
      filter: { ...UNFINISHED, overdue: true },
      colorVariant: 'warning',
      layout: { x: 6, y: 0, w: 3, h: 2 },
    },
    {
      // Only machines with an active plan by run: without readings such a plan makes no job, and nobody would notice. One that was never read counts too.
      id: 'meters_not_read',
      type: 'metric',
      title: 'Meters Not Read for 30 Days',
      dataset: 'erp_equipment',
      values: ['meters'],
      filter: { active: true, meter_needed: true, $or: [{ meter_read_on: null }, { meter_read_on: { $lte: '{30_days_ago}' } }] },
      colorVariant: 'warning',
      layout: { x: 9, y: 0, w: 3, h: 2 },
    },
  ],
};
