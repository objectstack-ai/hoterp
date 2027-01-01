# How a version is released

When a version may be released stands in [`AGENTS.md`](../AGENTS.md), *How a stage is built*, step 7. This page says how it is done.
[#643](https://github.com/objectstack-ai/hoterp/pull/643), for 0.3.0, is the example.

## The code is frozen

What belongs to a version stands in the [roadmap](ROADMAP.md) before its code is begun. The code is frozen when all of that is merged. The seat names the frozen commit, and the acceptance runs on it.

From then until the release, `main` takes only documents outside `src`, tests, and what the version still needs. ⛔ No code of the next version, because the tag takes all of `main`. When what the app is
built from changes after all, the commit that brings it is the frozen one from then on, and what it touches is tried again. The code of the next version may be written meanwhile, and is
merged after the release.

## The release pull request

It is opened early, stays a draft, and is merged last. The merge makes the tag and the page under Releases by itself, and a session cannot change that page afterwards. So everything has
to be right before.

1. **The version** in `package.json` and `objectstack.config.ts`. The one in `test/trials/orders/next-version/` is later again.
2. **`CHANGELOG.md`** gets a section `## <version>`, written by hand from all changesets, for the customer's administrator. It names the exact version of the platform, each known fault
   that a user can meet, and what to do then. The section of a preview begins with `**A preview`: by that the page under Releases is marked as one.
3. **The changesets are deleted**, and one new one is added, with empty front matter and a sentence of its own below, as in #643. It must not resemble a deleted one, or git takes it for a renamed file and the check *Changeset* fails.
4. **The Chinese of the section** goes into `apps/site/content/release-notes.zh-Hans.md`. Without it the website is not built.
5. **Sentences that wait for this version** are brought up to date, in both languages:
   `git grep -niE 'next version|version after|下一版|之后的那一版' -- README.md docs/ROADMAP.md apps/site CHANGELOG.md`. So is *Where it stands* in the roadmap. The sections of earlier
   versions in the changelog stay as they are. The list in `apps/site/corrections.json` may be emptied.
6. **The title**, and the first commit, begin with `chore: release `.

It is reviewed like any other. When the last merge of `main` reports conflicts in what the branch already had from another pull request, settle them for the branch, look that no deleted
changeset came back, and compare `git rev-parse HEAD^{tree}` with the tree that was reviewed.

## After the merge

1. See that the workflow *Release* made the tag and the page, and that *CI* is green on this commit, but perhaps for *Company tests, update* and with it *On PostgreSQL* (3 below).
2. Publish the website: [`apps/site/README.md`](../apps/site/README.md), *Publishing*. Until then it shows the version before.
3. **The update test** begins on the new version as soon as its tag is there. From then on `main` can be red: a moment that is new in this version, and that a job writes anew, is
   on no list yet. Then no other pull request that changes more than documents can be merged until the one described here is, so that is merged first. ⛔ A red job is never
   expected: read each time what it names. In a pull request of its own, take out what stood for the version before: the file with what that version could not do (for 0.3.0
   `test/company/old-version.ts`, as it is at the tag `v0.4.0`), its calls in `update.test.ts`, the figures that only it used, and the entries marked `new:` in `kept.ts`. It is
   prepared before the release: with a tag of the new version on the branch of the release pull request, which is made only on your own machine and never pushed, `pnpm
   test:company:update` shows what it will show after the merge. Delete that tag afterwards. When an amount, a quantity or a state differs, that is a fault of the update and
   comes on no list.
4. The drafts of the next version are merged one after another. Each takes in `main` first.
