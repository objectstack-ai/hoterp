import type { ObjectTranslationData } from '@objectstack/spec/system';
import { outcomesOf } from '../../quality/workshop/report-outcomes.js';
import { atMostFiveDecimals } from './words.js';

/** What the objects of production have in common: the Chinese of `src/objects/making.ts`. */
type Fields = NonNullable<ObjectTranslationData['fields']>;

export const NOTE = { label: '备注' };
export const TODAY = { label: '今天' };
export const LAST_LINE = { label: '最后行号' };
export const BASE_UNIT = { label: '基本单位' };
export const MAY_MAKE_MORE = { label: '允许超产', help: '合格数量最多可以超出工单数量的百分比。' };
export const WASTE = { label: '损耗', help: '加工中损耗的百分比，计划用量会相应增加。' };
export const HOW_TAKEN = {
  label: '用料方式',
  help: '报工时扣减：报工会自动从库存扣减。手动领料：由人领用，按批次管理的物料都要这样。留空时由物料决定。',
  options: { when_reported: '报工时扣减', by_hand: '手动领料' },
};
export const OPERATION_OF_MATERIAL = { label: '工序', help: '使用它的工序。留空时为第一道报工的工序。' };

/** For a material of a work order, and not for a sales order line. */
export const forMaterial = (help: string) => ({ label: '对应工单用料', help });
export const namesOneOfThem = (made: string) => ({ message: `${made}只能对应销售订单行或工单用料中的一个，不能两个都填。` });

/** The operations of a bill and of a work order. */
export const operationFields = {
  title: { label: '工序' },
  operation_number: { label: '序号', help: '工序按这个顺序进行。请按 10、20、30 填写，方便以后插入。' },
  name: { label: '名称' },
  setup_minutes: { label: '准备分钟数', help: '每张工单一次，与生产数量无关。' },
  minutes: { label: '加工分钟数', help: '按物料清单的产出数量计算。' },
  reported: { label: '报工', help: '这道工序要报工。最后一道工序总是要报工。' },
  plan: { label: '检验方案', help: '合格的产品要先按这个方案检验，才能转到下一步。有检验方案的工序总是要报工。' },
  instructions: { label: '作业说明' },
  work_center: { label: '工作中心' },
  service: { label: '服务', help: '只在由供应商完成时填写：每件产品采购一个的服务。这样的工序总是要报工，也没有分钟数。' },
} satisfies Fields;
export const operationValidations = {
  erp_setup_minutes_decimals: atMostFiveDecimals('{{ record.name }} 的准备分钟数'),
  erp_minutes_decimals: atMostFiveDecimals('{{ record.name }} 的加工分钟数'),
};
export const lineValidation = atMostFiveDecimals('第 {{ record.line_number }} 行：数量');

/** Why pieces were lost, on a report and on a receipt line. */
export const SCRAP_REASONS = { material: '用料', machine: '机器', work: '操作', other: '其他' };
/** The states of an issue, a return and a report. */
export const POSTED_STATUS = { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } };
export const REVERSES = { label: '冲销的单据' };

/** What posting a report says beyond that it is posted. */
export const reportOutcomes = (report: string) =>
  outcomesOf(`${report} 已过账。`, {
    to_inspect: '合格品要先检验：{{ result.inspection }}。',
    expiry: '批次 {{ result.batch }} 原到期日为 {{ result.was }}，实际生产日期为 {{ result.made_on }}，到期日改为 {{ result.expires_on }}。',
    count_again: '它变动的货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
  }, '');
