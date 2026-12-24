import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from './words.js';

/** What the objects of maintenance have in common: the Chinese of `src/objects/maintenance-fields.ts` and of `src/maintenance/runs-again.ts`. */
type Fields = NonNullable<ObjectTranslationData['fields']>;

export const steps = (label: string) => ({ label, inlineTitle: '步骤', relatedListTitle: '步骤' });
export const parts = (label: string) => ({ label, inlineTitle: '备件', relatedListTitle: '备件' });
export const place = { position: { label: '顺序' }, line_number: { label: '行号' } } satisfies Fields;
export const whatToDo = { label: '工作或检查内容' };
export const lastPlaces = { last_step: { label: '最后步骤序号' }, last_part: { label: '最后备件序号' } } satisfies Fields;

export const partFields = {
  ...place,
  item: { label: '物料' },
  quantity: { label: '数量' },
  unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
} satisfies Fields;
export const partValidations = { erp_quantity_decimals: atMostFiveDecimals('数量 {{ record.quantity }} ') };

/** What the meter shows, how much the machine has run, and the unit of both. */
export const METER_SHOWS = '表计读数';
export const RUN_IN_ALL = { label: '累计运行量', help: '设备一共运行了多少。更换表计之前与表计读数相同。' };
export const meterUnit = { meter_unit: { label: '表计单位' } } satisfies Fields;
export const meterThen = { meter_then: { label: '届时表计读数', help: '达到该运行量时表计显示的读数，更换表计后也适用。' } } satisfies Fields;

export const CAUSE = { label: '原因', options: { breakdown: '故障', maintenance: '维护', other: '其他' } };
export const NOW = '留空表示现在。';
/** What Finish and Cancel ask. */
export const runsAgain = {
  runs_again: { label: '设备已恢复运行', helpText: '仅用于停机中的设备。不勾选时继续计为停机。' },
  runs_since: { label: '恢复运行时间', helpText: '留空表示现在。工作在更早的日期完成时请填写。' },
};
