interface LinesToRead {
  objectName: string;
  relationshipField: string;
  /** The field of this record that `relationshipField` has, where it is not the id. */
  relationshipValueField?: string;
  columns: string[];
  /** Where a document has several tables, each says how it is called and what orders it. */
  title?: { en: string; 'zh-Hans': string };
  sortBy?: string | string[];
  /** Which of the lines, where two tables show some each. */
  filter?: ({ field: string; operator: 'not_equals'; value: string } | { field: string; operator: 'in'; value: string[] })[];
}

/**
 * The lines of a document on its page, to read. **Edit** then opens the form of the document over the page, with head and lines and one
 * Save. So no action, such as Post, is within reach while something in that form is not saved.
 *
 * It is the section that does it. Where the platform finds the list of lines directly among the details, Edit turns the page itself into the
 * form and leaves the actions beside it, and they work with what was saved before (hoterp#99). Nothing in an action or a page can tell
 * that something is not saved, so such a page is not to be had.
 *
 * A single value can still be changed on the page itself, with the pencil or in the tab of the lines. The platform saves it when its field
 * is left, so pressing an action saves it first. The action does not wait for that save: over a slow connection it can still work with the
 * old value, and the field then says that it was not saved.
 *
 * On a wide screen the platform would then put the details into a narrow column beside the tabs: the object says `pinOverview: false`.
 */
export const linesToRead = (
  { sortBy = 'line_number', title = { en: 'Lines', 'zh-Hans': '明细' }, ...list }: LinesToRead,
  visibleWhen?: string,
) => ({
  type: 'page:section' as const,
  visibleWhen,
  properties: {
    children: [
      {
        type: 'record:related_list' as const,
        properties: { ...list, sort: [sortBy].flat().map((field) => ({ field, order: 'asc' as const })), limit: 50, title },
      },
    ],
  },
});

/**
 * The same where a line can name a shelf. The platform shows every column that is named, so there is one table for a document whose warehouse has shelves and one for the others, as on the slips. A movement
 * that is no transfer has no second shelf.
 */
export const linesWithShelves = (list: LinesToRead, { onShelves = 'record.on_shelves', visibleWhen }: { onShelves?: string; visibleWhen?: string } = {}) => {
  const without = (...names: string[]) => ({ ...list, columns: list.columns.filter((name) => !names.includes(name)) });
  const when = (condition: string) => (visibleWhen ? `(${visibleWhen}) && ${condition}` : condition);
  const transfer = list.columns.includes('to_shelf');
  return [
    linesToRead(without('shelf', 'to_shelf'), when(`${onShelves} != true`)),
    linesToRead(without('to_shelf'), when(`${onShelves} == true${transfer ? " && record.movement_type != 'transfer'" : ''}`)),
    ...(transfer ? [linesToRead(list, when(`${onShelves} == true && record.movement_type == 'transfer'`))] : []),
  ];
};
