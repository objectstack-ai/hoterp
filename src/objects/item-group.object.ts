import { ObjectSchema } from '@objectstack/spec/data';

/** A tree of groups, for filtering, for reports and for loading part of a warehouse into a count. */
export const ItemGroup = ObjectSchema.create({
  name: 'erp_item_group',
  label: 'Item Group',
  pluralLabel: 'Item Groups',
  description: 'Groups items for lists, reports and counts. A group can sit inside another.',
  icon: 'folder-tree',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'parent_group'],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 100 },
    parent_group: {
      type: 'tree',
      label: 'Belongs To',
      reference: 'erp_item_group',
      deleteBehavior: 'restrict',
      inlineHelpText: 'Leave empty for a group at the top.',
    },
  },
});
