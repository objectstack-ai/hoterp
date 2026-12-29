import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';

export const erp_cost_entry_line: ObjectTranslationData = {
  label: '成本单明细',
  pluralLabel: '成本单明细',
  description: '入库的货物，以及成本单给它的成本。',
  fields: {
    name: { label: '名称' },
    cost_entry: { label: '成本单' },
    line_number: { label: '行号' },
    receipt_line: { label: '收货明细', help: '按订单收到的货物。' },
    movement_line: { label: '出入库明细', help: '由出入库单入库的货物。' },
    count_line: { label: '盘点明细', help: '盘点时盘盈的货物。只用于设定成本。' },
    conversion_line: { label: '转换单明细' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    unit_cost: { label: '单位成本', help: '用于设定成本：一个基本单位的成本，按公司本币。' },
    share: { label: '分摊金额', help: '用于附加成本：过账时这些货物分到的部分。' },
    goods_gone: { label: '货物已不在', help: '用于附加成本：这些货物已全部退回或冲销，所以这笔成本又被取消。' },
  },
  _validations: { erp_unit_cost_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：成本') },
  _views: { default: { label: '全部明细' }, goods_gone: { label: '附加到已不在的货物', emptyState: { title: '没有这样的货物', message: '附加了成本、后来全部退回或冲销的货物会列在这里。' } } },
};
