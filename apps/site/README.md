# hoterp.ai

The home page and the documentation of HotERP. Next.js and Fumadocs build it into plain files in `out/`; no server code runs.

```bash
cd apps/site
pnpm install
pnpm dev      # http://localhost:4003
pnpm build && pnpm check   # what CI runs: builds the site, then follows every link
pnpm preview  # http://localhost:4104, the built files as Cloudflare serves them
```

It is a project of its own, with its own lockfile. HotERP is installed and built without it.

**Write a text where it belongs, not here.** `scripts/collect.mjs` takes the manual from `src/docs/`, trying and installing from the
[README](../../README.md), the stages from the [roadmap](../../docs/ROADMAP.md) and the screenshots from `docs/images/`. Only the home page
(`lib/home/`), the first page of the documentation (`content/index.md`), the words around the
import templates (`content/templates.md`) and the pages for whoever runs the server (`content/run/`) or changes HotERP (`content/make/`)
are written in this directory. After a new page in `src/docs/`, nothing has to be done here.

The documentation has four areas, the tabs at its top: *Start*, *User Manual*, *Install and Run*, *Make It Yours*. `areas` in `scripts/collect.mjs`
says which page stands where. A new chapter of the manual comes from `src/books/user-manual.book.ts` and needs no change in `collect.mjs`.

The home page is there in English (`/`) and in Simplified Chinese (`/zh`). Both have the layout of `components/home.tsx`; their texts are in
`lib/home/en.tsx` and `lib/home/zh.tsx`, and a change of one is a change of both. The build stops when the Chinese has no words for the state
of a stage or another text it takes from the README or the roadmap, and names the text.

The documentation is there twice as well, `/docs` and `/zh/docs`, with the same pages. The Chinese text of a page stands beside the English one as
`<page>.zh-Hans.md`, here in `content/` as in `src/docs/`; for the pages that come from the README it is `content/readme/<page>.zh-Hans.md`.
Whoever changes a page changes both. A page that has no Chinese yet is shown in English under `/zh/docs` and says so. Links in a Chinese page begin
with `/zh/docs/`. Each language has its own search index.

The Chinese page has its own pictures, `docs/images/zh/`, named like the English ones. They show the demo company with
the browser set to Chinese. Its data is English, so the names of the items, warehouses and people were first changed to Chinese in the app; the
page says so.

The home page says that something works only when a release has it. As long as the README says at its top that there is no release yet, the
site says so too, in the same words. Everything else is under *What comes next*.

## Publishing

Cloudflare serves the files at hoterp.ai; `wrangler.jsonc` and `public/_headers` say how. The workflow *Publish the website*
(`.github/workflows/publish-website.yml`) builds `main`, checks it and uploads it. It runs only when somebody starts it.

It reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, a token made from the template *Edit Cloudflare Workers* and limited to this
one account and to hoterp.ai. Both belong to the environment `website` of the repository (Settings, Environments), whose *Deployment
branches* allow `main` alone. ⛔ Not to the secrets of the repository: a workflow on any branch can read those.
