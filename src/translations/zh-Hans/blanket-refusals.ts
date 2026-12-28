import type { BLANKET_REFUSALS as ENGLISH } from '../../posting/blanket-refusals.js';
import { MORE } from './order-refusals.js';

/** The refusals of `src/posting/blanket-refusals.ts` in Simplified Chinese. */
export const BLANKET_REFUSALS = {
  BLANKET_JUST_CHANGED: { message: '{{document}} 刚刚被确认、关闭或取消，你的修改没有保存。如需修改，请先重新打开它。' },
  BLANKET_ALREADY_CONFIRMED: { message: '{{document}} 已经确认。' },
  BLANKET_IS_DRAFT: {
    message: '{{document}} 还是草稿，请先确认。',
    reasons: {
      reopen: { message: '{{document}} 已经是草稿。请直接修改，再确认。' },
      close: { message: '{{document}} 从未确认过，没有订单从中取货。请取消或删除它。' },
    },
  },
  BLANKET_IS_CLOSED: { message: '{{document}} 已关闭，请先重新打开。' },
  BLANKET_IS_CANCELLED: { message: '{{document}} 已取消，不能恢复。请新建一张框架订单。' },
  BLANKET_WAS_CONFIRMED: { message: '{{document}} 曾经确认过，不能删除。请取消它；如果已有订单从中取货，请关闭它。' },

  BLANKET_WITHOUT_LINES: {
    message: '{{document}} 还没有明细行。请至少添加一行，再确认。',
    reasons: { zero: { message: '{{document}} 每一行的数量都是零。请至少填写一行的数量，或取消它。' } },
  },
  BLANKET_TOO_LONG: { message: '{{document}} 有 {{lines}} 行，而一张框架订单最多 500 行。请把其余的行放到另一张。' },
  BLANKET_ITEM_TWICE: { message: '{{document}} 的第 {{line}} 行和第 {{other_line}} 行都是 {{item}}。请把全部数量放在其中一行。' },

  BLANKET_KEEPS_PARTY: {
    message: '{{document}} 曾经确认过，客户和币种不能再改。如果是另一个客户，请新建一张框架订单。',
    reasons: { supplier: { message: '{{document}} 曾经确认过，供应商和币种不能再改。如果是另一个供应商，请新建一张框架订单。' } },
  },
  BLANKET_LINE_KEEPS_ITEM: { message: '{{document}} 的第 {{line}} 行已经确认过，物料和单位不能再改。请另加一行。' },
  BLANKET_LINE_IS_NAMED: { message: '{{document}} 的第 {{line}} 行不能删除，因为 {{other}} 引用了它。如果没有订单从中取货，请把数量改为零。' },
  LESS_THAN_TAKEN: { message: '第 {{line}} 行：{{quantity}} {{item}} 少于订单已经取用的 {{taken}}。' },
  BLANKET_HAS_TAKEN: { message: '{{document}} 没有取消，因为订单已经取用了第 {{line}} 行的 {{taken}} {{item}}。请改为关闭。' },

  NOT_FROM_THIS_BLANKET: {
    message: '第 {{line}} 行不能从 {{blanket}} 取货。',
    reasons: {
      never_confirmed: { message: '第 {{line}} 行不能从 {{blanket}} 取货：它从未确认过。' },
      customer: { message: '第 {{line}} 行不能从 {{blanket}} 取货：它属于另一个客户。' },
      supplier: { message: '第 {{line}} 行不能从 {{blanket}} 取货：它属于另一个供应商。' },
      currency: { message: '第 {{line}} 行不能从 {{blanket}} 取货：它的币种不同。' },
      item: { message: '第 {{line}} 行订购的是 {{item}}，而 {{blanket}} 的这一行是 {{other_item}}。' },
    },
  },
  KEEPS_BLANKET_LINE: { message: '{{document}} 的第 {{line}} 行已经确认过，所以继续从 {{blanket}} 取货。请减少它的数量，其余的另加一行。' },
  LINE_TAKES: { message: '{{document}} 的第 {{line}} 行取用了 {{blanket}} 的 {{takes}} {{item}}，暂时不能删除。请把数量改为零并确认订单，然后就可以删除。' },

  BLANKET_NOT_ENOUGH: {
    message: '{{document}} 没有确认。',
    reasons: {
      left: {
        message:
          '第 {{line}} 行：{{blanket}} 约定的 {{agreed}} {{item}} 还剩 {{left}}，而这张订单要再取用 {{more}}。请减少数量，或把超出的部分另放一行、不从框架订单取货，或提高 {{blanket}} 的数量。',
      },
      changed: { message: '第 {{line}} 行：{{blanket}} 正在修改。它重新确认之后，这张订单才能确认。' },
      closed: { message: '第 {{line}} 行：{{blanket}} 已关闭，不能再从中取货。' },
      cancelled: { message: '第 {{line}} 行：{{blanket}} 已取消，不能从中取货。' },
      period: { message: '第 {{line}} 行：{{blanket}} 适用于订单日期在 {{from}} 至 {{through}} 的订单，而这张订单的日期是 {{date}}。' },
      customer: { message: '第 {{line}} 行：{{blanket}} 属于另一个客户。' },
      supplier: { message: '第 {{line}} 行：{{blanket}} 属于另一个供应商。' },
      currency: { message: '第 {{line}} 行：{{blanket}} 的币种不同。' },
      item: { message: '第 {{line}} 行订购的是 {{item}}，而 {{blanket}} 的这一行是 {{other_item}}。' },
      gone: { message: '第 {{line}} 行：它取货的框架订单行已被删除。请另选一行，或留空。' },
      more: MORE,
    },
  },

  NOTHING_TO_CALL_OFF: {
    message: '没有生成订单。',
    reasons: {
      not_confirmed: { message: '以下框架订单不是已确认状态，不能下达订单：{{items}}。' },
      not_running: { message: '今天不在以下框架订单的期间内：{{items}}。' },
      customer: { message: '以下框架订单的客户已停用：{{items}}。' },
      supplier: { message: '以下框架订单的供应商已停用：{{items}}。' },
      warehouse_inactive: { message: '以下框架订单的仓库已停用：{{items}}。请重新打开并选择其他仓库。' },
      nothing_left: { message: '以下明细没有可以下达的剩余数量：{{items}}。' },
      item_inactive: { message: '以下明细的物料已停用：{{items}}。' },
      drafts: { message: '以下草稿中已经有 {{items}}：{{drafts}}。' },
      several: { message: '数量只能用于一行。请只勾选这一行，或把数量留空。' },
    },
  },
  MORE_THAN_LEFT: {
    message: '第 {{line}} 行：{{blanket}} 还剩 {{left}} {{item}}，少于 {{quantity}}。没有生成订单。',
    reasons: { drafts: { message: '第 {{line}} 行：除去 {{drafts}} 中已有的数量，{{blanket}} 还剩 {{left}} {{item}}，少于 {{quantity}}。没有生成订单。' } },
  },
} satisfies { [C in keyof typeof ENGLISH]: { message: string; reasons?: Record<string, { message: string }> } };
