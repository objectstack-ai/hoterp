/**
 * The item's code beside the link to the item, to sort a list by: the platform sorts by the id where a column is a link
 * (docs/stages/01/design.md, *Stock*). `src/hooks/stored-item-code.hook.ts` writes it, and nobody else. Give it an index of its own.
 */
export const storedItemCode = {
  type: 'text' as const,
  label: 'Item Code',
  readonly: true,
  maxLength: 50,
};
