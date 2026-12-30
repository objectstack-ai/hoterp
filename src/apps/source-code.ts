import release from '../../package.json' with { type: 'json' };

/**
 * Where *Home › Source Code* leads: the source of the version that is running, which its tag has. Between two releases, `main` still names the last one.
 * ⚠️ Whoever hands on a changed HotERP, or hosts one for unrelated companies, puts the address of their own source here, and into `test/menu-and-pages.test.ts`. A company that changes HotERP
 * for its own business need not (`LICENSE-EXCEPTION.md`, 2).
 */
export const SOURCE_CODE = `https://github.com/objectstack-ai/hoterp/tree/v${release.version}`;
