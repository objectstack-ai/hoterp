import type { ObjectTranslationData } from '@objectstack/spec/system';
import { FreeMaterialLines } from '../../../actions/index.js';
import { BASE_UNIT, HOW_TAKEN, lineValidation, OPERATION_OF_MATERIAL, WASTE } from '../making-words.js';
import { refusalsOf } from '../refusals.js';

const free = { label: '释放用料' };

export const erp_work_order_material: ObjectTranslationData = {
  label: '工单用料',
  pluralLabel: '工单用料',
  description: '工单的一种用料：需要多少、用了多少、还缺多少。',
  fields: {
    name: { label: '名称' },
    work_order: { label: '生产工单' },
    line_number: { label: '行号' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    base_quantity: { label: '数量', help: '按物料的基本单位，对应物料清单的产出数量。' },
    base_unit: BASE_UNIT,
    waste_percent: WASTE,
    how_taken: HOW_TAKEN,
    operation: OPERATION_OF_MATERIAL,
    warehouse: { label: '仓库', help: '留空时使用工单的用料仓库。' },
    planned_quantity: { label: '计划用量', help: '按工单现在的内容需要的数量，已含损耗。' },
    required_quantity: { label: '应耗数量', help: '最近一次下达时的计划用量。没有计划过的用料为零。' },
    issued_quantity: { label: '已领数量', help: '已经领用的数量。' },
    returned_quantity: { label: '已退数量', help: '已经退回的数量。' },
    taken_quantity: { label: '报工扣减数量', help: '报工时自动扣减的数量。' },
    used_quantity: { label: '已用数量', help: '已领和报工扣减的数量，减去已退数量。' },
    owed_quantity: { label: '欠扣数量', help: '已报工的件数用掉了，但当时没有库存可扣。下次报工时扣减。' },
    still_needed_quantity: { label: '还需数量', help: '工单还要用的数量。完工或取消后为零。' },
    reserved_quantity: { label: '已预留数量', help: '还需数量中，已在用料仓库留出库存的部分。' },
    more_than_planned_quantity: { label: '超计划数量', help: '超出应耗数量的部分，或扣减超出已报工件数所需的部分。' },
    released: { label: '已下达' },
    finished_on: { label: '完工日期' },
  },
  _actions: {
    erp_free_material_lines: { ...free, description: '释放为勾选用料预留的库存。', successMessage: '为这些用料预留的库存已释放。', refusals: refusalsOf(FreeMaterialLines) },
  },
  _validations: { erp_base_quantity_decimals: lineValidation },
  _views: { default: { label: '全部用料' }, owed: { label: '欠扣' }, reserved: { label: '已预留', bulkActions: { erp_free_material_lines: free } } },
  _sections: { material: { label: '用料' }, quantities: { label: '数量' } },
  _relatedLists: {
    erp_material_issue_line: { label: '领料与退料' }, erp_work_order: { label: '为它生产' }, erp_purchase_request_line: { label: '为它申请' }, erp_purchase_order_line: { label: '为它采购' },
  },
};
