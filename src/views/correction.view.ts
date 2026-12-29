import { defineView } from '@objectstack/spec';

/** Nobody opens it. The platform's check wants a list for each object that an entry of the menu names. */
export const CorrectionViews = defineView({
  list: {
    label: 'Proposed Corrections', type: 'grid', data: { provider: 'object', object: 'erp_correction' },
    columns: [{ field: 'document', link: true }, { field: 'document_object' }, { field: 'proposed_date' }, { field: 'counted' }],
  },
});
