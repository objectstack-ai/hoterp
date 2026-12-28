'use client';

import { usePathname } from 'next/navigation';
import { Banner } from 'fumadocs-ui/components/banner';
import { RootProvider } from 'fumadocs-ui/provider/next';
import { notice } from '@/.collected/home.json';

// The words of the frame around the Chinese pages. The other pages keep the English ones of Fumadocs.
const zh = {
  'Search(search trigger)': '搜索',
  'Open Search(search trigger)(aria-label)': '打开搜索',
  'Search(search dialog)': '搜索',
  'Close Search(search dialog)(aria-label)': '关闭搜索',
  'No results found(search dialog)': '没有找到',
  'Search failed(search dialog)': '搜索失败',
  'Toggle Menu(mobile menu)(aria-label)': '打开或关闭菜单',
  'Toggle Theme(theme switcher)(aria-label)': '切换浅色和深色',
  'Light(theme switcher)(aria-label)': '浅色',
  'Dark(theme switcher)(aria-label)': '深色',
  'System(theme switcher)(aria-label)': '跟随系统',
  'Choose a language(language switcher)': '选择语言',
  'Choose a language(language switcher)(aria-label)': '选择语言',
  'On this page(table of contents)': '本页内容',
  'No Headings(table of contents)': '本页没有小标题',
  'Next Page(pagination)': '下一页',
  'Previous Page(pagination)': '上一页',
  'Open Sidebar(sidebar)(aria-label)': '打开目录',
  'Close Sidebar(sidebar)(aria-label)': '关闭目录',
  'Close Sidebar(aria-label)': '关闭目录',
  'Collapse Sidebar(sidebar)(aria-label)': '收起目录',
  'Show Sidebar(sidebar)': '显示目录',
  'Hide Sidebar(sidebar)': '隐藏目录',
  'Copy Text(code block)(aria-label)': '复制',
  'Copied Text(code block)(aria-label)': '已复制',
  'Copy Anchor Link(heading anchor)(aria-label)': '复制这一节的链接',
  'Copied Anchor Link(heading anchor)(aria-label)': '已复制链接',
  'Layout Tab(layout tab trigger)': '文档分类',
  'Skip to Content(skip link)': '跳到正文',
};
const locales = [
  { locale: 'en', name: 'English' },
  { locale: 'zh-Hans', name: '简体中文' },
];

/** The one place that knows the language of a page from its address. `/zh-Hans/docs/…` has the same pages as `/docs/…`, so the switch keeps the page. */
export function Document({ children }: { children: React.ReactNode }) {
  const chinese = /^\/zh-Hans(\/|$)/.test(usePathname());
  return (
    <html lang={chinese ? 'zh-Hans' : 'en'} suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <RootProvider
          // The index is a file that the browser loads when somebody opens the search.
          search={{ options: { type: 'static', api: chinese ? '/api/search-zh' : '/api/search' } }}
          i18n={{ locale: chinese ? 'zh-Hans' : 'en', locales, defaultLanguage: 'en', hideLocale: 'default-locale', translations: chinese ? zh : undefined }}
        >
          {/* On every page, and nobody can close it, until the notice leaves the README. */}
          {notice && (
            <Banner className="bg-[#c8371b] text-white">
              {chinese ? '当前为预览版。可以试用，请先不要用它管理实际业务。' : 'Preview version. You can try it, but do not run your business on it yet.'}
            </Banner>
          )}
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
