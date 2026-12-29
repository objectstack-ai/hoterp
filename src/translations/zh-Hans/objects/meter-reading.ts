import type { ObjectTranslationData } from '@objectstack/spec/system';
import { METER_SHOWS, meterUnit, RUN_IN_ALL } from '../maintenance-words.js';
import { atMostTwoDecimals } from '../words.js';

export const erp_meter_reading: ObjectTranslationData = {
  label: '表计读数',
  pluralLabel: '表计读数',
  description: '设备的表计在某一天显示的读数，按小时、件或千米。',
  fields: {
    name: { label: '名称' },
    equipment: { label: '设备' },
    read_on: { label: '读表日期', help: '不能晚于今天。' },
    value: { label: METER_SHOWS },
    run: RUN_IN_ALL,
    carried_over: { label: '结转运行量', help: '在这个表计开始之前设备已经运行的量。' },
    new_meter: { label: '新表计', help: '新表计的第一条读数。' },
    maintenance_job: { label: '工单', help: '完成时填写了这条读数的工单。' },
    entry: { label: '读数序号' },
    of_replacement: { label: '更换表计时登记' },
    ...meterUnit,
  },
  _validations: { erp_value_decimals: atMostTwoDecimals('{{ record.value }} ') },
  _views: { default: { label: '全部读数' } },
  _sections: { reading: { label: '读数' } },
};
