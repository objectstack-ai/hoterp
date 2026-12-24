# hoterp.ai

The home page and the documentation of HotERP. Next.js and Fumadocs build it into plain files in `out/`; no server code runs.

```bash
cd apps/site
pnpm install
pnpm dev      # http://localhost:4003
pnpm build && pnpm check   # what CI runs: builds the site, then follows every link
```

It is a project of its own, with its own lockfile. HotERP is installed and built without it.

**Write a text where it belongs, not here.** `scripts/collect.mjs` takes the manual from `src/docs/`, trying and installing from the
[README](../../README.md), the stages from the [roadmap](../../docs/ROADMAP.md) and the screenshots from `docs/images/`. Only the home page
(`app/page.tsx`) and the first page of the documentation (`content/index.md`) are written in this directory. After a new page in
`src/docs/`, nothing has to be done here.

The home page says that something works only when a release has it. Everything else is under *What comes next*.
