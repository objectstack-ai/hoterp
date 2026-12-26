import { docs, zh } from 'fumadocs-mdx:collections/server';
import { loader } from 'fumadocs-core/source';
import chinese from '@/.collected/chinese.json';

/** The documentation in each language. Both have the same pages; one that has no Chinese yet is there in English and says so. */
export const source = loader({ baseUrl: '/docs', source: docs.toFumadocsSource() });
export const chineseSource = loader({ baseUrl: '/zh-Hans/docs', source: zh.toFumadocsSource() });

/** Whether the page with this English address is written in Chinese. */
export const isInChinese = (url: string) => chinese.includes(url);
