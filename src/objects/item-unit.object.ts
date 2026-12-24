import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';

/**
 * Another unit an item is handled in, such as a box of 200 pieces.
 *
 * PLATFORM-CANDIDATE: conversion between units at write is asked of the platform in objectstack-ai/objectstack#44152.
 */
export const ItemUnit = ObjectSchema.create({
  name: 'erp_item_unit',
  label: 'Item Unit',
  pluralLabel: 'Item Units',
  description: 'Other units an item is received, issued and counted in, and how many base units each holds.',
  icon: 'box',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'unit',
  highlightFields: ['item', 'unit', 'base_units_per_unit', 'barcode'],
  fields: {
    item: {
      type: 'master_detail',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'cascade',
      readonlyWhen: P`true`, // set on create, then fixed
      inlineEdit: 'form', // in a grid the unit is typed as a code; its own form has the list of units
      inlineTitle: 'Other Units',
      relatedListTitle: 'Other Units',
      relatedListColumns: ['unit', 'base_units_per_unit', 'barcode'],
    },
    unit: {
      type: 'text',
      label: 'Unit',
      required: true,
      unitConfig: { unitMode: 'code' },
      readonlyWhen: P`true`, // set on create, then fixed
    },
    base_units_per_unit: {
      ...QUANTITY,
      label: 'Holds (Base Units)',
      required: true,
      min: 0.00001,
      inlineHelpText: 'How many base units one of this unit holds: 200 for a box of 200 pieces. A change counts for documents posted afterwards.',
    },
    barcode: { type: 'text', label: 'Barcode', unique: 'organization', maxLength: 100 },
  },
  validations: [atMostFiveDecimals('base_units_per_unit', 'What the unit holds')],
  indexes: [{ fields: ['item', 'unit'], unique: 'organization' }],
});
