import { defineConfig, defineDocs } from 'fumadocs-mdx/config';

// Written by scripts/collect.mjs from the manual and the README. Not in git.
const collected = (dir: string) => defineDocs({ dir, docs: { postprocess: { includeProcessedMarkdown: true } } });

export const docs = collected('.collected/docs');
export const zh = collected('.collected/zh');

export default defineConfig();
