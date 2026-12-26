import type { MetadataRoute } from 'next';
import { site } from '@/lib/site';
import { chineseSource, isInChinese, source } from '@/lib/source';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const chinese = chineseSource.getPages().filter((page) => isInChinese(page.url.replace('/zh-Hans', '')));
  return ['', '/zh-Hans', ...[...source.getPages(), ...chinese].map((page) => page.url)].map((path) => ({ url: `${site.url}${path}` }));
}
