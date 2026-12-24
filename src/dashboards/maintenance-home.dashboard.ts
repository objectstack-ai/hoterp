import type { Dashboard } from '@objectstack/spec/ui';

const UNFINISHED = { status: { $in: ['open', 'in_progress'] } };

/**
 * Where technicians and whoever plans maintenance begin. A click on a number lists exactly the records it counted. A job can be in two of them, such as an overdue
 * repair on a machine that stands still. *Meters not read for 30 days* comes with part 6E-2, in the empty place at the right.
 */
export const MaintenanceHome: Dashboard = {
  name: 'erp_maintenance_home',
  label: 'Equipment Overview',
  description: 'Machines that stand still, and the repairs and the maintenance that wait.',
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
  ],
};
