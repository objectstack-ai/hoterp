import type { QUALITY_REFUSALS as ENGLISH } from '../../posting/quality-refusals.js';
import { MORE } from './order-refusals.js';

const INSTEAD = '如果当时退的是别的货物，请冲销那张退货单，再按实际录入。否则请选择“让步接收”并写明原因，或“报废”。';

/** The refusals of `src/posting/quality-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with those of the other stages. */
export const QUALITY_REFUSALS = {
  INSPECTION_PLAN_FULL: {
    message: '{{plan}} 已有 50 个检验项目，一个方案最多 50 个。',
    reasons: { rows: { message: '加上“{{what}}”后，按 {{plan}} 检验需要填写 {{rows}} 行。最多 200 行：每个是非项目一行，测量项目每件一行。' } },
  },
  INSPECTION_PLAN_IN_USE: {
    message: '{{plan}} 不能停用，因为以下物料按它检验：{{items}}。请先在这些物料上取消。',
    reasons: { delete: { message: '{{plan}} 不能删除，因为以下物料按它检验：{{items}}。请先在这些物料上取消。' } },
  },
  INSPECTION_PLAN_KEPT: { message: '{{plan}} 已有检验单，不能删除。请停用它。' },
  INSPECTION_PLAN_INACTIVE: { message: '检验方案 {{plan}} 已停用。请选择其他方案，或先启用它。' },

  QUANTITY_NOT_POSSIBLE: {
    message: '请填写大于零的数量。',
    reasons: {
      below_zero: { message: '不合格数量不能小于零。' },
      decimals: { message: '{{item}} 最多保留 {{decimals}} 位小数，不能填写 {{quantity}}。' },
      whole: { message: '{{item}} 只能按整数计数，不能填写 {{quantity}}。' },
      rejected: { message: '{{document}} 的数量是 {{most}}，不能判定 {{quantity}} {{item}} 不合格。' },
      split: { message: '请填写小于 {{most}} 的数量：{{document}} 一共只有 {{most}} {{item}}，需要留下一部分。' },
    },
  },

  INSPECTION_STARTED: {
    message: '{{inspection}} 已经由 {{inspector}} 开始检验。',
    reasons: {
      split: { message: '{{inspection}} 已经开始检验，不能再拆分。' },
      nobody: { message: '{{inspection}} 已经开始检验。' },
    },
  },
  INSPECTION_CLOSED: {
    message: '{{inspection}} 已经完成。',
    reasons: { cancelled: { message: '{{inspection}} 已取消，因为货物的来源单据已冲销。' } },
  },

  CHECK_NOT_OPEN: {
    message: '请先开始检验 {{inspection}}，然后填写检验项目。',
    reasons: { closed: { message: '{{inspection}} 刚刚被完成或取消，你的修改没有保存。' } },
  },
  RESULT_NOT_POSSIBLE: {
    message: '“{{what}}”是否合格由测量值决定。请填写测量值。',
    reasons: { value: { message: '“{{what}}”不是测量项目，没有测量值。请填写结果。' } },
  },
  DEVICE_NOT_USABLE: {
    message: '“{{what}}”需要使用已校准的量具。请选择你使用的量具。',
    reasons: {
      inactive: { message: '{{device}} 已停用，不能用于测量。' },
      no_certificate: { message: '{{device}} 没有启用中的、要求证书的维护计划，无法证明它已校准。' },
      overdue: { message: '{{device}} 需要先校准：{{plan}} 的到期日是 {{due_on}}。' },
      overdue_run: { message: '{{device}} 需要先校准：{{plan}} 的到期运行量是 {{due_run}}。' },
    },
  },

  INSPECTION_INCOMPLETE: {
    message: '{{inspection}} 还没有完成。',
    reasons: {
      result: { message: '请填写以下项目的结果：{{checks}}。' },
      note: { message: '请为以下项目填写备注，说明哪里不合格：{{checks}}。' },
      reason: { message: '请选择不合格的原因。' },
      nothing_rejected: { message: '{{checks}} 不合格，请填写不合格数量。如果仍要使用这些货物，也请先判定不合格，再由质量主管决定让步接收。' },
      quantity: { message: '请填写不合格数量；如果没有不合格品，请不要填写原因、问题说明和照片。' },
    },
  },
  HOLD_REASON_NOT_POSSIBLE: { message: '请选择列表中的原因。' },
  NOTHING_ACCEPTED: {
    message: '没有验收任何检验单。',
    reasons: {
      has_checks: { message: '以下检验单有检验项目要填写，需要逐张完成：{{inspections}}。' },
      started: { message: '以下检验单已经开始检验，需要逐张完成：{{inspections}}。' },
      closed: { message: '以下检验单已经完成或取消：{{inspections}}。' },
      more: MORE,
    },
  },

  HOLD_CLOSED: {
    message: '{{hold}} 已没有剩余货物，全部都已处理。',
    reasons: { cancelled: { message: '{{hold}} 已取消，因为货物的来源单据已冲销。' } },
  },
  HOLD_HAS_LESS: {
    message: '{{hold}} 只剩 {{left}} {{item}}。',
    reasons: { drafts: { message: '{{hold}} 还剩 {{left}} {{item}}，这些草稿上已有 {{drafted}}：{{drafts}}。' } },
  },
  RECEIPT_LINE_HAS_LESS: {
    message: `{{hold}} 的货物不能退回：{{original}} 第 {{receipt_line}} 行已没有剩余，因为其中 {{returned}} {{item}} 已经用 {{returns}} 退回。${INSTEAD}`,
    reasons: {
      less: { message: `{{hold}} 只能退回 {{left}} {{item}}：{{original}} 第 {{receipt_line}} 行只剩这么多，因为其中 {{returned}} 已经用 {{returns}} 退回。${INSTEAD}` },
      drafts: { message: `{{hold}} 只能退回 {{left}} {{item}}，这些草稿上已有 {{drafted}}：{{drafts}}。{{original}} 第 {{receipt_line}} 行只剩这么多，因为其中 {{returned}} 已经用 {{returns}} 退回。${INSTEAD}` },
      post: { message: `第 {{line}} 行：{{original}} 第 {{receipt_line}} 行已没有剩余可退，因为其中 {{returned}} {{item}} 已经用 {{returns}} 退回。${INSTEAD}` },
      post_less: { message: `第 {{line}} 行：{{original}} 第 {{receipt_line}} 行只能再退 {{left}} {{item}}，因为其中 {{returned}} 已经用 {{returns}} 退回。${INSTEAD}` },
    },
  },
  GOES_BACK_FROM_HOLD: {
    message: '本次没有过账。',
    reasons: {
      waiting: { message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 太多。{{original}} 还有 {{left}} 没有退回，但其中 {{waiting}} 待检（{{inspections}}，请联系 {{ask}}）。不合格的货物从扣留单退回。' },
      held: { message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 太多。{{original}} 还有 {{left}} 没有退回，但其中 {{held}} 已扣留（{{holds}}，请联系 {{ask}}），只能在扣留单上点“退回供应商”退回。' },
      waiting_and_held: {
        message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 太多。{{original}} 还有 {{left}} 没有退回，但其中 {{waiting}} 待检（{{inspections}}），{{held}} 已扣留（{{holds}}）。请联系 {{ask}}。不合格的货物只能从扣留单退回。',
      },
    },
  },
  INSPECTION_PLAN_MISSING: { message: '{{hold}} 是手工扣留的。请选择重新检验使用的方案。' },
  SUPPLIER_MISSING: { message: '{{hold}} 没有供应商，请选择货物退回给哪个供应商。' },
  REPLACEMENT_NOT_POSSIBLE: { message: '{{hold}} 的货物不是由采购订单的收货单带来的，不能要求补货。' },

  HELD_LINE_STAYS: {
    message: '第 {{line}} 行的货物来自 {{hold}}，物料、批次和单据不能修改。如果有误，请删除这一行。',
    reasons: {
      issue: { message: '第 {{line}} 行的货物来自 {{hold}}，单据的工单和仓库不能修改。' },
      raised_rework: { message: '第 {{line}} 行从 {{hold}} 取 {{quantity}} {{item}}，数量只能减少。如需更多，请删除这一行，再到 {{hold}} 上点“返工”。' },
      raised: { message: '第 {{line}} 行从 {{hold}} 取 {{quantity}} {{item}}，数量只能减少。如需退回更多，请删除这一行，再到 {{hold}} 上点“退回供应商”。' },
      document: { message: '第 {{line}} 行的货物来自 {{hold}}，单据的类型、原因和仓库不能修改。' },
      supplier: { message: '第 {{line}} 行把 {{hold}} 的货物退给供应商，可以换成另一个供应商，但不能留空。' },
      back: { message: '第 {{line}} 行把货物退回 {{hold}}，物料、批次和单据不能修改。如果有误，请删除这一行。' },
      back_document: { message: '第 {{line}} 行把货物退回 {{hold}}，单据的类型、工单和仓库不能修改。' },
      raised_return: { message: '第 {{line}} 行把 {{quantity}} {{item}} 退回 {{hold}}，数量只能减少。如需更多，请删除这一行，再到工单上点“退料”。' },
    },
  },
  HELD_GOODS_GONE: {
    message: '本次没有过账。',
    reasons: {
      less: { message: '第 {{line}} 行：{{hold}} 只剩 {{left}} {{item}}。' },
      decided: { message: '第 {{line}} 行：{{hold}} 已没有剩余货物，全部都已处理。' },
      cancelled: { message: '第 {{line}} 行：{{hold}} 已取消，因为货物的来源单据已冲销。请删除这一行。' },
      reversing: { message: '{{document}} 把 {{quantity}} {{item}} 退回了 {{hold}}，现在扣留单上已没有剩余，所以不能冲销。' },
      reversing_less: { message: '{{document}} 把 {{quantity}} {{item}} 退回了 {{hold}}，现在扣留单上只剩 {{left}}，所以不能冲销。' },
      more: MORE,
    },
  },
  OUT_FROM_HOLD: {
    message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 太多。{{order}} 用了 {{used}}，其中 {{out}} 来自 {{holds}}，退回后要重新扣留。请把这一行改为 {{most}}，再到 {{order}} 上点“退料”，系统会为扣留的货物生成明细行。',
    reasons: {
      none: { message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 太多。{{order}} 用了 {{used}}，来自 {{holds}} 的有 {{out}}，退回后要重新扣留。请删除这一行，再到 {{order}} 上点“退料”，系统会为扣留的货物生成明细行。' },
      back: { message: '第 {{line}} 行：不能把 {{quantity}} {{item}} 退回 {{holds}}，因为 {{order}} 只从那里领了 {{out}} 还没有退回。请减少数量，或删除这一行。' },
      reversing: { message: '{{document}} 不能冲销：冲销后 {{order}} 只用了 {{used}} {{item}}，但来自 {{holds}} 的 {{out}} 还没有退回。请先在 {{order}} 上点“退料”把它们退回。' },
      returned: { message: '{{document}} 不能冲销，因为 {{returns}} 已退回其中一部分货物。请先冲销 {{returns}}。' },
    },
  },

  BATCH_BLOCKED: {
    message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 已冻结：{{why}}。在 {{ask}} 解冻之前，只能报废或退回供应商。',
    reasons: { nobody: { message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 已冻结：{{why}}。在质量主管解冻之前，只能报废或退回供应商。' } },
  },
  BLOCKING_NEEDS_REASON: {
    message: '请写明冻结这个批次的原因。不能取用它的人会看到这个原因。',
    reasons: { too_long: { message: '冻结原因最多 1000 个字。' } },
  },
  BATCH_ALREADY_BLOCKED: { message: '{{item}} 的批次 {{batch}} 已经冻结：{{why}}。' },
  BATCH_NOT_BLOCKED: { message: '{{item}} 的批次 {{batch}} 没有冻结。' },

  HELD_GOODS_TAKEN: {
    message: '{{document}} 现在还不能冲销。',
    reasons: {
      taken: { message: '{{other}} 已从 {{hold}} 取走货物。请先冲销它。' },
      decided_receipt: { message: '{{document}} 不能再冲销：{{other}} 从 {{hold}} 取走的货物已经退回，之后又有人作出了处理决定。要把货物退给供应商，请在 {{document}} 上点“退货”。' },
      decided_movement: { message: '{{document}} 不能再冲销：{{other}} 从 {{hold}} 取走的货物已经退回，之后又有人作出了处理决定。要把货物退给供应商，请用原因“退回供应商”出库。' },
      decided_customer: { message: '{{document}} 不能再冲销：{{other}} 从 {{hold}} 取走的货物已经退回，之后又有人作出了处理决定。它保持不变。要把货物再发给客户，请为该订单发货；如果当时不需要补货，请先由销售把订单行的数量加上这么多。' },
      decided_customer_movement: { message: '{{document}} 不能再冲销：{{other}} 从 {{hold}} 取走的货物已经退回，之后又有人作出了处理决定。它保持不变。要把货物再发给客户，请用原因“销售”出库。' },
      more: MORE,
    },
  },

  COUNT_BELOW_HELD: {
    message: '请先完成这些检验，把缺少的货物判定为不合格，并在扣留单上报废，然后重新盘点。',
    reasons: {
      waiting: { message: '{{item}} 盘点后只剩 {{left}}，但有 {{waiting}} 待检（{{inspections}}）。' },
      waiting_batch: { message: '{{item}} 批次 {{batch}} 盘点后只剩 {{left}}，但有 {{waiting}} 待检（{{inspections}}）。' },
      held: { message: '{{item}} 盘点后只剩 {{left}}，但有 {{held}} 已扣留（{{holds}}）。' },
      held_batch: { message: '{{item}} 批次 {{batch}} 盘点后只剩 {{left}}，但有 {{held}} 已扣留（{{holds}}）。' },
      waiting_and_held: { message: '{{item}} 盘点后只剩 {{left}}，但有 {{waiting}} 待检（{{inspections}}），{{held}} 已扣留（{{holds}}）。' },
      waiting_and_held_batch: { message: '{{item}} 批次 {{batch}} 盘点后只剩 {{left}}，但有 {{waiting}} 待检（{{inspections}}），{{held}} 已扣留（{{holds}}）。' },
      more: MORE,
    },
  },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: Record<string, { message: string }> }>;
