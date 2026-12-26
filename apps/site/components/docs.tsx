import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import { baseOptions } from '@/lib/layout';
import { chineseSource, isInChinese, source } from '@/lib/source';

type Props = { params: Promise<{ slug?: string[] }> };

/** The routes of the documentation in one language: `app/docs` and `app/zh-Hans/docs`. */
export function documentation(language: 'en' | 'zh') {
  const pages = language === 'zh' ? chineseSource : source;
  const home = language === 'zh' ? '/zh-Hans' : '/';

  function Layout({ children }: { children: React.ReactNode }) {
    return (
      <DocsLayout tree={pages.getPageTree()} tabMode="top" {...baseOptions} nav={{ ...baseOptions.nav, url: home }}>
        {children}
      </DocsLayout>
    );
  }

  async function Page({ params }: Props) {
    const { slug } = await params;
    const page = pages.getPage(slug);
    if (!page) notFound();
    const Content = page.data.body;
    // Told to the browser and to a screen reader, which would read English aloud as Chinese otherwise.
    const english = language === 'zh' && !isInChinese(source.getPage(slug)!.url) ? 'en' : undefined;
    return (
      <DocsPage toc={page.data.toc}>
        <DocsTitle lang={english}>{page.data.title}</DocsTitle>
        <DocsDescription lang={english}>{page.data.description}</DocsDescription>
        {english && <p className="border-s-2 ps-4 text-fd-muted-foreground">这一页还没有中文，以下是英文。</p>}
        <DocsBody lang={english}>
          <Content components={defaultMdxComponents} />
        </DocsBody>
      </DocsPage>
    );
  }

  async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    const page = pages.getPage(slug);
    if (!page) notFound();
    const english = source.getPage(slug)!.url;
    const languages = isInChinese(english) ? { en: english, 'zh-Hans': chineseSource.getPage(slug)!.url, 'x-default': english } : undefined;
    return { title: page.data.title, description: page.data.description, alternates: { canonical: languages ? page.url : english, languages } };
  }

  return { Layout, Page, generateMetadata, generateStaticParams: () => pages.generateParams() };
}
