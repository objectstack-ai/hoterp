import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PostProductionReport, ReverseProductionReport, StopWork } from '../../../actions/index.js';
import { BASE_UNIT, NOTE, POSTED_STATUS, REVERSES, SCRAP_REASONS, TODAY } from '../making-words.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals } from '../words.js';

export const erp_production_report: ObjectTranslationData = {
  label: '报工单',
  pluralLabel: '报工单',
  description: '工单的一道工序做了多少合格品和报废品，用了多少分钟。',
  fields: {
    report_number: { label: '单号' },
    status: POSTED_STATUS,
    posted_at: { label: '过账时间' },
    work_order: { label: '生产工单' },
    operation: { label: '工序' },
    product: { label: '产品', help: '从工单带入。' },
    report_date: { label: '日期', help: '实际完成的日期。可以早于今天，不能晚于今天。' },
    good_quantity: { label: '合格数量', help: '转到下一道工序的件数；最后一道工序的合格品入库。' },
    scrapped_quantity: { label: '报废数量', help: '损失的件数。它们同样用掉了用料。' },
    scrap_reason: { label: '报废原因', options: SCRAP_REASONS },
    minutes: { label: '分钟数', help: '留空时使用开工以来的时间。' },
    started_at: { label: '开工时间' },
    person: { label: '报工人' },
    done_by: { label: '操作人', help: '由其他人完成时填写，例如没有登录账号的人。' },
    batch_number: { label: '批次号', help: '用于按批次管理的产品的最后一道工序。留空时使用工单号。' },
    batch: { label: '批次', help: '产品入到的批次。' },
    report_anyway: { label: '仍然报工', help: '库存中的用料不够时，有多少扣多少。不够的部分记在工单上，下次报工时扣减。' },
    product_warehouse: { label: '仓库', help: '合格品入到的仓库。' },
    receipt_line: { label: '收货明细', help: '生成这张报工单的收货单。' },
    note: NOTE,
    reverses: REVERSES,
    started_key: { label: '开工标识' },
    base_unit: BASE_UNIT,
    today: TODAY,
  },
  _actions: {
    erp_post_production_report: {
      label: '过账',
      confirmText: '确定按单据上的日期过账 {{ record.report_number }}？过账后不能再修改，只能冲销。',
      successMessage: '{{ record.report_number }} 已过账。',
      outcomeMessages: {
        count_again: '{{ record.report_number }} 已过账。它变动的货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
        expiry: '{{ record.report_number }} 已过账。批次 {{ result.batch }} 原到期日为 {{ result.was }}，实际生产日期为 {{ result.made_on }}，到期日改为 {{ result.expires_on }}。',
        count_again_and_expiry:
          '{{ record.report_number }} 已过账。批次 {{ result.batch }} 原到期日为 {{ result.was }}，实际生产日期为 {{ result.made_on }}，到期日改为 {{ result.expires_on }}。它变动的货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      refusals: refusalsOf(PostProductionReport),
    },
    erp_stop_work: {
      label: '停止',
      confirmText: '确定停止而不报工？开工记录会被删除。',
      successMessage: '已停止。',
      refusals: refusalsOf(StopWork),
    },
    erp_reverse_production_report: {
      label: '冲销',
      description: '从工单上减去这些件数，并退回这次报工扣减的用料。',
      submitText: '冲销',
      successMessage: '{{ record.report_number }} 已由 {{ result.report_number }} 冲销。',
      outcomeMessages: {
        count_again: '{{ record.report_number }} 已由 {{ result.report_number }} 冲销。它可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
      },
      params: { report_date: { label: '日期', helpText: '留空表示今天。不能早于报工单的日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseProductionReport),
    },
  },
  _validations: { erp_good_quantity_decimals: atMostFiveDecimals('合格数量'), erp_scrapped_quantity_decimals: atMostFiveDecimals('报废数量') },
  _views: { default: { label: '全部报工单' }, being_worked_on: { label: '进行中' }, drafts: { label: '草稿' } },
  _sections: { report: { label: '报工' }, who: { label: '人员与时间' } },
  _relatedLists: { erp_production_report_cost: { label: '成本' } },
};
