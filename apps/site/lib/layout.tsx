import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { Logo } from '@/components/logo';
import { site } from '@/lib/site';

export const baseOptions: BaseLayoutProps = {
  nav: { title: <Logo />, url: '/' },
  githubUrl: site.github,
};
