/** The fields that name a shelf: rule 383 of docs/stages/07/design.md. */

/**
 * A shelf of the warehouse that this path names on the record being edited. `active` where goods come onto it, `listed` where the page of the shelf lists these records. ⛔ The picker only offers these: whether a line may name the shelf is checked when it is saved and again at Post
 * (src/logic/shelves/shelf-on-line.ts).
 */
export const onShelf = (warehouse: string, { active = false, label = 'Shelf', listed = false }: { active?: boolean; label?: string; listed?: boolean } = {}) => ({
  type: 'lookup' as const,
  label,
  reference: 'erp_shelf',
  deleteBehavior: 'restrict' as const,
  descriptionField: 'path',
  ...(listed ? {} : { relatedList: false as const }),
  lookupFilters: [{ field: 'warehouse', operator: 'eq' as const, value: { $record: warehouse } }, ...(active ? [{ field: 'active', operator: 'eq' as const, value: true }] : [])],
});

/** The place of the line's shelf in the walking order (rule 382), written when the line is saved, for the prints: a list is sorted by a stored field of its own object only. */
export const shelfPlace = { type: 'text' as const, label: 'Place of the Shelf', readonly: true, hidden: true, defaultValue: '000000', maxLength: 600 };

/** The shelf of a record that no person writes. */
export const keptShelf = { type: 'lookup' as const, label: 'Shelf', reference: 'erp_shelf', readonly: true, deleteBehavior: 'restrict' as const, descriptionField: 'path' };
