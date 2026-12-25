import type { ObjectTranslationData } from '@objectstack/spec/system';
import { HeldGoodsTakeBack } from '../../../actions/index.js';
import { cameInWith } from '../quality-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_hold_decision: ObjectTranslationData = {
  label: '处理决定',
  pluralLabel: '处理决定',
  description: '扣留的货物怎样处理、处理了多少，以及由谁决定。',
  fields: {
    name: { label: '名称' },
    hold: { label: '扣留单' },
    decided_on: { label: '日期' },
    decision: {
      label: '决定',
      options: {
        good_after_all: '复判合格', use_as_is: '让步接收', inspect_again: '重新检验', scrap: '报废', return_to_supplier: '退回供应商', rework: '返工',
      },
    },
    quantity: { label: '数量' },
    unit: { label: '单位' },
    note: { label: '备注' },
    decided_by: { label: '决定人' },
    document_object: { label: '单据对象' },
    document_record: { label: '单据记录' },
    document_number: { label: '单据' },
    inspection: { label: '重新检验的检验单' },
    ledger_row: cameInWith,
    taken_back: { label: '已撤回' },
  },
  _actions: {
    erp_held_goods_take_back: {
      label: '撤回',
      confirmText: '确定撤回这个决定？这些产品会重新扣留，并重新计入工序的合格数量。',
      successMessage: '这些产品已重新扣留。',
      refusals: refusalsOf(HeldGoodsTakeBack),
    },
  },
};
