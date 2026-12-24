import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { site } from '@/lib/site';

export const baseOptions: BaseLayoutProps = {
  nav: { title: <span className="wordmark">HotERP</span>, url: '/' },
  githubUrl: site.github,
};
