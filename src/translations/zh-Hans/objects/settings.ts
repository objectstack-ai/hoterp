import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ServicesElsewhere } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

export const erp_settings: ObjectTranslationData = {
  label: 'HotERP 设置',
  pluralLabel: 'HotERP 设置',
  description: '公司对 HotERP 的统一设置。语言、时区和币种在平台的设置中。',
  fields: {
    key: { label: '设置', options: { settings: '公司设置' } },
    main_warehouse: {
      label: '计划主仓库',
      help: '计划建议的数量都进入这个仓库。没有另外设置的仓库都和它一起计划。留空时不做任何计划。',
    },
    too_early_days: { label: '过早到货提醒天数', help: '比需要的日期早到超过这个天数时提醒。留空则不提醒。' },
    remind_stock_after: { label: '库存关账提醒（天）', help: '距离库存关账截止日超过这么多天时，在首页提醒库存主管。留空则从不提醒。' },
    remind_accounts_after: { label: '财务关账提醒（天）', help: '距离财务关账截止日超过这么多天时，在财务概览中提醒财务主管。留空则从不提醒。' },
    less_needed_percent: { label: '需求减少提醒比例', help: '实际需要的数量比已订的少超过这个百分比时提醒。' },
    reserve_days_ahead: { label: '最多提前几天预留', help: '只为这个天数内到期的订单预留库存，更晚的订单等日期临近时再预留。在订单上点“预留”，不管日期多远都会预留。修改后，订单会在十分钟内跟着更新。留空则为所有订单预留。' },
    approve_payments_above: {
      label: '付款超过多少需要批准',
      help: '按公司本币填写。付出的款项超过这个金额时，要先由财务主管批准才能过账；预付金额超过订单还可以预付的部分，或者没有写明用途的付款，也需要批准。留空时，只有付给已暂停付款的供应商的款项需要批准。',
    },
    approve_bills_above: {
      label: '不含货物的账单超过多少需要批准',
      help: '按公司本币填写。供应商账单中不含货物的明细行（例如租金、运费）的含税金额超过它时，要先由财务主管批准才能过账。留空则账单不需要批准。',
    },
    deliver_after_deposit: { label: '收齐定金才能发货', help: '订单要求的定金收齐以后，或者财务主管放行以后，发货单才能过账。' },
    own_documents_too: { label: '也可审批自己的单据', help: '打开后，审批人可以审批自己编写或自己提交审批的订单、采购申请、出库单和调拨单；否则要由其他人审批。' },
    stock_account: { label: '库存科目', help: '会计软件中的科目，下面各项相同。' },
    received_not_billed_account: { label: '已收货未开账单科目', help: '供应商已到货、还没有账单的部分。' },
    billed_not_here_account: { label: '已开账单未到货科目', help: '供应商已开账单、货还没有到的部分。' },
    delivered_not_billed_account: { label: '已发货未开账单科目', help: '已经发给客户、还没有开账单的货物的成本。填写与销售成本相同的科目，货物从发出那天起就计入成本。' },
    cost_of_goods_account: { label: '销售成本科目', help: '已给客户开账单的货物的成本。供应商账单中的库存物料也计入这个科目。' },
    own_use_account: { label: '自用科目' },
    samples_account: { label: '样品科目' },
    scrap_account: { label: '报废科目' },
    count_differences_account: { label: '盘点差异科目' },
    brought_back_account: { label: '自用退回科目', help: '自用后退回的货物。留空时使用自用科目。' },
    opening_stock_account: { label: '期初库存科目' },
    production_account: { label: '生产科目', help: '生产中耗用的和产出的。' },
  },
  _actions: {
    erp_services_elsewhere: {
      label: '外协加工的科目',
      description: '列出外协工序的服务中，账单没有计入生产科目的那些。',
      resultDialog: {
        title: '外协加工的科目',
        description: '外协加工的成本计入生产科目，所以它的账单也应当计入这个科目。请把下列每项服务所在物料组的采购科目改为生产科目。没有列出任何服务，表示外协工序的服务都已计入生产科目。',
        acknowledge: '关闭',
        fields: { production: '生产科目', services: '计入其他科目的服务' },
        columns: { services: { service: '服务', name: '名称', group: '物料组', account: '采购科目' } },
      },
      refusals: refusalsOf(ServicesElsewhere),
    },
  },
  _views: { default: { label: '设置' } },
  _sections: { planning: { label: '计划' }, approvals: { label: '审批' }, closing: { label: '关账' }, accounts: { label: '会计软件中的科目' } },
};
