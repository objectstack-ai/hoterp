import type { CONVERSION_REFUSALS as ENGLISH } from '../../posting/conversion-refusals.js';
import type { Translated } from './refusals.js';

/** The refusals of `src/posting/conversion-refusals.ts` in Simplified Chinese. */
export const CONVERSION_REFUSALS: Pick<Translated, keyof typeof ENGLISH> = {
  CONVERSION_ONE_SIDED: {
    message: '{{document}} 只写了转出的物料，没有写转入的物料。',
    reasons: {
      no_in: { message: '{{document}} 没有转入的物料。请添加方向为“转入”的明细，写明转成了什么。' },
      no_out: { message: '{{document}} 没有转出的物料。请添加方向为“转出”的明细，写明用什么来转换。' },
    },
  },
  ITEM_ON_BOTH_SIDES: { message: '第 {{line}} 行：{{item}} 既转出又转入。一种物料只能在一边。' },
  NOTHING_TO_CONVERT: { message: '{{item}} 在这里没有可用的数量：正在待检、已扣留，或者已经没有了。' },
  SHARE_BY_MISSING: {
    message: '{{document}} 转入了多种物料。请在“成本分摊方式”中选择它们如何分摊成本。',
    reasons: { units: { message: '{{document}} 转入的物料基本单位不同，不能按数量分摊成本：{{items}}。请选择“填写份额”，并在每一行填写份额。' } },
  },
  SHARE_MISSING: {
    message: '第 {{line}} 行：请填写 {{item}} 的成本份额，不计成本则填 0。',
    reasons: { all_zero: { message: '{{document}} 的份额全部是 0，成本没有去处。请至少填写一个大于 0 的份额。' } },
  },
  NEW_BATCH_NOT_USED: {
    message: '第 {{line}} 行：{{item}} 不按批次管理。请清空新批次和到期日。',
    reasons: { two: { message: '第 {{line}} 行：{{item}} 同时填写了批次和新批次，请只保留一个。' } },
  },
  EXPIRES_AFTER_WHAT_GOES_IN: {
    message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 在 {{expires_on}} 到期，而转出的货物在 {{earliest}} 就到期。请在“新批次”中填写另一个批号。',
    reasons: {
      never: { message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 没有到期日，而转出的货物在 {{earliest}} 到期。请在“新批次”中填写另一个批号。' },
      typed: { message: '第 {{line}} 行：{{item}} 的到期日不能是 {{expires_on}}，因为转出的货物在 {{earliest}} 就到期。请填写这一天或更早的日期。' },
    },
  },
  EXPIRY_OF_BATCH_STAYS: { message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 已经使用，不能在这里更改到期日。请清空到期日，或在“新批次”中填写另一个批号。' },
  EXPIRY_IS_LOST: { message: '{{document}} 没有过账：转出的货物在 {{expires_on}} 到期，而以下物料不按批次管理，以后就没人知道到期日了：{{items}}。只有库存主管可以过账。' },
  CONVERSION_NOT_IN_FORCE: { message: '{{document}} 没有过账或已被冲销，不能附加成本。' },
};
