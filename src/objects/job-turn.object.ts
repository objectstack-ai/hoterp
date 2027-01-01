import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Which server is at a job that only one of them may do at a time, one row for each such job (#925). Only the job writes and reads it (`src/logic/one-server.ts`). No permission set names it, and the API does not serve it: people
 * read the runs of the job.
 */
export const JobTurn = ObjectSchema.create({
  name: 'erp_job_turn',
  label: 'Job Turn',
  pluralLabel: 'Job Turns',
  description: 'Which server is at a job that only one of them may do at a time.',
  icon: 'server',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  tenancy: { enabled: false }, // one row for the installation, however many organizations it has
  enable: { apiEnabled: false, activities: false, feeds: false },
  nameField: 'key',
  fields: {
    key: { type: 'text', label: 'Key', required: true, maxLength: 100 },
    holder: { type: 'text', label: 'Held By', maxLength: 100, inlineHelpText: 'The run that has the turn. Empty when none has.' },
    held_until: { type: 'datetime', label: 'Held Until', inlineHelpText: 'The run moves it on while it works. When it has passed, another one takes the turn.' },
    taken_at: { type: 'datetime', label: 'Taken At' },
    asked_again: { type: 'boolean', label: 'Asked Again', defaultValue: false, inlineHelpText: 'The nightly run came while another one was at work: the next one does its work too.' },
  },
  indexes: [{ fields: ['key'], unique: 'global' }],
});
