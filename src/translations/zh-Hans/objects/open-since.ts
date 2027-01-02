import type { ObjectTranslationData } from '@objectstack/spec/system';

const openSince = (of: '库存' | '财务'): ObjectTranslationData => ({
  label: `${of}未关账起始日`,
  pluralLabel: `${of}未关账起始日`,
  description: `${of}从哪一天起没有关账，用于提醒关账。`,
  fields: {
    key: { label: '归属', options: { open: of } },
    open_since: { label: '未关账起始日', help: '关账截止日的后一天。从未关账时，为台账中的第一天。还没有过账任何内容时为空。' },
    closed_through: { label: '关账截止日', help: '从未关账时为空。' },
    remind_from: { label: '提醒起始日', help: '按“HotERP 设置”中的天数推算。为空表示从不提醒。' },
  },
  _actions: {
    ...(of === '库存' ? { erp_go_to_stock_closings: { label: '库存关账', description: '打开库存关账列表。' } } : { erp_go_to_accounts_closings: { label: '财务关账', description: '打开财务关账列表。' } }),
  },
  _views: { default: { label: '全部', emptyState: { title: '还没有过账任何内容', message: '第一张单据过账之后，这里会显示从哪一天起没有关账。' } } },
});
export const erp_stock_open = openSince('库存');
export const erp_accounts_open = openSince('财务');
