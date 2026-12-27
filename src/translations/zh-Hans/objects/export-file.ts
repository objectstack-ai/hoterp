import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_export_file: ObjectTranslationData = {
  label: '导出文件',
  pluralLabel: '导出文件',
  description: '财务导出的各个表格，可以下载。',
  fields: {
    accounting_export: { label: '财务导出' },
    sheet: {
      label: '文件',
      options: {
        customers: '客户', suppliers: '供应商', sales_bills: '客户账单', sales_bill_lines: '客户账单明细', sales_bill_taxes: '客户账单税额', purchase_bills: '供应商账单', purchase_bill_lines: '供应商账单明细',
        purchase_bill_taxes: '供应商账单税额', customer_payments: '收款', supplier_payments: '付款', matches: '核销和冲减', cost_journal: '成本凭证', quickbooks_invoices: 'QuickBooks Online 发票', quickbooks_by_hand: '需在 QuickBooks Online 手工录入',
      },
    },
    part: { label: '分册', help: '较长的表格分成几个文件。' },
    rows: { label: '行数' },
    export_status: { label: '导出状态' },
    position: { label: '顺序' },
    next: { label: '下一段' },
    columns: { label: '列' },
  },
  _actions: { erp_download_excel: { label: '下载 Excel' }, erp_download_csv: { label: '下载 CSV' }, erp_download_invoices: { label: '下载 QuickBooks Online 用的 CSV' } },
  _views: { default: { label: '全部导出文件' } },
  _relatedLists: { erp_export_row: { label: '内容' }, erp_export_invoice_row: { label: '发票行' } },
};
