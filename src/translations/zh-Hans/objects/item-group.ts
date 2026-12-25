import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_item_group: ObjectTranslationData = {
  label: '物料组',
  pluralLabel: '物料组',
  description: '为列表、报表和盘点给物料分组。一个组可以属于另一个组。',
  fields: {
    name: { label: '名称' },
    parent_group: { label: '上级组', help: '最上层的组留空。' },
    sales_account: { label: '销售科目', help: '会计软件中的科目。留空时使用最近的上级组的科目。' },
    purchase_account: { label: '采购科目', help: '会计软件中用于服务的科目，库存物料计入销售成本。留空时使用最近的上级组的科目。' },
  },
  _views: { default: { label: '全部物料组' } },
};
