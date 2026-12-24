import type { MetadataRoute } from 'next';
import { site } from '@/lib/site';
import { source } from '@/lib/source';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/zh', ...source.getPages().map((page) => page.url)].map((path) => ({ url: `${site.url}${path}` }));
}
