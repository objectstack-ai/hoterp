import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_item: ObjectTranslationData = {
  label: '物料',
  pluralLabel: '物料',
  description: '公司采购、生产、储存和销售的货物。',
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    item_group: { label: '物料组' },
    base_unit: { label: '基本单位', help: '库存按这个单位记数。物料有出入库记录后不能再修改。' },
    decimals: { label: '小数位数', help: '基本单位的数量最多保留几位小数：按件填 0，按千克并精确到克填 3。' },
    batch_tracked: { label: '按批次管理', help: '勾选后，每次入库、出库和盘点都要写明批次。' },
    barcode: { label: '条码' },
    picture: { label: '图片' },
    description: { label: '说明' },
    active: { label: '启用', help: '停用的物料仍可以出库、调拨和盘点，但不能再入库。' },
  },
  _views: { default: { label: '启用的物料' }, all: { label: '全部物料' } },
  _sections: { item: { label: '物料' }, stock: { label: '库存管理方式' }, units: { label: '其他单位' } },
};
