/**
 * The item's code beside the link to the item, to sort a list by: the platform sorts by the id where a column is a link
 * (docs/stages/01/design.md, *Stock*). Whoever creates such a row writes it, and an item whose code changes writes it again: posting on a balance,
 * and the hooks of a reorder level, a price and a supplier item. Give it an index of its own.
 */
export const storedItemCode = {
  type: 'text' as const,
  label: 'Item Code',
  readonly: true,
};
