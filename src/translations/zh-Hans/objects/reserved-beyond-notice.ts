import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_reserved_beyond_notice: ObjectTranslationData = {
  label: '超额预留通知',
  pluralLabel: '超额预留通知',
  description: '物料的预留数量超过可用数量时，发给仓库负责人的通知。',
  fields: {
    item: { label: '物料' },
    warehouse: { label: '仓库' },
    keeper: { label: '仓库负责人', help: '仓库没有可以接收通知的负责人时为空。' },
    title: { label: '标题' },
    message: { label: '内容' },
    told: { label: '已通知', help: '通知已发送。' },
  },
  _sections: { notice: { label: '通知' } },
};
