import { ObjectSchema } from '@objectstack/spec/data';

/**
 * How far a repair after an update has come, one row for each (#768): the next run goes on from there, and says what the earlier ones found. Only the job writes and reads it (`src/logic/orders/repair-lines.ts`). No permission set
 * names it, and the API does not serve it: people read the run of the job.
 */
export const Repair = ObjectSchema.create({
  name: 'erp_repair',
  label: 'Repair',
  pluralLabel: 'Repairs',
  description: 'How far a repair after an update has come, and what it found.',
  icon: 'wrench',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  tenancy: { enabled: false }, // one row for the installation, however many organizations it has
  enable: { apiEnabled: false, activities: false, feeds: false },
  nameField: 'key',
  fields: {
    key: { type: 'text', label: 'Key', required: true, maxLength: 100 },
    part: { type: 'number', label: 'Part', scale: 0, required: true, defaultValue: 0 },
    last_id: { type: 'text', label: 'Last Record', maxLength: 100, inlineHelpText: 'The next run goes on after this one.' },
    findings: { type: 'textarea', label: 'Findings' },
    done_at: { type: 'datetime', label: 'Done At' },
  },
  indexes: [{ fields: ['key'], unique: 'global' }],
});
