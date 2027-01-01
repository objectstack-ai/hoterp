import { defineAction } from '@objectstack/spec/ui';
import { servicesElsewhere } from '../logic/accounts/services-elsewhere.js';
import { refusals } from '../posting/refusals.js';

/** Rule 293 of docs/stages/05/design.md: the bills of outside work belong on the account of production, or what is made never comes out even there. */
export const ServicesElsewhere = defineAction({
  name: 'erp_services_elsewhere',
  label: 'Accounts of Outside Work',
  objectName: 'erp_settings',
  icon: 'factory',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  description: 'Lists the services of outside operations whose bills are booked to another account than production.',
  resultDialog: {
    title: 'Accounts of Outside Work',
    description:
      'What outside work costs is on the account for production, so the bills for it belong there too. Give the item group of each of these services the account for production as its account for purchases. Nothing listed: every service of outside operations is booked there.',
    acknowledge: 'Close',
    fields: [
      { path: 'production', label: 'Account for Production', format: 'text' },
      { path: 'services', label: 'Booked Elsewhere', format: 'table', columns: [{ path: 'service', label: 'Service' }, { path: 'name', label: 'Name' }, { path: 'group', label: 'Item Group' }, { path: 'account', label: 'Account for Purchases' }] },
    ],
  },
  refusals: refusals('NOT_ALLOWED'),
  handler: servicesElsewhere,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
