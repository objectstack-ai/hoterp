import type { ObjectTranslationData } from '@objectstack/spec/system';
import { place } from '../maintenance-words.js';
import { checkFields, checks } from '../quality-words.js';
import { atMostFiveDecimals } from '../words.js';

export const erp_inspection_check: ObjectTranslationData = {
  label: '检验项目',
  pluralLabel: '检验项目',
  description: '查看或测量的一项内容，以及是否合格。',
  fields: {
    inspection: checks('检验单'),
    ...place,
    ...checkFields,
    piece: { label: '第几件', help: '测量的是哪一件。' },
    device_needed: { label: '需要校准量具' },
    how_to: { label: '检验方法' },
    how_to_picture: { label: '参考图片' },
    value: { label: '测量值' },
    result: { label: '结果', help: '测量项目的结果由上下限决定。', options: { ok: '合格', not_ok: '不合格', does_not_apply: '不适用' } },
    device: { label: '使用的量具' },
    note: { label: '备注', help: '不合格时必须填写。' },
    picture: { label: '照片' },
  },
  _validations: { erp_value_decimals: atMostFiveDecimals('{{ record.what }} 的测量值') },
  _views: { default: { label: '全部检验项目' } },
  _sections: { check: { label: '检验项目' }, answer: { label: '填写' } },
};
