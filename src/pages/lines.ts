/**
 * The lines of a document on its page, to read. **Edit** then opens the form of the document over the page, with head and lines and one
 * Save. So no action, such as Post, is within reach while something on the screen is not saved.
 *
 * It is the section that does it. Where the platform finds the list of lines directly among the details, Edit turns the page itself into the
 * form and leaves the actions beside it, and they work with what was saved before (hoterp#99). Nothing in an action or a page can tell
 * that something is not saved, so such a page is not to be had.
 *
 * On a wide screen the platform would then put the details into a narrow column beside the tabs: the object says `pinOverview: false`.
 */
export const linesToRead = (list: { objectName: string; relationshipField: string; columns: string[] }, visibleWhen?: string) => ({
  type: 'page:section' as const,
  visibleWhen,
  properties: {
    children: [
      {
        type: 'record:related_list' as const,
        properties: { ...list, sort: [{ field: 'line_number', order: 'asc' as const }], limit: 50, title: 'Lines' },
      },
    ],
  },
});
