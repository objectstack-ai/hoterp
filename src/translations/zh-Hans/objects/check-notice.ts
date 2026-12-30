import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_check_notice: ObjectTranslationData = {
  label: '核对通知',
  pluralLabel: '核对通知',
  description: '关于核对结果发给某个人的通知。',
  fields: {
    recipient: { label: '接收人' },
    what: { label: '事项', options: { differences: '新差异', failed: '核对失败', late: '核对没有结束' } },
    check: { label: '核对' },
    count: { label: '新差异数' },
    lines: { label: '前几个差异' },
    title: { label: '标题' },
    message: { label: '内容' },
    told: { label: '已通知', help: '通知已发送。' },
  },
  _sections: { notice: { label: '通知' } },
};
