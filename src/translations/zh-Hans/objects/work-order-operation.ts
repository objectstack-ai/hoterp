import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ReportOperation, StartOperation } from '../../../actions/index.js';
import { BASE_UNIT, operationFields, operationValidations } from '../making-words.js';
import { refusalsOf } from '../refusals.js';

const FROM_ORDER = '从工单带入。';

export const erp_work_order_operation: ObjectTranslationData = {
  label: '工单工序',
  pluralLabel: '工单工序',
  description: '工单的一道工序：有多少可以做，已经做了多少。',
  fields: {
    work_order: { label: '生产工单' },
    ...operationFields,
    work_center: { ...operationFields.work_center },
    planned_minutes: { label: '计划分钟数', help: '按工单数量计算的准备和加工时间。' },
    product: { label: '产品', help: FROM_ORDER },
    due_on: { label: '计划完工日期', help: FROM_ORDER },
    good_quantity: { label: '合格数量', help: '这道工序做好且没有报废的件数。' },
    scrapped_quantity: { label: '报废数量', help: '这道工序损失的件数。' },
    to_inspect_quantity: { label: '待检数量', help: '合格数量中等待检验的件数，还没有转到下一道工序。' },
    held_quantity: { label: '扣留数量', help: '合格数量中检验不合格、还没有作出决定的件数。' },
    minutes_reported: { label: '已报分钟数' },
    ready_quantity: { label: '可做数量', help: '已经转到这里、现在就可以做的件数。' },
    left_to_do_quantity: { label: '剩余数量', help: '工单全部完成前，这道工序还要转出的件数。' },
    bill_operation: { label: '复制自' },
    released: { label: '已下达', help: '工单下达时已有这道工序。' },
    finished_on: { label: '完工日期' },
    base_unit: BASE_UNIT,
  },
  _actions: {
    erp_report_operation: {
      label: '报工',
      description: '{{ record.name }}：请填写做了多少。提交后立即过账，日期为今天。',
      submitText: '报工',
      successMessage: '{{ result.report_number }} 已过账。',
      outcomeMessages: {
        count_again: '{{ result.report_number }} 已过账。它变动的货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        expiry: '{{ result.report_number }} 已过账。批次 {{ result.batch }} 原到期日为 {{ result.was }}，实际生产日期为 {{ result.made_on }}，到期日改为 {{ result.expires_on }}。',
        count_again_and_expiry:
          '{{ result.report_number }} 已过账。批次 {{ result.batch }} 原到期日为 {{ result.was }}，实际生产日期为 {{ result.made_on }}，到期日改为 {{ result.expires_on }}。它变动的货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      params: {
        good_quantity: { label: '合格' },
        scrapped_quantity: { label: '报废' },
        scrap_reason: { helpText: '有报废时才填写。' },
        minutes: { label: '分钟数', helpText: '留空时使用开工以来的时间。' },
        batch_number: { label: '批次号', helpText: '用于按批次管理的产品的最后一道工序。留空时使用工单号。' },
        done_by: { label: '操作人', helpText: '由其他人完成时填写。' },
        report_anyway: { label: '仍然报工', helpText: '即使库存中的用料不够。不够的部分在下次报工时扣减。' },
      },
      refusals: refusalsOf(ReportOperation),
    },
    erp_start_operation: {
      label: '开工',
      description: '记录你现在开始，报工时会据此填写分钟数。',
      successMessage: '你已在 {{ record.name }} 开工。',
      outcomeMessages: { started_before: '你此前已在 {{ record.name }} 开工，没有任何改动。' },
      refusals: refusalsOf(StartOperation),
    },
  },
  _validations: operationValidations,
  _views: { default: { label: '全部工序' }, to_do: { label: '待办工序' } },
  _sections: { operation: { label: '工序' }, progress: { label: '进度' } },
  _relatedLists: { erp_work_order_material: { label: '用料' } },
};
