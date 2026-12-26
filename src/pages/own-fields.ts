/**
 * The fields that a customer has added to a document (hoterp#326). A page that names its groups one by one shows only those, so what was written into a field of the
 * customer's own could not be seen after saving. This section draws every field that no other section of its block draws. It takes no room where there is none.
 * It is for a page whose groups are all in one block.
 */
export const OWN_FIELDS = { group: '*' } as const;

/**
 * The same for a page with groups above and below its lines, as a block of its own after the last of them. The platform looks only at the sections of one block
 * (objectstack-ai/objectstack#45872), so the fields of our groups are named here as shown already.
 *
 * ⛔ Not in the block of the groups below the lines: `hideFields` counts for every section of its block, and a field of ours that an administrator moves there from a group
 * above, under Field layout in App Studio, would be on no part of the page.
 *
 * A field of the customer's own that is in one of our groups, moved there under Field layout or placed by an extension, is shown twice: in that group and here.
 */
export const ownFieldsOf = ({ fieldGroups = [] }: { fieldGroups?: { fields?: string[] }[] }) => ({
  type: 'record:details' as const,
  properties: { hideFields: fieldGroups.flatMap(({ fields = [] }) => fields), sections: [OWN_FIELDS] },
});
