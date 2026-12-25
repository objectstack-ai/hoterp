import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ActivateBill, NewBillVersion } from '../../../actions/index.js';
import { BASE_UNIT, LAST_LINE, MAY_MAKE_MORE, NOTE, TODAY } from '../making-words.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals } from '../words.js';

const activate = { bulkActions: { erp_activate_bill: { label: '启用' } } };

export const erp_bill_of_materials: ObjectTranslationData = {
  label: '物料清单',
  pluralLabel: '物料清单',
  description: '产品由哪些用料、经过哪些工序做成。',
  fields: {
    name: { label: '名称' },
    item: { label: '产品' },
    item_code: { label: '物料编码' },
    version: { label: '版本', help: '按产品分别编号。' },
    status: { label: '状态', options: { draft: '草稿', active: '使用中', retired: '已停用' } },
    makes: { label: '产出数量', help: '这些用料和分钟数对应的产品数量。' },
    may_exceed_percent: MAY_MAKE_MORE,
    note: NOTE,
    base_unit: BASE_UNIT,
    active_key: { label: '使用中标识' },
    last_line_number: LAST_LINE,
    today: TODAY,
  },
  _actions: {
    erp_activate_bill: {
      label: '启用',
      confirmText: '确定启用这个版本？以后新建的工单都会使用它，它也不能再修改。现在使用中的版本会停用。',
      successMessage: '已启用：{{ result.bills }}。',
      refusals: refusalsOf(ActivateBill),
    },
    erp_new_bill_version: {
      label: '新建版本',
      description: '新建一张用料和工序相同的草稿，版本号加一。',
      successMessage: '已新建草稿版本 {{ result.version }}，用料和工序相同。',
      outcomeMessages: { attachments_stay: '已新建草稿版本 {{ result.version }}，用料和工序相同。附件仍留在版本 {{ result.old_version }}，请把还适用的重新添加。' },
      refusals: refusalsOf(NewBillVersion),
    },
  },
  _validations: { erp_makes_decimals: atMostFiveDecimals('产出数量') },
  _views: { default: { label: '使用中的物料清单' }, drafts: { label: '草稿', ...activate }, all: { label: '全部物料清单', ...activate } },
  _sections: { bill: { label: '物料清单' }, operations: { label: '工序' }, lines: { label: '用料' } },
  _relatedLists: { erp_bill_of_materials_operation: { label: '工序' }, erp_bill_of_materials_line: { label: '用料' } },
};
