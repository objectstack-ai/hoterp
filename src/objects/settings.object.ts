import { ObjectSchema } from '@objectstack/spec/data';

/**
 * What a company decides once for HotERP, in one row. Every stage that has something to ask adds a field group of its own here. A row that is missing means that
 * nothing is set, so whoever reads it goes on without. The seed in src/data/settings.ts makes the row on every installation, and `key` keeps it the only one.
 */
export const Settings = ObjectSchema.create({
  name: 'erp_settings',
  label: 'HotERP Settings',
  pluralLabel: 'HotERP Settings',
  description: 'What the company decides once for HotERP. Its language, time zone and currency are in the settings of the platform.',
  icon: 'settings',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'key',
  enable: { clone: false, apiMethods: ['get', 'list', 'update'] }, // the one row is there from the start
  highlightFields: ['main_warehouse', 'reserve_days_ahead'],
  fieldGroups: [{ key: 'planning', label: 'Planning', fields: ['main_warehouse', 'too_early_days', 'less_needed_percent', 'reserve_days_ahead'] }],
  fields: {
    // One option, so that the only row has a name that is translated.
    key: {
      type: 'select',
      label: 'Settings',
      required: true,
      readonly: true,
      defaultValue: 'settings',
      options: [{ value: 'settings', label: 'Settings of the Company' }],
    },
    // docs/stages/05/design.md, *Master data* and rules 252, 261 and 266
    main_warehouse: {
      type: 'lookup',
      label: 'Main Warehouse for Planning',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'What planning suggests comes into this warehouse. Unless a warehouse says otherwise, it is planned together with this one. Nothing is planned while this is empty.',
    },
    too_early_days: {
      type: 'number',
      label: 'Too Early by More Than (Days)',
      scale: 0,
      min: 0,
      max: 999,
      defaultValue: 7,
      inlineHelpText: 'A message says when something on order comes so many days before it is needed. Empty: never.',
    },
    less_needed_percent: {
      type: 'percent',
      label: 'Less Needed by More Than',
      precision: 5,
      scale: 2,
      min: 0,
      max: 100,
      defaultValue: 5,
      required: true,
      percentDisplay: 'plain',
      inlineHelpText: 'A message says when so much less is needed than is on order, in percent of what is on order.',
    },
    reserve_days_ahead: {
      type: 'number',
      label: 'Reserve at Most Ahead (Days)',
      scale: 0,
      min: 1,
      max: 999,
      inlineHelpText: 'Stock is held only for orders that are due within so many days, and for later ones when their day has come near. Reserve on an order takes stock whatever its day. Orders follow a change here within ten minutes. Empty: for all orders.',
    },
  },
  indexes: [{ fields: ['key'], unique: 'organization' }],
});
