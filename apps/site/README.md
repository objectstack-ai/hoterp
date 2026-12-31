# hoterp.ai

The home page and the documentation of HotERP. Next.js and Fumadocs build it into plain files in `out/`; no server code runs. Both are the
product owner's decisions of 2026-12-24: 「全部生成静态页面，不跑服务器代码。」, 「域名我注册了 hoterp.ai」.

```bash
cd apps/site
pnpm install
pnpm dev      # http://localhost:4003, with the texts as they stand here
pnpm build && pnpm check   # what CI runs: builds the texts of this directory and follows every link, then builds what is published
pnpm preview  # http://localhost:4104, the built files as Cloudflare serves them
```

**The documentation is that of the released version.** `pnpm build` takes every page under `/docs` from the tag of the version in `package.json`, `v0.3.0` for
example: the manual, the sections of the README, `content/`. So a change of them on `main` goes live with the next release, and nobody reads about
what they cannot install yet. The home page, the pictures in `docs/images/`, the state of the stages, the quotation at the top of the README, the release notes in both
languages, `public/_redirects` and the code of the site come from `main`,
and go live with the next publication. `pnpm dev`, and the first half of `pnpm build`, show the texts of `main`, so that a mistake in them is found in their own pull request.
In the pull request of a release the tag is not there yet; both halves then show `main`.

**A mistake in a published page** is corrected on `main`. When the correction also holds for the released version and should not wait, name it in `corrections.json`, under that
version: the full commit that holds the right text, one of `main` as a rule, and the files, directories or sections of the README to take from it. Look first that the page has nothing at that
commit that the released version does not have. When the page on `main` has moved on already, write the correction as a commit on top of the last commit that
fits, and merge that into the branch of the pull request: GitHub keeps the commits of a pull request, also after it was squashed.
A later entry replaces an earlier one, so put the newest last. Do not rebase that branch. The next version takes nothing from the list, and its pull request may empty it.

It is a project of its own, with its own lockfile. HotERP is installed and built without it.

**Write a text where it belongs, not here.** `scripts/collect.mjs` takes the manual from `src/docs/`, trying and installing from the
[README](../../README.md), the release notes from the [changelog](../../CHANGELOG.md), the stages from the [roadmap](../../docs/ROADMAP.md) and the screenshots from `docs/images/`. Only the home page
(`lib/home/`), the first page of the documentation (`content/index.md`), the words around the
import templates (`content/templates.md`) and the pages for whoever runs the server (`content/run/`) or changes HotERP (`content/make/`)
are written in this directory. After a new page in `src/docs/`, nothing has to be done here.

**One manual, read in two places.** Its text exists once, in `src/docs/`, and is shown on the website and in the app; the product owner
asked about this on 2026-12-25, and both were kept. On the website anybody can read it before installing. In the app it fits the installed
version and needs no internet.

**A page that moves keeps its old address.** The name of a page of the manual follows its chapter: `erp_<chapter>_<page>.md` is served at
`/docs/<chapter>/<page>`, with `-` for each `_` in the name of the page. Whoever renames one adds a line for each language to
`public/_redirects`, `/docs/…` and `/zh-Hans/docs/…`. `pnpm check` does not notice a missing line.

The documentation has four areas, the tabs at its top: *Start*, *User Manual*, *Install and Run*, *Make It Yours*. `areas` in `scripts/collect.mjs`
says which page stands where. A new chapter of the manual comes from `src/books/user-manual.book.ts` and needs no change in `collect.mjs`.

The home page is there in English (`/`) and in Simplified Chinese (`/zh-Hans`). Both have the layout of `components/home.tsx`; their texts are in
`lib/home/en.tsx` and `lib/home/zh.tsx`, and a change of one is a change of both. The build stops when the Chinese has no words for the state
of a stage or another text it takes from the README or the roadmap, and names the text.

The documentation is there twice as well, `/docs` and `/zh-Hans/docs`, with the same pages. The Chinese text of a page stands beside the English one as
`<page>.zh-Hans.md`, here in `content/` as in `src/docs/`; for the pages that come from the README it is `content/readme/<page>.zh-Hans.md`,
and for the changelog `content/release-notes.zh-Hans.md`.
Whoever changes a page changes both. A page that has no Chinese yet is shown in English under `/zh-Hans/docs` and says so. Links in a Chinese page begin
with `/zh-Hans/docs/`. Each language has its own search index. The addresses are those of www.objectos.ai (asked for on 2026-12-26 by
repo:hoterp@os-wangyibo). Until then they began with `/zh`; the last two lines of `public/_redirects` lead from there to here and stay.

The Chinese page has its own pictures, `docs/images/zh/`, named like the English ones. They show the demo company with
the browser set to Chinese. Its data is English, so the names of the items, warehouses and people were first changed to Chinese in the app; the
page says so.

