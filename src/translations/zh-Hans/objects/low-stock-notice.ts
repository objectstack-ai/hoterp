import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_low_stock_notice: ObjectTranslationData = {
  label: '低库存通知',
  pluralLabel: '低库存通知',
  description: '物料低于最低库存时，发给仓库负责人的通知。',
  fields: {
    level: { label: '补货设置' },
    low_since: { label: '低库存开始时间' },
    key: { label: '标识' },
    keeper: { label: '仓库负责人', help: '仓库没有可以接收通知的负责人时为空。' },
    title: { label: '标题' },
    message: { label: '内容' },
    told: { label: '已通知', help: '通知已发送。' },
  },
  _sections: { notice: { label: '通知' } },
};
