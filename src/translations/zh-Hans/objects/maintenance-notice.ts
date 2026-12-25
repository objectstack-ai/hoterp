import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_maintenance_notice: ObjectTranslationData = {
  label: '维护通知',
  pluralLabel: '维护通知',
  description: '关于维护工单的通知。',
  fields: {
    key: { label: '标识' },
    recipient: { label: '接收人', help: '没有人能接收时为空，此时通知管理员。' },
    title: { label: '标题' },
    message: { label: '内容' },
    maintenance_job: { label: '工单' },
    stock_movement: { label: '出入库单' },
    told: { label: '已通知', help: '通知已发送。' },
    over_since: { label: '失效时间', help: '只要这条通知还在防止同一件事重复通知，就为空。' },
  },
  _sections: { notice: { label: '通知' } },
};
