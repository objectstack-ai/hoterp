/**
 * Source text for the hooks that delete what goes with an item or a warehouse: `deleteEach(rows, where)`, where `rows` is the object they are on.
 *
 * Each row by itself, in the order of the ids as JavaScript sorts them, which is the order posting takes. ⛔ Never one call for all rows: the
 * database takes them in an order of its own, and the deletion and the first posting of the item could wait for each other.
 */
export const DELETE_EACH = `
      const deleteEach = async (rows, where) => {
        const ids = [];
        for (let some; !some || some.length === 500; ids.push(...some.map(({ id }) => id)))
          some = await rows.find({ where: { ...where, ...(some ? { id: { $gt: some[some.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id'], limit: 500 });
        for (const id of ids.sort((a, b) => (a < b ? -1 : 1))) await rows.delete({ multi: true, where: { ...where, id } });
      };
`;
