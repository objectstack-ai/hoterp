import { fileURLToPath } from 'node:url';
import { createMDX } from 'fumadocs-mdx/next';

/** @type {import('next').NextConfig} */
const config = {
  // Plain files, no server (product owner's decision, 2026-12-24: 「全部生成静态页面，不跑服务器代码。」).
  output: 'export',
  images: { unoptimized: true },
  // Two lockfiles are above this file. Without this line Next takes the one of HotERP for its own.
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
};

export default createMDX()(config);
