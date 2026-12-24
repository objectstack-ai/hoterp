import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';

export const erp_reorder_level: ObjectTranslationData = {
  label: '补货设置',
  pluralLabel: '补货设置',
  description: '物料在某个仓库的最低库存，以及应该补到多少。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    warehouse: { label: '仓库' },
    minimum: { label: '最低库存', help: '按物料的基本单位填写。可用数量低于它就是低库存。' },
    target: { label: '目标库存', help: '补货时补到这个数量。' },
    unit: { label: '单位' },
    is_low: { label: '低库存' },
    usable_quantity: { label: '可用数量', help: '该仓库的现有库存，不含已到期的批次。' },
    suggested_quantity: { label: '建议订货量', help: '目标库存减去可用数量。库存不低时为空。' },
    low_since: { label: '低库存开始时间', help: '每小时检查一次，这是最先发现低库存的那次检查。' },
    checked_at: { label: '结果未变起始时间', help: '从那时起，每小时检查的结果都相同。' },
  },
  _validations: {
    erp_minimum_decimals: atMostFiveDecimals('最低库存'),
    erp_target_decimals: atMostFiveDecimals('目标库存'),
    erp_target_not_below_minimum: { message: '目标库存低于最低库存。请填写不低于最低库存的数量。' },
  },
  _views: { default: { label: '全部补货设置' }, running_low: { label: '低库存' } },
  _sections: { level: { label: '补货设置' }, last_check: { label: '最近检查' } },
};
