import type { ObjectTranslationData } from '@objectstack/spec/system';
import { operationFields, operationValidations } from '../making-words.js';

export const erp_bill_of_materials_operation: ObjectTranslationData = {
  label: '物料清单工序',
  pluralLabel: '物料清单工序',
  description: '按物料清单生产时的一道工序。',
  fields: { bill: { label: '物料清单', inlineTitle: '工序', relatedListTitle: '工序' }, ...operationFields },
  _validations: operationValidations,
  _views: { default: { label: '全部工序' } },
};
