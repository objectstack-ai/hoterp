/** What is read of an object here. */
interface Grouped {
  fieldGroups?: { key: string; fields?: string[] }[];
}

/**
 * The fields that a customer has added to a document (hoterp#326). A page that names its groups one by one shows only those, so what was written into a field of the
 * customer's own could not be seen after saving. This section draws every field that no other section of its block draws. It takes no room where there is none.
 */
export const OWN_FIELDS = { group: '*' } as const;

/**
 * The fields below the lines of a document, the customer's own ones last. The platform looks only at the sections of one block, and the groups above the lines are in another
 * one: so their fields are named here as shown already. A field that an extension places into one of the groups `above` is therefore shown twice, there and here.
 */
export const fieldsBelow = ({ fieldGroups = [] }: Grouped, { above, below }: { above: string[]; below: string[] }) => ({
  type: 'record:details' as const,
  properties: {
    hideFields: fieldGroups.filter(({ key }) => above.includes(key)).flatMap(({ fields = [] }) => fields),
    sections: [...below.map((group) => ({ group })), OWN_FIELDS],
  },
});
