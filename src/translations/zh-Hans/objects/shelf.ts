import type { ObjectTranslationData } from '@objectstack/spec/system';
import { WhatLiesHere } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

export const erp_shelf: ObjectTranslationData = {
  label: '货架',
  pluralLabel: '货架',
  description: '仓库里的一个位置：房间、一排货架或一个货架。只有里面没有其他货架的才能放货。',
  fields: {
    warehouse: { label: '仓库', help: '货架始终属于这个仓库，不能更换。' },
    code: { label: '编码', help: '与标签上写的一样，不含空格。编码按文字排序：请写成 01、02，或者填写顺序号。' },
    name: { label: '名称' },
    stands_in: { label: '所在位置', help: '它在哪个房间或哪一排里，最多五层。放过货物的货架里面不能再设货架。' },
    walk_number: { label: '顺序号', help: '在同一个位置里，按什么顺序走过这些货架。没有顺序号的排在最后，按编码排序。' },
    active: { label: '启用', help: '停用的货架不能再放货。还有库存的货架不能停用。' },
    path: { label: '路径' },
    full_code: { label: '仓库和编码', help: '导入时用它指定货架。' },
    used: { label: '放过货物', help: '上面放过货物。这样的货架不能删除，里面也不能再设货架。' },
    place: { label: '排序位置' },
    barcode: { label: '条码' },
  },
  _actions: {
    erp_what_lies_here: {
      label: '查看货物',
      description: '按货架顺序列出这个货架和它里面全部货架上的货物。',
      resultDialog: {
        title: '架上货物',
        description: '按每种物料的基本单位。',
        acknowledge: '关闭',
        columns: { here: { shelf: '货架', code: '物料', name: '名称', batch: '批次', on_hand: '现有库存', unit: '单位', waiting: '待检', held: '已扣留' } },
        fields: { more: '未列出的行数，请打开里面的货架查看' },
      },
      refusals: refusalsOf(WhatLiesHere),
    },
    erp_print_shelf_label: { label: '打印标签', description: '印有货架编码和条码的标签。' },
  },
  _views: { default: { label: '按货架' }, tree: { label: '层级' } },
  _sections: { shelf: { label: '货架' }, place: { label: '位置' } },
  _relatedLists: { erp_stock_balance: { label: '架上货物' }, erp_usual_shelf: { label: '常放物料' } },
};
