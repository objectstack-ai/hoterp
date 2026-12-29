import type { ObjectTranslationData } from '@objectstack/spec/system';
import { MakeAccountingExport, TakeExportBack } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

export const erp_accounting_export: ObjectTranslationData = {
  label: '财务导出',
  pluralLabel: '财务导出',
  description: '交给财务软件的账单、收付款和成本。',
  fields: {
    export_number: { label: '单号' },
    through: { label: '截止日期', help: '日期在这一天及以前、还没有导出过的全部内容。' },
    status: { label: '状态', options: { making: '正在生成', made: '已导出', taking_back: '正在撤回', taken_back: '已撤回' } },
    busy: { label: '处理中' },
    clearing: { label: '正在删除文件' },
    collected_at: { label: '收集完成时间' },
    closing_turn: { label: '最近一次关账' },
    empty_sheet: { label: '没有行的表格' },
    empty_next: { label: '继续读取的位置' },
    closings: { label: '财务关账' },
    failure: { label: '中断原因', help: 'HotERP 每分钟会自动重试。' },
    note: { label: '备注' },
  },
  _actions: {
    erp_make_accounting_export: {
      label: '生成导出',
      description: '汇总还没有导出过的已过账账单、贷项单和收付款，以及核销和冲减。',
      submitText: '生成导出',
      successMessage: '{{ result.export_number }} 已生成。',
      outcomeMessages: {
        empty: '{{ result.export_number }} 是空的：截至这一天，没有还未导出的内容。',
        goes_on: '{{ result.export_number }} 内容较多，正在后台继续生成。状态变为“已导出”后即可下载文件。',
        stopped: '{{ result.export_number }} 出错中断，原因见它的页面。HotERP 每分钟会自动重试，财务主管也可以撤回它。',
      },
      params: { through: { label: '截止日期', helpText: '日期更晚的内容留到下一次导出。' }, note: { label: '备注' } },
      refusals: refusalsOf(MakeAccountingExport),
    },
    erp_take_export_back: {
      label: '撤回',
      confirmText: '确定撤回 {{ record.export_number }}？它的文件会被删除，其中的内容会进入下一次导出。只能撤回最新的一次导出。',
      successMessage: '{{ result.export_number }} 已撤回。',
      outcomeMessages: {
        goes_on: '{{ result.export_number }} 正在后台继续撤回。状态会变为“已撤回”。',
        stopped: '{{ result.export_number }} 还没有撤回：出错中断，原因见它的页面。HotERP 每分钟会自动重试。',
      },
      refusals: refusalsOf(TakeExportBack),
    },
  },
  _views: { default: { label: '全部导出', emptyState: { title: '没有导出记录', message: '点击“生成导出”，汇总要交给财务软件的已过账内容。' } } },
  _relatedLists: {
    erp_sales_bill: { label: '客户账单' }, erp_purchase_bill: { label: '供应商账单' }, erp_customer_payment: { label: '收款单' }, erp_supplier_payment: { label: '付款单' },
    erp_export_match: { label: '核销和冲减' }, erp_export_file: { label: '文件' },
  },
};
