import { createFromSource } from 'fumadocs-core/search/server';
import { chineseSource } from '@/lib/source';

export const revalidate = false;
// A file of its own: nobody loads both languages.
export const { staticGET: GET } = createFromSource(chineseSource);
