import type { ObjectTranslationData } from '@objectstack/spec/system';
import { SHELF } from './shelf-words.js';

/** What the objects of quality have in common: the Chinese of `src/objects/quality-fields.ts`. The terms are listed in words.ts. */
type Fields = NonNullable<ObjectTranslationData['fields']>;

export const goods = {
  item: { label: '物料' },
  warehouse: { label: '仓库' },
  batch: { label: '批次' },
  shelf: SHELF,
  unit: { label: '单位' },
  supplier: { label: '供应商' },
  work_order: { label: '生产工单' },
  operation: { label: '工序' },
} satisfies Fields;
export const source = {
  source_object: { label: '来源对象' },
  source_record: { label: '来源记录' },
  source_line: { label: '来源明细' },
  source_line_number: { label: '来源行号' },
  source_document_number: { label: '来源单据', help: '带来这些货物的收货单、退货单或报工单。' },
} satisfies Fields;
/** On an inspection and a decision whose pieces came into stock. */
export const cameInWith = { label: '入库台账记录' };
export const where_they_stand = { label: '存放位置', help: '例如收货区 3 号货架。货物仍属于原来的仓库。' };
export const checkFields = {
  what: { label: '检验内容' },
  kind: { label: '类型', options: { yes_or_no: '是非判断', measured: '测量' } },
  unit: { label: '测量单位', help: '例如 mm、% 或 °C。' },
  lowest: { label: '下限', help: '仍算合格的最小值。' },
  highest: { label: '上限', help: '仍算合格的最大值。' },
} satisfies Fields;
/** The hold on a line of a document. */
export const holdOfLine = { label: '扣留单' };

export const REASONS_TO_HOLD = {
  material: '用料',
  machine: '机器',
  work: '操作',
  damaged_on_the_way: '运输损坏',
  wrong_goods: '货物不符',
  used_up_in_testing: '检验消耗',
  other: '其他',
};
/** How much a button works on. */
export const upToUsable = { label: '数量', helpText: '按基本单位填写，不能超过此处可用数量。' };
/** What Post says when something waits. `number` is the field with the number of the document. */
export const toInspect = (number: string) => {
  const posted = `{{ record.${number} }} 已过账。其中 {{ result.to_inspect }} 行的货物要先检验，检验完成前谁都不能使用。`;
  return { to_inspect: posted, to_inspect_and_count_again: `${posted}这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。` };
};
