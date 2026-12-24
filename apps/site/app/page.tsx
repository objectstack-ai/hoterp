import type { Metadata } from 'next';
import { Home } from '@/components/home';
import { en } from '@/lib/home/en';
import { languages } from '@/lib/site';

export const metadata: Metadata = { alternates: { canonical: '/', languages } };

export default function Page() {
  return <Home text={en} />;
}
