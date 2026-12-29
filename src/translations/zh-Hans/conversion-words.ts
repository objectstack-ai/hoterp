import { ConvertStock } from '../../actions/index.js';
import { refusalsOf } from './refusals.js';

/** *Convert* on a row of *On hand*. */
export const convertStock = {
  label: '转换',
  description: '新建一张转换单草稿，把这些货物转出。请在草稿中写明转成什么。',
  successMessage: '已新建草稿 {{ result.conversion_number }}，请添加转入的物料。',
  refusals: refusalsOf(ConvertStock),
};
