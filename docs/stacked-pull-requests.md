# Pull requests that stand on each other

`main` takes a pull request as one new commit. A branch that was begun on top of it still has the old commits, so git finds the same change twice and
reports conflicts that are none. This page says how the upper branch takes in `main` after the lower pull request was merged, without a force push.

Open the upper pull request against `main` too, as a draft, and name the lower one in it. The fleet, which writes our pull requests, cannot change later what one is opened against. Until the lower
one is merged, the upper one shows the changes of both. One that was opened against the lower branch is changed to `main` by a person on its page at GitHub, or replaced by a new one.

## The steps

On the upper branch, with `LOWER` as the number of the pull request that was merged:

```bash
git fetch origin main "refs/pull/$LOWER/head"
head=$(gh api "repos/objectstack-ai/hoterp/pulls/$LOWER" --jq .head.sha)                 # the lower branch as it was merged
squash=$(gh api "repos/objectstack-ai/hoterp/pulls/$LOWER" --jq .merge_commit_sha)       # what main made of it
```

1. **Merge the lower branch as it was merged**, with the repairs of its review: `git merge $head`. Conflicts here are real.
2. **Merge `main` as it was just before:** `git merge $squash^`. Conflicts here are real too.
3. **Make sure that the new commit holds nothing else.** Both lines must print the same:

   ```bash
   git merge-tree --write-tree $head $squash^
   git rev-parse "$squash^{tree}"
   ```

   When they differ, stop and look at `git diff` between the two: something was changed while merging, and step 4 would lose it.
4. **Tell git that this commit is already here:** `git merge -s ours $squash`. It changes no file.
5. **Merge the rest of `main`** as usual: `git merge origin/main`.
6. **Look at what is left:** `git diff --stat origin/main` names only the files of the upper pull request. A file of somebody else in that list was lost or
   brought back on the way.
7. **Name in the message of the merge commit what was decided by hand**, file by file, for the reviewer.

⛔ Do not leave out step 2. `-s ours` counts everything before the commit as taken in, also what others merged into `main` in the meantime. Without
step 2 their changes are missing on your branch, mostly without a conflict, and your pull request takes them out of `main` again.

When several are stacked, do this once for each, from the lowest up. The rules for a push to a pull request that is ready stand in
[`AGENTS.md`](../AGENTS.md), *Changes and review*.

## Files that nearly every pull request touches

| File | How it is joined |
|---|---|
| `src/translations/zh-Hans/` | both sides are kept |
| `test/kit/seconds.json` | both sides are kept, each file once, still valid JSON |
| the manual's pages about positions, `src/docs/erp_setup_roles.md` and its Chinese page | both sides are kept, in both languages |
| `src/data/posted-stock.json`, the posted stock of the demo company | ⛔ never by hand. Take either side, then have the story write it anew: `pnpm vitest run test/mixed/demo.test.ts -u` |
| `src/data/outside/saved.json` and `src/data/planning/saved.json`, its work outside and its plan | the same, and after the one above: `pnpm vitest run test/outside/demo-saved.test.ts -u` |
| `src/data/quality/saved.json`, its inspections and what it holds | the same, and after those: `pnpm vitest run test/quality/demo-saved.test.ts -u` |
| `src/data/money/closed-month.json`, its costs, its closed month and its export | the same, and last: `pnpm vitest run test/money/demo-saved.test.ts -u` |

Afterwards `pnpm typecheck` and `pnpm i18n:check` find a translation that was lost.
