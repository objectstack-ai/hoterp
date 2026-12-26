import type { Metadata } from 'next';
import { Home } from '@/components/home';
import { zh } from '@/lib/home/zh';
import { languages, site } from '@/lib/site';

const title = 'HotERP：小型制造企业和贸易商的开源 ERP';
const description = '从接单、采购、生产到发货和收款，一套系统。面向小型制造企业和贸易商的开源 ERP，部署在你自己的服务器上。';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/zh-Hans', languages },
  openGraph: { siteName: site.name, type: 'website', locale: 'zh_CN', title, description, images: ['/og-zh.png'] },
};

export default function Page() {
  return <Home text={zh} />;
}
