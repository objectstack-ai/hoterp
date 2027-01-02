import type { COST_REFUSALS as ENGLISH } from '../../posting/cost-refusals.js';
import type { Translated } from './refusals.js';

/** The refusals of `src/posting/cost-refusals.ts` in Simplified Chinese. */
export const COST_REFUSALS: Pick<Translated, keyof typeof ENGLISH> = {
  COST_ENTRY_NOT_POSTED: {
    message: '{{document}} 没有过账。',
    reasons: {
      names_nothing: { message: '第 {{line}} 行：请选择货物，即收货明细或出入库明细；设定成本时也可以选盘点明细。' },
      names_two: { message: '第 {{line}} 行：选了两种货物来源，请只保留一种。' },
      twice: { message: '第 {{line}} 行：这些货物已经在第 {{other_line}} 行。' },
      not_posted: { message: '第 {{line}} 行：{{receipt}} 还没有过账。' },
      nothing_in: { message: '第 {{line}} 行：{{receipt}} 没有让 {{goods}} 入库，所以没有可以计成本的货物。' },
      of_reversal: { message: '第 {{line}} 行：{{receipt}} 是冲销单，它退回的货物仍按原来的成本计。请选择这些货物最初入库的明细。' },
      goods_gone: { message: '第 {{line}} 行：{{receipt}} 的 {{goods}} 已全部退回或冲销，请删除这一行。' },
      gone_by_then: { message: '第 {{line}} 行：{{receipt}} 的 {{goods}} 到 {{date}} 已全部退回或冲销，成本只能用于这一天之前。请使用更早的日期，或删除这一行。' },
      gone_for_good: { message: '第 {{line}} 行：{{receipt}} 的 {{goods}} 到 {{date}} 已全部退回或冲销，在此之前也没有可以设定成本的日期。请删除这一行。' },
      found: { message: '第 {{line}} 行：{{goods}} 是盘盈的货物，不能附加成本，请改用“设定成本”。' },
      cost_missing: { message: '第 {{line}} 行：请填写单位成本，零也可以。' },
      cost_typed: { message: '第 {{line}} 行：附加成本不填单位成本。请清空它，或把类型改为“设定成本”。' },
      other_item: { message: '第 {{line}} 行：单位成本是为 {{goods}} 填写的，而 {{receipt}} 入库的是 {{other_goods}}。请填写 {{other_goods}} 的单位成本，再保存这一行。' },
      ordered_price: { message: '第 {{line}} 行：{{goods}} 在 {{order}} 上有价格。请重新打开订单，改正价格后再确认。' },
      no_currency: { message: '公司还没有选择本币，请管理员在“设置 > 本地化”中选择。' },
      amount_missing: { message: '请填写金额，必须大于零。' },
      amount_decimals: { message: '{{amount}} 的小数位数多于 {{currency}} 的 {{decimals}} 位。请改正金额。' },
      amount_whole: { message: '{{currency}} 没有小数，不能填 {{amount}}。请改正金额。' },
      bill_not_in_force: { message: '{{bill}} 不是已过账的账单，或者已被冲销。请选择其他明细。' },
      bill_goods: { message: '{{bill}} 第 {{bill_line}} 行是 {{goods}}，它的成本已经在收货单上。请选择没有货物的明细，或服务的明细。' },
      bill_later: { message: '{{bill}} 的日期是 {{date}}。请使用这一天或之后的日期。' },
      bill_used: { message: '{{bill}} 第 {{bill_line}} 行已经由 {{other}} 附加到货物上。请先冲销它。' },
      bill_used_then: { message: '附加了 {{bill}} 第 {{bill_line}} 行的 {{other}} 在 {{date}} 被冲销。请使用这一天或之后的日期。' },
      bill_nothing_left: { message: '{{bill}} 第 {{bill_line}} 行已全部退账，没有剩余金额。' },
      bill_amount: { message: '{{bill}} 第 {{bill_line}} 行的成本是 {{cost}}，而这里填的是 {{amount}}。请把金额留空。' },
      conversion_and_lines: { message: '既选了 {{receipt}}，又有明细行。请删除明细行，或清空转换单。' },
      conversion_not_in_force: { message: '{{receipt}} 不是已过账的转换单，或者已被冲销。请选择其他转换单。' },
      more: { message: '还有 {{count}} 条。' },
    },
  },
};
