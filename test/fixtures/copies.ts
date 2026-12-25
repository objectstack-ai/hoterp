type Query = (text: string) => Promise<Record<string, unknown>[]>;

/**
 * Copies a record so many times past the app, in words that SQLite and PostgreSQL both understand: for tests that need more than a thousand of something. The copies have
 * the ids `<name>1`, `<name>2` and so on. `values` are expressions of SQL for what differs from one to the next, in which `i` is the number of the copy.
 */
export const copyRecord = async (query: Query, object: string, of: string, name: string, times: number, values: Record<string, string>) => {
  const [record] = await query(`select * from ${object} where id = '${of}'`);
  const written = { id: `'${name}' || i`, ...values };
  const same = Object.keys(record).filter((field) => record[field] != null && !(field in written));
  await query(`
    insert into ${object} (${[...Object.keys(written), ...same].join(', ')})
    with recursive numbers (i) as (select 1 union all select i + 1 from numbers where i < ${times})
    select ${[...Object.values(written), ...same.map((field) => `r.${field}`)].join(', ')} from ${object} r, numbers where r.id = '${of}'`);
};
