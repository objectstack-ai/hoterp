import type { MONEY_REFUSALS as ENGLISH } from '../../posting/money-refusals.js';
import { MORE } from './order-refusals.js';

/** The refusals of `src/posting/money-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with the others. */
export const MONEY_REFUSALS = {
  MONEY_FOR_MANAGER: {
    message: '“期初”和“外部已结”的单据，只有财务主管可以过账。',
    reasons: {
      writing_off: { message: '冲减原因为“小额差异”或“不再收付”时，只有财务主管可以冲减。' },
      undoing: { message: '冲减原因为“小额差异”或“不再收付”时，只有财务主管可以撤销冲减。' },
      writing_off_payment: { message: '公司规定大额付款要先批准，所以付出去的款项只有财务主管可以冲减，否则多付的钱就查不到了。' },
      undoing_payment: { message: '公司规定大额付款要先批准，所以付出去的款项只有财务主管可以撤销核销，否则同一张账单可能再付一次。' },
    },
  },
  MONEY_BUSY: {
    message: '现在有很多人在处理 {{document}}，本次没有过账。请重试。',
  },
  NOTHING_TO_BILL: {
    message: '本次没有生成账单。',
    reasons: {
      nothing_open: { message: '{{documents}} 没有待开账单的内容。' },
      drafts: { message: '已在这些草稿上：{{drafts}}。' },
      not_confirmed: { message: '既未确认也未关闭：{{documents}}。' },
      before_tax: { message: '在订单支持税额之前确认：{{documents}}。请重新打开并再确认一次，然后重新开账单。' },
      no_party: { message: '没有填写客户或供应商，视为已结清：{{documents}}。' },
      not_traded: { message: '不是已过账的销售或采购：{{documents}}。' },
      more: MORE,
    },
  },
  NOTHING_TO_CREDIT: {
    message: '本次没有生成贷项单。',
    reasons: {
      nothing_open: { message: '{{documents}} 没有待退账的内容。' },
      no_bill: { message: '只有账单可以退账，{{documents}} 不是账单。' },
      nothing_back: { message: '{{documents}} 上的货物没有退回，或已没有可退账的部分。只退价款时，请勾选“仅退价款”。' },
      nothing_missing: { message: '{{documents}} 上的货物都已收到、仍会到货，或已经退账。如果是价格开高了，或货物是用出库单退回的，请勾选“仅退价款”。' },
      drafts: { message: '已在这些草稿上：{{drafts}}。' },
      not_confirmed: { message: '既未确认也未关闭：{{documents}}。' },
      more: MORE,
    },
  },
  BILL_NOT_POSTED: {
    message: '{{document}} 没有过账。',
    reasons: {
      names_nothing: { message: '第 {{line}} 行：请选择费用类别；货物请在订单上用“开账单”生成。' },
      names_two: { message: '第 {{line}} 行：同时填写了货物和费用类别。请清空费用类别。' },
      of_a_credit: { message: '第 {{line}} 行：这一行是为贷项单填写的。请删除该行。' },
      price_missing: { message: '第 {{line}} 行：请填写价格，价格可以是零。' },
      category_inactive: { message: '第 {{line}} 行：费用类别已停用，请选择其他类别。' },
      other_party: { message: '第 {{line}} 行：{{order}} 是 {{other_party}} 的订单，而 {{document}} 属于 {{party}}。' },
      other_movement: { message: '第 {{line}} 行：{{movement}} 属于 {{other_party}}，而 {{document}} 属于 {{party}}。' },
      other_currency: { message: '第 {{line}} 行：{{order}} 的币种是 {{other_currency}}，而 {{document}} 的币种是 {{currency}}。' },
      order_reopened: { message: '第 {{line}} 行：{{order}} 正在修改，请先确认。' },
      order_draft: { message: '第 {{line}} 行：{{order}} 还没有确认，请先确认。' },
      order_cancelled: { message: '第 {{line}} 行：{{order}} 已取消，请删除这一行。' },
      before_tax: { message: '第 {{line}} 行：{{order}} 是在订单支持税额之前确认的。请重新打开并再确认一次。' },
      not_traded: { message: '第 {{line}} 行：{{movement}} 不是已过账的销售或采购，请删除这一行。' },
      goods_gone: { message: '第 {{line}} 行：它对应的货物行已删除，请删除这一行。' },
      not_delivered: { message: '第 {{line}} 行：{{goods}} 的数量 {{quantity}} 过多：已发 {{delivered}}，其中已开账单 {{billed}}。' },
      not_delivered_then: { message: '第 {{line}} 行：在 {{date}}，{{goods}} 已开账单的数量会超过已发数量。请使用更晚的账单日期。' },
      order_changed: { message: '第 {{line}} 行：{{goods}} 在 {{order}} 上的价格、折扣或税率已改变。请删除这一行，再在订单上重新开账单。' },
      total_below_zero: { message: '合计为 {{total}}，而账单和贷项单的合计不能小于零。' },
      line_is_nothing: { message: '第 {{line}} 行：金额为零。请填写金额，或删除这一行。' },
      credited_below_zero: { message: '第 {{line}} 行：{{amount}} 小于零。请填写供应商退还的金额，不要带负号。' },
      credits_no_line: { message: '第 {{line}} 行：贷项单上的货物必须对应账单上的明细行。请删除这一行，再在那张账单上点“退账”。' },
      credit_too_early: { message: '第 {{line}} 行：{{bill}} 的日期是 {{bill_date}}，贷项单的日期不能更早。' },
      bill_not_in_force: { message: '第 {{line}} 行：{{bill}} 未过账或已冲销，请删除这一行。' },
      bill_of_another: { message: '第 {{line}} 行：{{bill}} 是 {{other_party}} 的账单，而 {{document}} 属于 {{party}}。' },
      credit_amount: { message: '第 {{line}} 行：{{amount}} 过多。{{bill}} 第 {{bill_line}} 行还剩 {{left}}。' },
      credit_quantity: { message: '第 {{line}} 行：{{goods}} 的数量 {{quantity}} 过多。{{bill}} 第 {{bill_line}} 行仍开账单的数量为 {{left}}。' },
      credit_then: { message: '第 {{line}} 行：在 {{date}}，退账会超过 {{bill}} 第 {{bill_line}} 行当时剩余的部分。请使用更晚的账单日期。' },
      cost_entry: { message: '第 {{line}} 行：{{entries}} 已把 {{bill}} 第 {{bill_line}} 行计入货物成本，请先冲销它。' },
      cost_entry_then: { message: '第 {{line}} 行：把 {{bill}} 第 {{bill_line}} 行计入货物成本的 {{entries}} 在 {{date}} 冲销。请使用这一天或之后的日期。' },
      not_to_credit: { message: '第 {{line}} 行：{{goods}} 的数量 {{quantity}} 过多，最多可以退账 {{rest}}：其余的在客户处，或将会补货。' },
      still_here: { message: '第 {{line}} 行：{{goods}} 的数量 {{quantity}} 过多，最多可以退账 {{rest}}：其余的已收到。请先用“退货”把货物退回。' },
      bought_and_here: { message: '第 {{line}} 行：{{goods}} 的数量 {{quantity}} 过多，最多可以退账 {{rest}}：其余的是没有订单的采购，已收到。请先用出库单退回，再用“仅退价款”退账，并勾选“对应退回的货物”。' },
      not_back_then: { message: '第 {{line}} 行：在 {{date}}，{{goods}} 已开账单的数量会少于已发数量。请使用货物退回当天或更晚的日期。' },
      price_only: { message: '第 {{line}} 行：{{goods}} 是服务，或没有订单而直接销售，只能勾选“仅退价款”来退账。' },
      received: { message: '第 {{line}} 行：{{goods}} 的数量 {{quantity}} 过多。已开账单而未收到的最多为 {{rest}}。' },
      opening_amount: { message: '请填写期初金额，不能为零。' },
      opening_lines: { message: '“期初”单据没有明细行，请删除明细行。' },
      settled_goods: { message: '第 {{line}} 行：“外部已结”只能包含货物，请删除这一行。' },
      settled_note: { message: '请在备注中写明在哪里开过账单，或为什么赠送。' },
      reference_missing: { message: '请在参考号中填写它原来的单号。如果是全部欠款的一个总数，请写一个词，例如 BALANCE。' },
      number_missing: { message: '请填写供应商单据上的号码。' },
      number_taken: { message: '{{party}} 的 {{number}} 已经录入在 {{other}} 上。' },
      number_alike: { message: '{{party}} 已有 {{number}}（日期 {{date}}，合计 {{total}} {{currency}}），录入在 {{other}} 上，号码只差空格、连字符或其他符号。如果是同一张单据，请删除草稿；如果不是，请勾选“另一张单据”后过账。' },
      paper_missing: { message: '请填写纸质单据上的合计。' },
      paper_differs: { message: '纸质单据上的合计是 {{on_paper}}，而这里的合计是 {{total}}。' },
      more: MORE,
    },
  },
  DIFFERENCE_NOT_ACCEPTED: {
    message: '{{document}} 没有过账。“采购”或“财务主管”可以在该单据上点击“接受差异”。',
    reasons: {
      more_than_comes: { message: '第 {{line}} 行：{{goods}} 将开账单 {{quantity}}，而已收下的和还会到的最多 {{rest}}。' },
      higher_price: { message: '第 {{line}} 行：{{goods}} 的价格 {{price}} 高于订购时的 {{order_price}}。' },
      no_price: { message: '第 {{line}} 行：{{goods}} 订购时没有价格。' },
      amount_typed: { message: '第 {{line}} 行：金额 {{amount}} 与按数量和价格算出的 {{expected}} 相差过大。' },
      tax_typed: { message: '税额 {{amount}} 与按明细行算出的 {{expected}} 相差过大。' },
      more: MORE,
    },
  },
  NO_DIFFERENCE: {
    message: '{{document}} 没有需要接受的差异，可以直接过账。',
  },
  DUE_BEFORE_BILL: {
    message: '到期日 {{due_date}} 早于账单日期 {{bill_date}}。',
  },
  NO_DUE_DATE: {
    message: '{{document}} 没有到期日。只有账单和对方所欠的期初款项才有到期日。',
  },
  EXCHANGE_RATE_MISSING: {
    message: '{{currency}} 在 {{date}} 没有汇率，请找财务主管录入。',
  },
  PERIOD_BACKWARDS: { message: '这段时间从 {{from}} 开始，到 {{to}} 结束。请录入不晚于最后一天的第一天。' },
  STATEMENT_TOO_LONG: { message: '对账单上的单据超过 {{lines}} 张，请选择更短的时间。' },
  COMPANY_CURRENCY_MISSING: {
    message: '还没有选定公司的币种。请管理员在“系统设置”的“公司设置 › 语言与区域”中选定，选定后不能再修改。',
  },
  OPENING_DATE_MISSING: {
    message: '这一行没有账单日期。请填写开始使用 HotERP 的那一天。',
  },
  NOT_THE_OPENING_BILL: {
    message: '这一行匹配到了 {{document}}，但它不是同一客户或供应商、单号为 {{number}} 的期初账单。导入时请不要自行指定匹配字段。',
  },
  OPENING_NUMBER_ON_DRAFT: {
    message: '{{party}} 的一张非期初草稿上已有 {{number}}。请删除那张草稿，或去掉这一行。',
  },
  CURRENCY_STAYS: {
    message: '这张账单已有 {{currency}} 的明细行，币种不能再改。需要其他币种时，请新建一张账单。',
  },
  AMOUNT_DECIMALS: {
    message: '{{amount}} 的小数位太多，{{currency}} 最多 {{decimals}} 位小数。',
    reasons: { none: { message: '{{amount}} 带有小数，而 {{currency}} 没有小数。' } },
  },
  BILL_NOT_REVERSED: {
    message: '{{document}} 没有冲销。',
    reasons: {
      has_credit: { message: '{{credits}} 对 {{document}} 退过账，请先冲销它。' },
      too_early: { message: '{{document}} 的贷项单在 {{date}} 冲销，账单的冲销日期不能更早。' },
      cost_entry: { message: '第 {{line}} 行：{{entries}} 已把 {{bill}} 第 {{bill_line}} 行计入货物成本，请先冲销它。' },
      cost_entry_then: { message: '第 {{line}} 行：把 {{bill}} 第 {{bill_line}} 行计入货物成本的 {{entries}} 在 {{date}} 冲销。请使用这一天或之后的日期。' },
      billed_again: { message: '第 {{line}} 行：{{goods}} 后来又开了账单 {{bills}}，请先冲销它。' },
      billed_then: { message: '第 {{line}} 行：在 {{date}}，{{goods}} 已开账单的数量会超过已发数量。请使用更晚的日期。' },
      order_reopened: { message: '第 {{line}} 行：{{order}} 正在修改，请先确认。' },
      order_cancelled: { message: '第 {{line}} 行：{{order}} 已取消，其内容不能冲销。' },
      rate_gone: { message: '过账时使用的是 {{currency}} 在 {{date}} 的汇率 {{rate}}，该汇率后来已改变。财务主管可以先把当天的汇率改回，冲销之后再更正汇率。' },
      more: MORE,
    },
  },
  GOODS_ARE_BILLED: {
    message: '{{document}} 没有冲销。',
    reasons: {
      billed: { message: '第 {{line}} 行：{{goods}} 已由 {{bills}} 开账单，请先冲销该账单。' },
      billed_then: { message: '第 {{line}} 行：在 {{date}}，{{goods}} 已开账单的数量会超过已发数量。请使用更晚的日期。' },
      more: MORE,
    },
  },
  PAYMENT_NOT_POSTED: {
    message: '{{document}} 没有过账。',
    reasons: {
      amount: { message: '金额必须大于零。' },
      account_amount: { message: '请按银行显示的金额，填写 {{currency}} 的金额。' },
      names_nothing: { message: '第 {{line}} 行：请选择付款对象：未结项或订单。' },
      names_two: { message: '第 {{line}} 行：同时填写了未结项和订单，请清空其中一个。' },
      item_twice: { message: '第 {{line}} 行：{{item}} 已经在另一行上。' },
      order_twice: { message: '第 {{line}} 行：{{order}} 已经在另一行上。' },
      other_party: { message: '第 {{line}} 行：{{item}} 属于 {{other_party}}，而 {{document}} 属于 {{party}}。' },
      other_currency: { message: '第 {{line}} 行：{{item}} 的币种是 {{other_currency}}，而 {{document}} 的币种是 {{currency}}。' },
      order_state: { message: '第 {{line}} 行：{{order}} 未确认或已取消，不能为它收付款。' },
      order_paid_back: { message: '第 {{line}} 行：{{order}}：订单只能预收或预付，不能退款。请改为选择对应的定金。' },
      line_amount: { message: '第 {{line}} 行：金额必须大于零。' },
      more_than_open: { message: '第 {{line}} 行：{{amount}} 超过了 {{item}} 的未结金额 {{open}}。' },
      with_written_off: { message: '第 {{line}} 行：{{amount}} 加上冲减的 {{written_off}} 超过了 {{item}} 的未结金额 {{open}}。' },
      written_off_order: { message: '第 {{line}} 行：{{order}} 不是账单，不能冲减。' },
      why: { message: '第 {{line}} 行：请选择冲减 {{written_off}} 的原因。' },
      reversed: { message: '第 {{line}} 行：{{item}} 已冲销，或本身是冲销单据，请删除这一行。' },
      used_too_much: { message: '所用的贷项和以往付款共 {{used}}，而它们结清的只有 {{paying}}。请调低。' },
      lines_too_much: { message: '明细行合计 {{lines}}，而付款金额只有 {{amount}}。请调低明细行，或更正付款金额。' },
      more: MORE,
    },
  },
  NO_PAYMENT_MADE: {
    message: '本次没有生成付款单。',
    reasons: {
      nothing_open: { message: '{{documents}} 没有未结金额。' },
      drafts: { message: '已在这些草稿上：{{drafts}}。' },
      covered: { message: '{{documents}} 合起来没有要付的金额。请按“核销”，用贷项单抵销账单。' },
      more: MORE,
    },
  },
  NOTHING_TO_PAY: {
    message: '{{party}} 在 {{currency}} 没有未结项。',
    reasons: {
      nothing_open: { message: '{{documents}} 没有待付的金额。' },
      drafts: { message: '已在这些草稿上：{{drafts}}。' },
      more: MORE,
    },
  },
  NOT_MATCHED: {
    message: '本次没有核销。',
    reasons: {
      two_parties: { message: '请只勾选同一个客户或同一个供应商的未结项。' },
      two_currencies: { message: '请只勾选同一币种的未结项。' },
      one_side: { message: '没有可以相互抵销的内容。请同时勾选账单，以及用来结清的付款或贷项。' },
      nothing_open: { message: '{{item}} 已没有未结金额。' },
      reversed: { message: '{{item}} 已冲销，或本身是冲销单据，不能再与其他单据核销。' },
      more: MORE,
    },
  },
  NOT_WRITTEN_OFF: {
    message: '本次没有冲减。',
    reasons: {
      nothing_open: { message: '{{item}} 已没有未结金额。' },
      reversed: { message: '{{item}} 已冲销，或本身是冲销单据，不能冲减。' },
      one_amount: { message: '勾选了多项时，金额必须留空，每一项的未结金额会全部冲减。只冲减一部分时，请只勾选一项。' },
      amount: { message: '金额必须大于零。' },
      more_than_open: { message: '{{item}} 的未结金额是 {{open}}，不能冲减 {{amount}}。' },
      more: MORE,
    },
  },
  NOT_UNDONE: {
    message: '这条记录既不是核销也不是冲减，没有可以撤销的内容。请改为冲销 {{document}}。',
    reasons: {
      already: { message: '这条记录已经撤销过。' },
      is_undo: { message: '这条记录本身就是撤销。请重新核销或冲减。' },
      reversal: { message: '{{document}} 与它的冲销单据必须保持核销。' },
    },
  },
  TAX_RATE_IN_USE: {
    message: '{{tax_rate}} 已用在过账的账单或确认的订单上，税率百分比和“计入成本”不能再修改。请新建一个税率。',
  },
  TAX_RATE_NAMED: {
    message: '{{tax_rate}} 还在基础资料中使用（包括已停用的记录），不能停用。使用它的客户：{{customers}} 个，供应商：{{suppliers}} 个，物料：{{items}} 个。请先为它们更换税率。',
  },
  TAX_RATE_INACTIVE: {
    message: '{{tax_rate}} 已停用，请选择其他税率。',
  },
  ONLY_ON_A_CREDIT: {
    message: '“退账的明细行”和“仅退价款”只用于贷项单的明细行，在这里请留空。',
  },
  CREDITED_BELOW_ZERO: {
    message: '第 {{line}} 行：{{amount}} 小于零。请填写供应商退还的金额，不要带负号。',
  },
  LINE_KEEPS_TAX_RATE: {
    message: '{{document}} 第 {{line}} 行已在过账的账单上，不能修改税率。请先退账。',
    reasons: {
      confirm: { message: '{{document}} 没有确认。第 {{line}} 行已按税率 {{tax_rate}} 开票过账：请改回该税率，或先退账。' },
      confirm_without: { message: '{{document}} 没有确认。第 {{line}} 行已按无税率开票过账：请清空税率，或先退账。' },
    },
  },
  APPROVAL_NEEDED: {
    message: '{{document}} 没有过账。财务主管可以在该单据上点击“批准”。',
    reasons: {
      payment_above: { message: '金额为 {{amount}} {{currency}}。超过 {{limit}} {{currency}} 的付款需要批准。' },
      every_payment: { message: '所有付出去的款项都需要批准，不论金额大小。' },
      bill_above: { message: '不含货物的部分含税共 {{amount}} {{currency}}，超过 {{limit}} {{currency}} 时需要批准。' },
      no_rate: { message: '{{currency}} 在 {{date}} 没有汇率，无法判断这笔付款的大小。' },
      in_advance: { message: '第 {{line}} 行：{{amount}} {{currency}} 超过了 {{order}} 还可以预付的 {{left}}。' },
      left_over: { message: '明细之外还剩 {{left_over}} {{currency}}，没有对应的账单或订单。' },
      approved_for_less: { message: '现在金额为 {{amount}} {{currency}}，而批准的是 {{approved}}。' },
      more_left_over: { message: '明细之外现在还剩 {{left_over}} {{currency}}，而批准时剩余 {{approved}}。' },
      more_in_advance: { message: '第 {{line}} 行：{{order}} 现在还可以预付 {{left}} {{currency}}，该行超出 {{above}}；批准时超出 {{approved}}。' },
      more: MORE,
    },
  },
  NO_APPROVAL_NEEDED: { message: '{{document}} 不需要批准。' },
  NOT_APPROVED: { message: '{{document}} 没有被批准过，没有可以撤回的批准。' },
  DRAFT_JUST_CHANGED: { message: '刚刚有人修改了 {{document}}。请重新查看，然后再点击一次。' },
  CREDIT_NOT_ENOUGH: {
    message: '{{document}} 没有确认。财务主管可以在该订单上点击“批准信用”。',
    reasons: {
      on_hold: { message: '{{customer}} 已被冻结，需要财务主管解除冻结。' },
      over_limit: { message: '加上这张订单，{{customer}} 将欠 {{owed}} {{currency}}，而信用额度是 {{limit}}。' },
      more: MORE,
    },
  },
  CREDIT_NOT_APPROVED: { message: '{{document}} 的信用没有被批准过，没有可以撤回的批准。' },
  CUSTOMER_ON_HOLD: {
    message: '{{document}} 没有过账，因为 {{customer}} 已被冻结。财务主管可以解除冻结，或在 {{orders}} 上点击“批准信用”。',
    reasons: {
      no_order: { message: '{{document}} 没有过账，因为 {{customer}} 已被冻结。财务主管可以解除冻结。' },
    },
  },
  ACCOUNTS_CLOSED: {
    message: '财务已关账至 {{closed_through}}，日期为 {{date}} 的单据不能过账。请使用更晚的日期，或请财务主管重新打开该期间。',
  },
  ACCOUNTS_NOT_CLOSED: {
    message: '财务没有关账至 {{closed_through}}。',
    reasons: {
      today: { message: '财务最多只能关账至昨天。' },
      stock: { message: '库存只关账至 {{stock_through}}。请先由库存主管关账至 {{closed_through}}。' },
      stock_open: { message: '库存还没有关账。请先由库存主管关账至 {{closed_through}}。' },
      waiting: { message: '这些物料的成本仍在计算：{{items}}。请在 {{minutes}} 分钟后重试。' },
      job_off: { message: '计划任务已关闭，这些物料的成本没有计算：{{items}}。请找管理员开启计划任务。' },
      more: MORE,
    },
  },
  STOCK_STAYS_CLOSED: {
    message: '财务已关账至 {{closed_through}}，库存不能重新打开到更早的日期。请先由财务主管重新打开财务期间。',
  },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: Record<string, { message: string }> }>;
