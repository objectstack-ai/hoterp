import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CheckNow } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

/** *Check Now*, on the list of checks and on that of the closings of stock. */
export const CHECK_NOW = {
  label: '立即核对',
  confirmText: '根据台账和单据重新计算现有库存、收发货、账单、往来款项和物料成本，再与系统保存的数字比较。不会改动任何数字，其他人可以照常工作。',
  successMessage: '{{ result.check }} 将在一分钟内开始。发现新差异时，会通知负责处理的人。',
  refusals: refusalsOf(CheckNow),
};
export const erp_check: ObjectTranslationData = {
  label: '核对',
  pluralLabel: '核对记录',
  description: '每一次把系统保存的数字重新计算并比较的过程：谁发起的，进展如何，发现了什么。',
  fields: {
    check_number: { label: '编号' },
    status: { label: '状态', options: { waiting: '等待', running: '进行中', done: '完成', failed: '失败' } },
    why: { label: '发起方式', options: { night: '每晚自动', closing: '关账', button: '立即核对' } },
    asked_by: { label: '发起人', help: '每晚自动进行的核对没有发起人。' },
    asked_at: { label: '发起时间' },
    app_version: { label: 'HotERP 版本' },
    all_lines: { label: '全部单据明细', help: '把所有单据的明细行都与台账比较，而不只是上次核对之后新增的。每周一次，以及每次点击“立即核对”时都会这样做。' },
    began_at: { label: '开始时间' },
    tries: { label: '开始次数', help: '服务器停止或出错时会重新开始，所以可能多于一次。第三次仍未完成，这次核对就算失败。' },
    sign_of_life: { label: '最近一次响应', help: '超过十分钟没有响应时，会从头重新开始。' },
    ended_at: { label: '结束时间' },
    looked: { label: '核对的数字' },
    found: { label: '发现的差异', help: '之前已知的差异也计算在内。' },
    failed_because: { label: '失败原因', options: { stopped: '开始了三次，最后一次超过十分钟没有响应：服务器停止了，或过于繁忙', error: '开始了三次，最后一次出错' } },
    error: { label: '错误' },
    attempt: { label: '尝试' },
    slot: { label: '占位' },
    followed: { label: '之后再核对一次' },
    followed_for: { label: '再次核对的发起人' },
    told: { label: '已通知' },
  },
  _actions: { erp_check_now: CHECK_NOW },
  _relatedLists: { erp_difference: { label: '首次发现的差异' } },
  _views: { default: { label: '核对记录', emptyState: { title: '还没有核对', message: '第一次核对在凌晨三点进行。点击“立即核对”可以马上开始。' } } },
  _sections: { check: { label: '核对' }, progress: { label: '进展' }, found: { label: '结果' } },
};
