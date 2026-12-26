# Taking another version of the platform

HotERP names one exact version of ObjectStack, and everything in the repository belongs to that version. This page says what changes with it, what is
checked before it is merged, and how a commit of the platform is tried that is not published. [#275](https://github.com/objectstack-ai/hoterp/pull/275)
did it once and is the example.

One pull request takes one version. When it crosses a major version, the `objectstack-upgrade` skill leads through it and Fable reviews it
([`AGENTS.md`](../AGENTS.md), *Changes and review*).

## What changes together

| Where | What |
|---|---|
| `package.json`, `pnpm-lock.yaml` | every `@objectstack/*` package on the same exact version, without `^` |
| `Dockerfile` | the version of the runtime image. A `next` has no image, so the installation with Docker works on official versions only |
| `.claude/skills`, `skills-lock.json` | the platform's skills of that version, see below |
| `README.md`, [`ROADMAP.md`](ROADMAP.md), the designs, the manual | what they say of the version in use and of what the platform lacks. A page of the manual changes in both languages |
| `apps/site/content/readme`, `apps/site/lib/home/zh.tsx` | the same sentences of the README and the roadmap in Chinese, as the website shows them |
| `.changeset/` | what the customer's administrator notices |

To find what is said of a version: `git grep -nE '19\.0\.0|0\.0\.0-next|on .next.' -- '*.md' '*.ts' '*.tsx' Dockerfile`. ⛔ What was **measured** on a version
keeps the name of that version. Only what is said of today changes.

The skills are brought in by the command of the `objectstack-project` skill, after `pnpm install`:

```bash
npx skills@1.7.2 experimental_sync --agent claude-code --copy -y
```

`os skills update` refuses here: it only knows skills that `os skills install` has written, and ours are kept by `skills-lock.json`.

## What to look for in the code

1. Read the `CHANGELOG.md` of the packages between the two versions, breaking changes first.
2. `git grep -n PLATFORM-GAP` lists what waits for the platform. Open the card that each one names. When its repair is in the new version, **the way
   around it goes, together with the test that held it**, and the tables of what the platform lacks in the designs of the stages are corrected. A repair
   that is merged is not yet in the version: look in the installed package or try it.
3. Go through the open issues here that wait for the platform. Try each one, and close it or say what is still missing.
4. A new warning about our metadata is repaired in the metadata, ⛔ never silenced.

## What is checked before it is merged

1. **All checks of CI** are green.
2. **An update of a filled database.** Fill a database on the version before: the demo company, or the examples of a stage, with posted documents and open
   orders. Copy it, start the new build on the copy and compare every `erp_` table row by row before anybody works in it: every row is the same.
   How: [the scripts](stages/02/acceptance/scripts/README.md#an-update-of-a-filled-database). New columns are
   named in the pull request. Afterwards somebody posts and reverses in the updated company, and on hand still equals the sum of the ledger.
3. **Numbers typed key by key.** 1.05, 0.05, 10.005 and 100.007 go into the lines of a movement, a count and an order, in *New* and in *Edit*, and
   are read back through the API. `pnpm test:browser typing` does this on a computer and on a phone; CI runs it too.
4. **The heavy load**, beside the version before, on the same machine: [how it is run and what it is held to](stages/02/acceptance/scripts/README.md).

Write the result of each into the pull request, with the commit and both versions. What counts for a release is tried on the published packages.

## A commit of the platform that is not published

To learn early whether a repair helps, HotERP can run on any commit of [objectstack](https://github.com/objectstack-ai/objectstack). Use a clone of
the platform and **a copy of HotERP of its own**. ⛔ Neither its `package.json` nor its lock file is ever committed.

1. In the clone, at that commit:

   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   pnpm console:build                                  # ⚠ without it the screens are missing, or those of an older build
   node scripts/publish-smoke-pack.mjs /tmp/platform   # packs every package that would be published
   ```

   On a machine with less than 16 GB, add `--concurrency=2` to both builds. A build that ends with 137 ran out of memory.
2. Start a registry of your own, such as `verdaccio`, and publish all of `/tmp/platform/*.tgz` into it. Five things go wrong easily:
   - The packages carry the number of the last official version, which npm has too. Set the registry up so that `@objectstack/*`, `@object-ui/*` and
     `create-objectstack` are **never** fetched from npm, or you try the published version and do not notice.
   - `npm publish` wants somebody who is signed in: `npm adduser --registry http://localhost:4873`, or a registry that lets everybody publish.
   - Large packages are refused with 413 until `max_body_size` is raised, to `100mb` for example.
   - Give each file with its full path, or `npm publish` takes it for a repository on GitHub.
   - The lock file and pnpm's store know the published package of that number. In the copy, write the number of the packed
     packages into `package.json` for every `@objectstack/*`, delete `pnpm-lock.yaml` and `node_modules`, and give the
     install a store of its own: `pnpm install --registry http://localhost:4873 --store-dir /tmp/platform-store`.
3. Before you believe a result, look for the repair itself in `node_modules/@objectstack/` of the copy.

## Ready for the next version

What HotERP needs on a `next` after `0.0.0-next-20261225025254` is on the branch `claude/project-thread-obi2yu`. The pull request that takes in the next version
starts from it, and takes this section out.
