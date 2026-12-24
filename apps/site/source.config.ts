import { defineConfig, defineDocs } from 'fumadocs-mdx/config';

// Written by scripts/collect.mjs from the manual and the README. Not in git.
export const docs = defineDocs({
  dir: '.collected/docs',
  docs: { postprocess: { includeProcessedMarkdown: true } },
});

export default defineConfig();
