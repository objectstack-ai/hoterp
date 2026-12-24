'use client';

import { usePathname } from 'next/navigation';
import { RootProvider } from 'fumadocs-ui/provider/next';

// The words of the frame that the Chinese page shows. The other pages keep the English ones of Fumadocs.
const zh = {
  'Search(search trigger)': '搜索',
  'Open Search(search trigger)(aria-label)': '打开搜索',
  'Search(search dialog)': '搜索（文档目前只有英文）',
  'Close Search(search dialog)(aria-label)': '关闭搜索',
  'No results found(search dialog)': '没有找到。文档目前只有英文，请用英文搜索。',
  'Search failed(search dialog)': '搜索失败',
  'Toggle Menu(mobile menu)(aria-label)': '打开或关闭菜单',
  'Toggle Theme(theme switcher)(aria-label)': '切换浅色和深色',
  'Light(theme switcher)(aria-label)': '浅色',
  'Dark(theme switcher)(aria-label)': '深色',
  'System(theme switcher)(aria-label)': '跟随系统',
};

/** The one place that knows the language of a page from its address, so that the documentation needs no layout of its own. */
export function Document({ children }: { children: React.ReactNode }) {
  const chinese = usePathname() === '/zh';
  return (
    <html lang={chinese ? 'zh-Hans' : 'en'} suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        {/* The index is a file that the browser loads when somebody opens the search. */}
        <RootProvider search={{ options: { type: 'static' } }} i18n={chinese ? { locale: 'zh-Hans', translations: zh } : undefined}>
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
