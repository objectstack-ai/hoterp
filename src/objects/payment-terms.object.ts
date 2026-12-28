import { ObjectSchema } from '@objectstack/spec/data';

/** When a bill is due (rule 54). */
export const PaymentTerms = ObjectSchema.create({
  name: 'erp_payment_terms',
  label: 'Payment Terms',
  pluralLabel: 'Payment Terms',
  description: 'How long after the bill date a bill is due.',
  icon: 'calendar-clock',
  color: 'amber',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'days', 'from_end_of_month'],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 100 },
    days: { type: 'number', label: 'Days', required: true, defaultValue: 30, scale: 0, min: 0, max: 3650, inlineHelpText: 'A bill is due so many days after its date.' },
    from_end_of_month: {
      type: 'boolean', label: 'From the End of the Month', defaultValue: false, inlineHelpText: "The days are counted from the last day of the month of the bill's date.",
    },
  },
});
