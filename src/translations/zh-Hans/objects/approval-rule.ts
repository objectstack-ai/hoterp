import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_approval_rule: ObjectTranslationData = {
  label: '审批规则',
  pluralLabel: '审批规则',
  description: '哪些单据需要其他人同意，超过多少金额，由谁同意。',
  fields: {
    kind: { label: '单据', help: '每种单据各有自己的规则。需要审批调拨时，也请为出库加一条。', options: { purchase_order: '采购订单', sales_order: '销售订单', purchase_request: '采购申请', issue: '出库', transfer: '调拨' } },
    above: { label: '超过', help: '按公司本币计算，含税。填零表示每张订单都要审批。采购申请、出库和调拨没有价格，因此每一张都要审批。' },
    approvers: { label: '审批人', help: '其中一位决定即可。每一位都要有“审批人”岗位。' },
    own_documents_too: { label: '也可审批自己的单据', help: '勾选后，审批人可以批准自己编写的单据；否则要由其他人批准。' },
    active: { label: '启用' },
    active_key: { label: '启用标识' },
  },
  _views: { default: { label: '全部审批规则' } },
  _sections: { approval: { label: '审批' } },
};
