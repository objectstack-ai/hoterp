import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PutAway } from '../../../actions/index.js';
import { convertStock } from '../conversion-words.js';
import { holdGoods } from './hold.js';
import { inspectGoods } from './inspection.js';
import { refusalsOf } from '../refusals.js';
import { SHELF } from '../shelf-words.js';

export const erp_stock_balance: ObjectTranslationData = {
  label: '现有库存',
  pluralLabel: '现有库存',
  description: '按物料、仓库、批次和货架列出的现有库存。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    warehouse: { label: '仓库' },
    batch: { label: '批次' },
    shelf: SHELF,
    warehouse_has_shelves: { label: '仓库有货架' },
    on_hand: { label: '现有库存' },
    waiting: { label: '待检', help: '等待检验完成。' },
    held: { label: '已扣留', help: '不合格或被隔离，还没有作出决定。' },
    usable_here: { label: '此处可用', help: '现有库存减去待检和已扣留的数量。批次已冻结或已过期时，在任何仓库都不能使用。' },
    batch_blocked: { label: '批次已冻结' },
    unit: { label: '单位' },
    expires_on: { label: '到期日' },
    last_counted_at: { label: '最近盘点时间' },
    last_stocktake: { label: '最近盘点单' },
    count_again_since: { label: '需重新盘点起始时间', help: '那时起过账了一笔出入库，它可能已经算在最近一次盘点里。' },
    batch_key: { label: '批次标识' },
  },
  _actions: {
    erp_convert_stock: convertStock,
    erp_hold_goods: holdGoods,
    erp_inspect_goods: inspectGoods,
    erp_put_away: {
      label: '上架',
      description: '生成一张调拨草稿，把货物移到常用货架，不包括待检和已扣留的货物。其余各行请填写货架，然后过账。',
      resultDialog: {
        title: '调拨草稿',
        description: '请在“出入库单”中检查，然后过账。',
        acknowledge: '关闭',
        columns: { made: { transfer: '调拨单', warehouse: '仓库', lines: '行数', without: '没有常用货架的行数' } },
        fields: { left: '没有上架的货物：待检、已扣留或已不在库' },
      },
      refusals: refusalsOf(PutAway),
    },
  },
  _views: { default: { label: '现有库存' }, not_on_a_shelf: { label: '未上架', bulkActions: { erp_put_away: { label: '上架' } } } },
};
