import { documentation } from '@/components/docs';

const docs = documentation('zh');

export default docs.Page;
export const dynamicParams = false;
export const generateStaticParams = docs.generateStaticParams;
export const generateMetadata = docs.generateMetadata;
