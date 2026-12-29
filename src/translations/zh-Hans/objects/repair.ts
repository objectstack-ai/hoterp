import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_repair: ObjectTranslationData = {
  label: '数据修复',
  pluralLabel: '数据修复',
  description: '更新后的数据修复进行到哪里，发现了什么。',
  fields: {
    key: { label: '标识' },
    part: { label: '部分' },
    last_id: { label: '最后一条记录', help: '下一次运行从这条之后继续。' },
    findings: { label: '发现的问题' },
    done_at: { label: '完成时间' },
  },
};
