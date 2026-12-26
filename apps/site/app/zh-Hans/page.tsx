import type { Metadata } from 'next';
import { Home } from '@/components/home';
import { zh } from '@/lib/home/zh';
import { languages, site } from '@/lib/site';

const title = 'HotERP：小型制造企业和贸易商的开源 ERP';
const description = '库存有多少，一查就清楚；没有的货，发不出去。部署在你自己服务器上的开源 ERP：先做库存，再做采购、销售和生产。';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/zh-Hans', languages },
  openGraph: { siteName: site.name, type: 'website', locale: 'zh_CN', title, description, images: ['/og-zh.png'] },
};

export default function Page() {
  return <Home text={zh} />;
}
