import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_job_turn: ObjectTranslationData = {
  label: '任务占用',
  pluralLabel: '任务占用',
  description: '同一时间只能由一台服务器运行的任务，现在由哪一台在运行。',
  fields: {
    key: { label: '标识' },
    holder: { label: '占用者', help: '正在运行的那一次。没有时为空。' },
    held_until: { label: '占用到', help: '运行期间会不断延后。过了这个时间，另一次运行可以接手。' },
    taken_at: { label: '开始占用时间' },
    asked_again: { label: '需要再查', help: '夜间运行时另一次正在进行：下一次运行会一起完成它的工作。' },
  },
};
