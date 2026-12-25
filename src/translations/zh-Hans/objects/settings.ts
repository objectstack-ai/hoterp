import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_settings: ObjectTranslationData = {
  label: 'HotERP 设置',
  pluralLabel: 'HotERP 设置',
  description: '公司对 HotERP 的统一设置。语言、时区和币种在平台的设置中。',
  fields: {
    key: { label: '设置', options: { settings: '公司设置' } },
    main_warehouse: {
      label: '计划主仓库',
      help: '计划建议的数量都进入这个仓库。没有另外设置的仓库都和它一起计划。留空时不做任何计划。',
    },
    too_early_days: { label: '过早到货提醒天数', help: '比需要的日期早到超过这个天数时提醒。留空则不提醒。' },
    less_needed_percent: { label: '需求减少提醒比例', help: '实际需要的数量比已订的少超过这个百分比时提醒。' },
    reserve_days_ahead: { label: '最多提前几天预留', help: '只为这个天数内到期的订单预留库存，更晚的订单等日期临近时再预留。在订单上点“预留”，不管日期多远都会预留。修改后，订单会在十分钟内跟着更新。留空则为所有订单预留。' },
  },
  _views: { default: { label: '设置' } },
  _sections: { planning: { label: '计划' } },
};
