import type { ObjectTranslationData } from '@objectstack/spec/system';
import { place } from '../maintenance-words.js';
import { checkFields } from '../quality-words.js';
import { atMostFiveDecimals } from '../words.js';

export const erp_inspection_plan_check: ObjectTranslationData = {
  label: '方案的检验项目',
  pluralLabel: '方案的检验项目',
  description: '要查看或测量的一项内容。',
  fields: {
    inspection_plan: { label: '检验方案' },
    ...place,
    ...checkFields,
    pieces: { label: '件数', help: '要测量多少件，每件单独填写一行。' },
    device_needed: { label: '需要校准量具', help: '仅用于测量项目。填写测量值时要写明使用的量具，而且它的校准不能逾期。' },
    how_to: { label: '检验方法' },
    picture: { label: '图片' },
  },
  _validations: {
    erp_lowest_decimals: atMostFiveDecimals('{{ record.what }} 的下限'),
    erp_highest_decimals: atMostFiveDecimals('{{ record.what }} 的上限'),
    erp_limits_of_check: { message: '{{ record.what }} 需要测量，请填写下限、上限或两者都填。' },
    erp_lowest_above_highest: { message: '{{ record.what }} 的下限大于上限。' },
  },
  _views: { default: { label: '全部方案的检验项目' } },
};
