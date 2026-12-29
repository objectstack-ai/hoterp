import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CloseRequest, DeleteRequest, RejectRequest, SubmitRequest, WithdrawRequest } from '../../../actions/index.js';
import { approvedLines, approvalFields, approvalSection, approvalViews, asked, shownOnPage, wentOnField } from '../approval-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_purchase_request: ObjectTranslationData = {
  label: '采购申请',
  pluralLabel: '采购申请',
  description: '同事需要的东西，由采购订购。',
  fields: {
    ...approvalFields,
    ...wentOnField,
    request_number: { label: '单号' },
    status: { label: '状态', options: { draft: '草稿', submitted: '已提交', rejected: '已驳回', closed: '已关闭' } },
    owner_id: { label: '申请人' },
    note: { label: '备注', help: '说明用途，采购会看到。' },
    rejection_reason: { label: '驳回原因' },
    rejection_title: { label: '通知标题' },
    line_count: { label: '行数' },
    last_line_number: { label: '最后行号' },
  },
  _actions: {
    erp_submit_request: {
      label: '提交',
      submitText: '提交',
      params: shownOnPage,
      description: '要提交 {{ record.request_number }} 吗？提交后采购就可以订购。在采购下单之前，你可以撤回。',
      successMessage: '{{ record.request_number }} 已提交。',
      outcomeMessages: { ...asked('request_number', '提交'), approved: approvedLines('request_number', '提交') },
      refusals: refusalsOf(SubmitRequest),
    },
    erp_withdraw_request: {
      label: '撤回',
      confirmText: '要撤回 {{ record.request_number }} 吗？它会变回草稿，在你再次提交之前不会订购。',
      successMessage: '{{ record.request_number }} 已变回草稿。',
      refusals: refusalsOf(WithdrawRequest),
    },
    erp_reject_request: {
      label: '驳回',
      description: '驳回后不能恢复。申请人会收到通知和驳回原因。',
      submitText: '驳回',
      successMessage: '{{ record.request_number }} 已驳回。',
      params: { reason: { label: '原因' } },
      refusals: refusalsOf(RejectRequest),
    },
    erp_close_request: {
      label: '关闭',
      confirmText: '确定关闭 {{ record.request_number }}？未订购的部分将不再订购，关闭后不能恢复。',
      successMessage: '{{ record.request_number }} 已关闭。',
      refusals: refusalsOf(CloseRequest),
    },
    erp_delete_request: {
      label: '删除草稿',
      confirmText: '确定删除 {{ record.request_number }} 和它的明细？',
      successMessage: '{{ record.request_number }} 已删除。',
      refusals: refusalsOf(DeleteRequest),
    },
  },
  _views: { ...approvalViews, default: { label: '全部采购申请' }, submitted: { label: '已提交' }, mine: { label: '我的申请' } },
  _relatedLists: { erp_purchase_request_line: { label: '明细' } },
  _sections: { ...approvalSection, request: { label: '采购申请' }, lines: { label: '明细' } },
};
