import release from '../../package.json' with { type: 'json' };

/**
 * Where *Master Data › Source Code* leads: the source of the version that is running, which its tag has. Between two releases, `main` still names the last one.
 * ⚠️ Whoever changes HotERP puts the address of their own source here, and into `test/menu-and-pages.test.ts`.
 */
export const SOURCE_CODE = `https://github.com/objectstack-ai/hoterp/tree/v${release.version}`;
