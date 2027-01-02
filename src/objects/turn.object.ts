import { ObjectSchema } from '@objectstack/spec/data';

/**
 * What the people of one company do one after another takes the one row of this first: closing the accounts and stock, the journals of an export, and saving a row of *Approvals* (`takeTurn` in `src/logic/accounts/taking-turns.ts`).
 * It says nothing, so nobody who reads or edits something else is told that it was changed (#1019). No permission set names it, and the API does not serve it.
 */
export const Turn = ObjectSchema.create({
  name: 'erp_turn',
  label: 'Turn',
  pluralLabel: 'Turns',
  description: 'The row that whoever closes the accounts or stock holds meanwhile, so that they come one after another.',
  icon: 'lock',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { apiEnabled: false, activities: false, feeds: false },
  nameField: 'key',
  fields: {
    key: { type: 'text', label: 'Key', required: true, maxLength: 100 },
  },
  indexes: [{ fields: ['key'], unique: 'organization' }],
});