The home page follows one order from the customer to the payment. It was walked through the demo company; the numbers of its documents stand in
`lib/home/en.tsx`. ⛔ The page goes live only with a release that has every step of it. As long as the README says at its top that
HotERP is a preview version, a banner on every page says so, one line above the buttons says what that means for your data, and the words of the
README stand under *What it covers, and how far each part is*.
There each stage has its state from the roadmap. What each stage does is written in `lib/home`, and the build stops when a stage has no text there.

**The film** at the top of the home page is an MP4 at Cloudflare R2, on media.objectos.ai, like the films of www.objectos.ai (product owner,
2026-12-28: 「同意，你可以按照 www.objectos.ai 的方案发布到 cloudflare 吗」). Its address, in `components/film.tsx`, carries the first ten characters of the
SHA-256 of the file: a new cut gets a new address, and an old address never changes. Upload first, open the address in a browser, then change the
page. It is recorded in English only. The recorder is `docs/screenshots/product-demo` in objectstack, `--film hoterp`. The captions,
`public/film/intro.<language>.vtt`, stand at the top of the picture, because the film has its own titles at the bottom; a new cut needs their
times again. The posters `public/film/poster.jpg` and `poster-zh.jpg` are drawn from `docs/images/order-done.png` and its Chinese twin.

**What is said about AI is only what was tried on the demo company**, together with what a person has to confirm. HotERP brings no chat of its
own, because the community edition of the platform has none: the user brings an assistant. (Product owner's decision, 2026-12-24.)

**The logo is final:** the three boxes of `app/icon.svg`. It changes only on the product owner's word (2026-12-24: 「hoterp 可以定稿」). The app has
the same drawing in `assets/icon.svg`.

## Publishing

Cloudflare serves the files at hoterp.ai; `wrangler.jsonc` and `public/_headers` say how. The workflow *Publish the website*
(`.github/workflows/publish-website.yml`) builds `main`, checks it and uploads it. It runs only when somebody starts it.

**Who decides.** After a merge that changes the website or the manual, the session that merged publishes without asking, provided that a
fresh session of Opus 5.6, or of Fable where the pull request needs that, has reviewed the change and all tests are green (decided on
2026-12-26 for repo:hoterp@os-wangyibo). The workflow checks neither. It publishes all of `main`, so both have to hold for every change of
the website or the manual since the last publication.

1. **Look at what goes live.** These commands work in every directory of the repository:

   ```bash
   shows=(:/apps/site :/CHANGELOG.md :/README.md :/docs/ROADMAP.md :/docs/images :/package.json)
   runs=repos/objectstack-ai/hoterp/actions/workflows
   git fetch origin main && looked=$(git rev-parse origin/main)
   live=$(gh api "$runs/publish-website.yml/runs?status=success&per_page=1" --jq '.workflow_runs[0].head_sha')
   green=$(gh api "$runs/ci.yml/runs?branch=main&event=push&status=success&per_page=1" --jq '.workflow_runs[0].head_sha')
   git log --oneline $live..$looked -- "${shows[@]}"      # 1. what goes live
   git diff --stat $green $looked -- "${shows[@]}"        # 2. what no green run of the checks has seen
   ```

   The first names the pull requests: each needs its review. A change under `apps/site/content` or in the README goes live only with a release, or when `corrections.json`
   names it. Two go live at once: `content/release-notes.zh-Hans.md`, and the quotation at the top of the README. **When there is a release among them**, look first that its tag exists. The manual since the version before goes live then:
   `git log --oneline v0.3.0..v0.4.0 -- :/src/docs :/src/books :/src/translations/zh-Hans.translation.ts :/apps/site/content :/README.md` names those pull requests too. The second has to print nothing. `green` is the newest commit of `main` whose run of
   *CI* succeeded, seldom the newest of all while much is being merged, because GitHub cancels a run that still waits when the next one comes. When
   it prints something, wait until a newer run is green and begin again.
2. **Start it:** `gh workflow run publish-website.yml --ref main`, or the button *Run workflow* under Actions. It takes `main` as it is at that
   moment, so compare the commit of the run with `$looked` at once. When they differ, look at what came in between in the same way, or cancel the
   run. Then wait until it is green.
3. **Look at the website:** the home page in both languages, each changed page under `/docs` and `/zh-Hans/docs`, and the old address of each page that
   moved. A new address takes about a minute to reach every server: look again before you call a 404 a fault.

It reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, a token made from the template *Edit Cloudflare Workers* and limited to this
one account and to hoterp.ai. Both belong to the environment `website` of the repository (Settings, Environments), whose *Deployment
branches* allow `main` alone. ⛔ Not to the secrets of the repository: a workflow on any branch can read those.
