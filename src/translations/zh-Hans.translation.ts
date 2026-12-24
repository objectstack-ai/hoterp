import type { TranslationData } from '@objectstack/spec/system';
import { datasets } from './zh-Hans/datasets.js';
import { hookTexts } from './zh-Hans/hooks.js';
import * as objects from './zh-Hans/objects/index.js';

/** The title of the lines on a print. */
const LINES = { title: '明细' };

/**
 * Simplified Chinese (`zh-Hans`). Objects, datasets and refusals have files of their own in zh-Hans/, and the terms are listed in
 * zh-Hans/words.ts. The headings of the printed pages are translated where they are written, in src/pages/.
 */
export const zhHans: TranslationData = {
  objects,
  datasets,
  hooks: hookTexts,
  apps: {
    erp_app: {
      label: 'HotERP',
      navigation: {
        nav_home: { label: '首页' },
        nav_stock: { label: '库存' },
        nav_movements: { label: '出入库单' },
        nav_counts: { label: '盘点单' },
        nav_ledger: { label: '库存台账' },
        nav_past_date: { label: '历史库存' },
        nav_running_low: { label: '低库存' },
        nav_expiring: { label: '即将到期的批次' },
        nav_closing: { label: '库存关账' },
        nav_sales: { label: '销售' },
        nav_sales_home: { label: '概览' },
        nav_sales_orders: { label: '销售订单' },
        nav_to_deliver: { label: '待发货' },
        nav_reserved: { label: '已预留' },
        nav_deliveries: { label: '发货单' },
        nav_sales_prices: { label: '价格' },
        nav_purchasing: { label: '采购' },
        nav_purchasing_home: { label: '概览' },
        nav_purchase_requests: { label: '采购申请' },
        nav_to_order: { label: '待订购' },
        nav_purchase_orders: { label: '采购订单' },
        nav_to_receive: { label: '待收货' },
        nav_receipts: { label: '收货单' },
        nav_supplier_items: { label: '供应商物料' },
        nav_master_data: { label: '基础资料' },
        nav_items: { label: '物料' },
        nav_item_groups: { label: '物料组' },
        nav_warehouses: { label: '仓库' },
        nav_batches: { label: '批次' },
        nav_reorder_levels: { label: '补货设置' },
        nav_customers: { label: '客户' },
        nav_suppliers: { label: '供应商' },
        nav_manual: { label: '用户手册' },
      },
    },
  },
  dashboards: {
    erp_purchasing_home: {
      label: '采购概览',
      description: '同事申请的物料、供应商逾期未交的货物，以及需要处理的采购订单。',
      widgets: {
        late_to_receive: { title: '逾期未收货的订单行' },
        purchase_orders_reopened: { title: '待重新确认的订单' },
        requested_to_order: { title: '待订购的申请行' },
      },
    },
    erp_sales_home: {
      label: '销售概览',
      description: '客户在等的货物，以及需要处理的销售订单。',
      widgets: {
        to_deliver_this_week: { title: '本周待发货的订单行' },
        late_to_deliver: { title: '逾期未发货的订单行' },
        to_reserve_by_hand: { title: '待手动预留的订单行' },
        sales_orders_reopened: { title: '待重新确认的订单' },
        reserved_beyond_stock: {
          title: '超额预留',
          description: '每小时检查发现的预留数量超过可用数量的物料和仓库。这里没有列出任何内容时，库存足够满足所有预留。',
        },
      },
    },
    erp_stock_home: {
      label: '首页',
      description: '今天库存中需要处理的事项。',
      widgets: {
        running_low: { title: '低库存' },
        draft_movements: { title: '草稿出入库单' },
        expiring_batches: { title: '30 天内到期的批次' },
        draft_counts: { title: '待过账的盘点单' },
        count_again: {
          title: '需要重新盘点',
          description: '盘点后又有出入库或冲销的货物。这里没有列出任何货物时，就不需要重新盘点。',
        },
      },
    },
  },
  reports: {
    erp_expiring_batches: { label: '即将到期的批次', description: '30 天内到期、仍有库存的批次，按仓库列出，最先到期的排在最前。' },
    erp_stock_on_a_past_date: {
      label: '历史库存',
      description: '两个日期都要填写：第一笔出入库之前的某一天，以及要查询的那一天。否则显示今天的库存。',
    },
  },
  positions: {
    erp_administrator: { label: 'HotERP 管理员', description: '可以做仓管员、库存主管、基础资料管理员、销售和采购的全部工作。' },
    erp_master_data: { label: '基础资料管理员', description: '维护物料、仓库、批次、客户、供应商和销售价格。' },
    erp_sees_costs: { label: '可查看成本', description: '可以查看和填写入库的单位成本，也可以查看采购订单的价格。' },
    erp_purchasing: { label: '采购', description: '向供应商订货，并跟进到货。' },
    erp_sales: { label: '销售', description: '接收并确认销售订单，并跟进发货。' },
    erp_stock_clerk: { label: '仓管员', description: '办理入库、出库、调拨、发货和盘点。' },
    erp_stock_manager: { label: '库存主管', description: '可以做仓管员的全部工作，还可以更正库存、过账盘点单、冲销和关账。' },
  },
  permissions: {
    erp_employee: { label: '员工', description: '可以查看物料、仓库和现有库存，并提出采购申请。每个成员都有这项权限。' },
    erp_master_data: { label: '基础资料', description: '维护物料、仓库、批次、客户、供应商和销售价格。' },
    erp_sees_costs: { label: '可查看成本', description: '额外允许查看和填写成本：入库明细的单位成本，以及采购订单的价格。' },
    erp_purchasing: { label: '采购', description: '处理采购申请，向供应商订货，维护供应商的价格，并准备收货单。' },
    erp_sales: { label: '销售', description: '接收并确认销售订单，为它们预留库存，并准备发货单。' },
    erp_stock_clerk: { label: '仓管员', description: '办理入库、出库、调拨、发货和盘点。' },
    erp_stock_manager: { label: '库存主管', description: '包含仓管员的全部权限，还可以过账更正和盘点单、冲销、关账以及查看成本。' },
  },
  books: {
    erp_user_manual: {
      label: 'HotERP 用户手册',
      description: '公司如何用 HotERP 管理库存、采购和销售。',
      groups: { basics: { label: '基本操作' }, stock: { label: '库存' }, orders: { label: '采购与销售' } },
    },
  },
  mappings: {
    erp_customer_address_spreadsheet: { label: '从表格导入客户地址' },
    erp_customer_spreadsheet: { label: '从表格导入客户' },
    erp_item_spreadsheet: { label: '从表格导入物料' },
    erp_item_unit_spreadsheet: { label: '从表格导入物料的其他单位' },
    erp_sales_price_spreadsheet: { label: '从表格导入销售价格' },
    erp_stock_movement_line_spreadsheet: { label: '从表格导入出入库明细' },
    erp_supplier_item_spreadsheet: { label: '从表格导入供应商物料' },
    erp_supplier_spreadsheet: { label: '从表格导入供应商' },
    erp_warehouse_spreadsheet: { label: '从表格导入仓库' },
  },
  packages: { 'app.objectstack.hoterp': { name: 'HotERP' } },
  pages: {
    erp_count: { label: '盘点单' },
    erp_counting_sheet: { label: '盘点表' },
    erp_movement: { label: '出入库单' },
    erp_movement_slip: { label: '出入库单据' },
    erp_delivery: { label: '发货单' },
    erp_delivery_note: { label: '送货单', components: { erp_lines: LINES, erp_open_lines: { title: '尚未发货' } } },
    erp_picking_slip: { label: '拣货单', components: { erp_lines: LINES } },
    erp_purchase_order: { label: '采购订单' },
    erp_purchase_order_print: { label: '采购订单', components: { erp_lines: LINES, erp_lines_plain: LINES } },
    erp_purchase_receipt: { label: '收货单' },
    erp_purchase_request: { label: '采购申请' },
    erp_sales_order: { label: '销售订单' },
    erp_sales_order_print: { label: '订单确认书', components: { erp_lines: LINES, erp_lines_plain: LINES } },
  },
  flows: {
    erp_rejected_request_notice: {
      label: '采购申请驳回通知',
      nodes: { start: { label: '采购申请被驳回' }, tell_writer: { label: '通知申请人' }, end: { label: '结束' } },
    },
    erp_reserved_beyond_notice: {
      label: '超额预留通知',
      nodes: {
        start: { label: '预留超过可用数量' },
        tell_keeper: { label: '通知仓库负责人' },
        mark_told: { label: '标记为已发送' },
        end: { label: '结束' },
      },
    },
    erp_low_stock_notice: {
      label: '低库存通知',
      nodes: { start: { label: '物料低于最低库存' }, tell_keeper: { label: '通知仓库负责人' }, end: { label: '结束' } },
    },
  },
};
