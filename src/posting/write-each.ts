/**
 * Source text for the hooks that write every row of an item: `writeEach(rows, item, values)`, where `rows` is the object they are on.
 *
 * Each row by itself, in the order of the ids as JavaScript sorts them, which is the order posting takes. ⛔ Never one write for all rows, and never
 * in the order the database sorts them: most databases put the id "a" before "B", and JavaScript "B" before "a". Two that go over the same rows could
 * then wait for each other.
 */
export const WRITE_EACH = `
  const writeEach = async (rows, item, values) => {
    const ids = [];
    for (let some; !some || some.length === 500; ids.push(...some.map(({ id }) => id)))
      some = await rows.find({ where: { item, ...(some ? { id: { $gt: some[some.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id'], limit: 500 });
    // By id alone the platform reads each row again for its formulas, with its item, warehouse and batch, which takes as long again.
    for (const id of ids.sort((a, b) => (a < b ? -1 : 1))) await rows.update(values, { multi: true, where: { id, item } });
  };
`;
