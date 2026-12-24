import { site } from '@/lib/site';
import { source } from '@/lib/source';

export const dynamic = 'force-static';

export async function GET() {
  const pages = source.getPages().map(async (page) => `# ${page.data.title}\n\n${site.url}${page.url}\n\n${await page.data.getText('processed')}`);
  return new Response((await Promise.all(pages)).join('\n\n'));
}
