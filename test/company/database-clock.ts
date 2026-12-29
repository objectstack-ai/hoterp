import type { TestDatabase } from '../kit/database';

/**
 * The server says itself when a record was made. When it was changed last, the database says: on PostgreSQL every change sets `updated_at` to CURRENT_TIMESTAMP, and the numbering of
 * documents has such a column too. The clock of the database cannot be moved for one database alone, and the app compares that moment with the clock of the server: src/logic/costs/waiting.ts for an
 * item that waits for an exchange rate, src/logic/accounts/export.ts for an export that somebody may still be working on. When the clock of the
 * server is months behind that of the database, the one never gets its cost, and the job leaves the other alone for as long.
 *
 * So each table gets a trigger, which writes the day of the story in place of the moment that the database has just taken from its own clock. ⛔ It touches nothing else: what the
 * server wrote is never the same microsecond, and what is kept from before is not either.
 */
export const watchClock = (database: TestDatabase) =>
  database.atOnce(async ({ query }) => {
    await query(`create schema company_test`); // the app looks at public alone
    await query(clockMovedBy(0));
    // The server makes its tables when it starts for the first time.
    await query(`create function company_test.watch() returns event_trigger language plpgsql as $$
      declare made record;
      begin
        for made in select c.oid::regclass as name from pg_event_trigger_ddl_commands() d join pg_class c on c.oid = d.objid
            join pg_attribute a on a.attrelid = c.oid and a.attname = 'updated_at' and a.atttypid = 'timestamptz'::regtype and not a.attisdropped
            where c.relkind = 'r' and not exists (select from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'company_test_clock') loop
          execute format('create trigger company_test_clock before insert or update on %s for each row execute function company_test.clock()', made.name);
        end loop;
      end $$`);
    await query(`create event trigger company_test_watch on ddl_command_end when tag in ('CREATE TABLE', 'ALTER TABLE') execute function company_test.watch()`);
  });

const clockMovedBy = (milliseconds: number) => `create or replace function company_test.clock() returns trigger language plpgsql as $$
  begin
    if new.updated_at = now() then new.updated_at := now() + interval '${milliseconds} milliseconds'; end if;
    return new;
  end $$`;

/** By how much the clock of the server is moved that starts next. */
export const moveClock = (database: TestDatabase, milliseconds: number) => database.query(clockMovedBy(Math.round(milliseconds)));
