import { site } from '@/lib/site';
import { source } from '@/lib/source';
import { notice } from '@/.collected/home.json';

export const dynamic = 'force-static';

export function GET() {
  const pages = source.getPages().map((page) => `- [${page.data.title}](${site.url}${page.url}): ${page.data.description}`);
  return new Response([`# ${site.name}`, '', `> ${site.description}`, '', ...(notice ? [notice, ''] : []), `Everything in one file: ${site.url}/llms-full.txt`, '', ...pages, ''].join('\n'));
}
