import release from '../../package.json' with { type: 'json' };

/**
 * Where *Home › Source Code* leads: the source of the version that is running, which its tag has. Between two releases, `main` still names the last one.
 * ⚠️ Whoever hands on or hosts a HotERP they changed puts the address of their own source here. Section 13 of the AGPL asks that of whoever lets others use a changed version.
 */
export const SOURCE_CODE = `https://github.com/objectstack-ai/hoterp/tree/v${release.version}`;
