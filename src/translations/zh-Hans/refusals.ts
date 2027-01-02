import type { refusals, RefusalCode } from '../../posting/refusals.js';
import { APPROVAL_REFUSALS } from './approval-refusals.js';
import { BLANKET_REFUSALS } from './blanket-refusals.js';
import { COST_REFUSALS } from './cost-refusals.js';
import { EXPORT_REFUSALS } from './export-refusals.js';
import { MAINTENANCE_REFUSALS } from './maintenance-refusals.js';
import { MAKING_REFUSALS } from './making-refusals.js';
import { MONEY_REFUSALS } from './money-refusals.js';
import { MORE, ORDER_REFUSALS } from './order-refusals.js';
import { OUTSIDE_REFUSALS } from './outside-refusals.js';
import { PLANNING_REFUSALS } from './planning-refusals.js';
import { CHECK_REFUSALS } from './check-refusals.js';
import { QUALITY_REFUSALS } from './quality-refusals.js';
import { REQUEST_REFUSALS } from './request-refusals.js';
import { WORKSHOP_REFUSALS } from './workshop-refusals.js';

type Declared = ReturnType<typeof refusals<RefusalCode>>;
export type Translated = {
  [C in RefusalCode]: { message: string } & (Declared[C] extends { reasons: infer R } ? { reasons: Record<keyof R, { message: string }> } : unknown);
};

/**
 * The refusals of `src/posting/refusals.ts` in Simplified Chinese, each written once; those of stage 2 are in `order-refusals.ts` and
 * `request-refusals.ts`, those of stage 3 in `money-refusals.ts` and `cost-refusals.ts`, those of stage 4 in `making-refusals.ts`, those of maintenance in `maintenance-refusals.ts`, those of outside work in `outside-refusals.ts` and those of inspections and
 * held goods in `quality-refusals.ts`. `{{reason}}` is left out: a body passes the
 * English label of the reason, so the sentence says which kind of reason it is instead.
 */
const REFUSALS: Translated = {
  DOCUMENT_NOT_FOUND: { message: '这张单据已不存在，或者你无权查看。' },
  NOT_ALLOWED: { message: '你没有这项操作的权限，请找管理员开通。' },
  REASON_NOT_ALLOWED: {
    message: '原因为“期初库存”“账外发现”“报废”或“其他”的单据，只有库存主管可以过账。',
    reasons: { reversing: { message: '原因为“期初库存”“账外发现”“报废”或“其他”的单据，只有库存主管可以冲销。' } },
  },
  REASON_NOT_OF_TYPE: { message: '{{document}} 的原因与类型不符。请重新选择原因，再过账。' },
  NOTE_MISSING: { message: '{{document}} 的原因是“其他”，需要在备注里说明情况。请填写备注，再过账。' },
  WAREHOUSE_MISSING: {
    message: '{{document}} 没有选择仓库。请选择仓库，再过账。',
    reasons: { filling: { message: '{{document}} 没有选择仓库。请选择仓库，再分配批次。' } },
  },

  QUANTITY_NOT_ABOVE_ZERO: { message: '第 {{line}} 行：{{item}} 的数量必须大于零。' },
  UNIT_HOLDS_OTHERWISE: { message: '第 {{line}} 行：原单据过账时，{{item}} 的这个单位等于 {{held}} 个基本单位，现在等于 {{holds}} 个。请核对数量，并重新保存这一行。' },
  UNIT_NOT_OF_ITEM: {
    message: '第 {{line}} 行：{{item}} 不使用这个单位。请改用基本单位，或先给物料添加这个单位。',
    reasons: {
      entered: {
        message:
          '第 {{line}} 行：{{unit | unit}} 不是 {{item}} 的单位。请在“单位”中选择以下单位之一：{{units | unit}}。如果没有需要的单位，请找基础资料管理员添加。',
      },
      no_code: { message: '第 {{line}} 行：{{unit}} 不是单位代码。{{item}} 的单位有：{{units | unit}}。请改用相应的代码：{{codes}}。' },
      price_no_code: { message: '{{unit}} 不是单位代码。{{item}} 的单位有：{{units | unit}}。请改用相应的代码：{{codes}}。' },
      no_item: { message: '第 {{line}} 行：{{unit}} 不是单位代码。请将“单位”留空，在“说明”中写明需要多少。' },
      price: { message: '{{unit | unit}} 不是 {{item}} 的单位。请在“单位”中选择以下单位之一：{{units | unit}}。如果没有需要的单位，请找基础资料管理员添加。' },
    },
  },
  TOO_MANY_DECIMALS: {
    message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 小数位太多，该物料最多保留 {{decimals}} 位小数。',
    reasons: { whole: { message: '第 {{line}} 行：{{item}} 只能按整数记数，不能填写 {{quantity}}。' } },
  },
  NOT_WHOLE: {
    message: '第 {{line}} 行：{{quantity}} 乘以 {{base_units_per_unit}} 等于 {{product}}，而 {{item}} 只能按整数记数。请修改数量或单位。',
  },
  ROUNDS_TO_ZERO: { message: '第 {{line}} 行：{{quantity}} 乘以 {{base_units_per_unit}}，小于 {{item}} 能记录的最小数量。' },

  LINE_WITHOUT_DOCUMENT: {
    message: '这一行没有出入库单。如果是在导入文件，说明这一行的“出入库单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。',
    reasons: {
      deleted: { message: '这一行所属的单据刚刚被删除，不能恢复这一行。请先恢复单据，再恢复这一行。' },
      count: { message: '这一行没有盘点单。如果是在导入文件，说明这一行的“盘点单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      order: { message: '这一行没有订单。如果是在导入文件，说明这一行的“订单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      receipt: { message: '这一行没有收货单。如果是在导入文件，说明这一行的“收货单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      delivery: { message: '这一行没有发货单。如果是在导入文件，说明这一行的“发货单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      request: { message: '这一行没有采购申请。如果是在导入文件，说明这一行的“采购申请”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      bill: { message: '这一行没有物料清单。如果是在导入文件，说明这一行的“物料清单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      work_order: { message: '这一行没有生产工单。如果是在导入文件，说明这一行的“生产工单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      issue: { message: '这一行没有领料单或退料单。如果是在导入文件，说明这一行的“领料单或退料单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      sales_bill: { message: '这一行没有账单。如果是在导入文件，说明这一行的“账单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      payment: { message: '这一行没有收付款单。如果是在导入文件，说明这一行的“收付款单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      blanket_order: { message: '这一行没有框架订单。如果是在导入文件，说明这一行的“框架订单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
      cost_entry: { message: '这一行没有成本单。如果是在导入文件，说明这一行的“成本单”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。' },
    },
  },
  ITEM_MISSING: {
    message: '第 {{line}} 行：请选择物料，或扫描条码。',
    reasons: { deleted: { message: '第 {{line}} 行的物料已删除，因此没有恢复任何内容。请先恢复该物料。' } },
  },
  UNIT_IS_BASE_UNIT: { message: '这已经是 {{item}} 的基本单位，这里只添加它的其他单位。' },
  COST_NOT_ON_RECEIPT: { message: '第 {{line}} 行：只有入库单可以填写单位成本，请清空单位成本。' },

  ITEM_HAS_MOVED: { message: '{{item}} 已有出入库记录，不能再修改基本单位、小数位数和是否按批次管理。' },
  BASE_UNIT_IS_OTHER_UNIT: { message: '这个单位已经是 {{item}} 的其他单位。请先在其他单位中删除它，或选择另一个基本单位。' },

  NOT_ENOUGH_STOCK: {
    message: '本次没有过账。',
    reasons: {
      item: { message: '{{warehouse}} 的 {{item}} 库存不足：需要 {{asked}}，现有 {{on_hand}}。' },
      batch: { message: '{{warehouse}} 的 {{item}} 批次 {{batch}} 库存不足：需要 {{asked}}，现有 {{on_hand}}。' },
      not_on_a_shelf: { message: '{{warehouse}} 未上架的 {{item}} 不足：需要 {{asked}}，现有 {{on_hand}}。' },
      not_on_a_shelf_batch: { message: '{{warehouse}} 未上架的 {{item}} 批次 {{batch}} 不足：需要 {{asked}}，现有 {{on_hand}}。' },
      elsewhere: { message: '{{item}} 在这些货架上：{{shelves}}。' },
      loose: { message: '未上架的 {{item}}：{{loose}}。' },
      elsewhere_and_loose: { message: '{{item}} 在这些货架上：{{shelves}}；未上架：{{loose}}。' },
      waiting: { message: '{{warehouse}} 的 {{item}} 库存不足：需要 {{asked}}，现有 {{on_hand}}，其中 {{waiting}} 待检（{{inspections}}，请联系 {{ask}}）。' },
      waiting_batch: { message: '{{warehouse}} 的 {{item}} 批次 {{batch}} 库存不足：需要 {{asked}}，现有 {{on_hand}}，其中 {{waiting}} 待检（{{inspections}}，请联系 {{ask}}）。' },
      held: { message: '{{warehouse}} 的 {{item}} 库存不足：需要 {{asked}}，现有 {{on_hand}}，其中 {{held}} 已扣留（{{holds}}，请联系 {{ask}}）。' },
      held_batch: { message: '{{warehouse}} 的 {{item}} 批次 {{batch}} 库存不足：需要 {{asked}}，现有 {{on_hand}}，其中 {{held}} 已扣留（{{holds}}，请联系 {{ask}}）。' },
      waiting_and_held: {
        message: '{{warehouse}} 的 {{item}} 库存不足：需要 {{asked}}，现有 {{on_hand}}，其中 {{waiting}} 待检（{{inspections}}），{{held}} 已扣留（{{holds}}）。请联系 {{ask}}。',
      },
      waiting_and_held_batch: {
        message:
          '{{warehouse}} 的 {{item}} 批次 {{batch}} 库存不足：需要 {{asked}}，现有 {{on_hand}}，其中 {{waiting}} 待检（{{inspections}}），{{held}} 已扣留（{{holds}}）。请联系 {{ask}}。',
      },
      correcting: { message: '这些货物已经不在了，所以单据保持不变。请另外录入一张入库单或出库单来补上差额。' },
      more: MORE,
    },
  },

  ALREADY_POSTED: { message: '{{document}} 已经过账。' },
  ALREADY_REVERSED: { message: '{{document}} 已经冲销过。' },
  JUST_POSTED: { message: '{{document}} 刚刚已过账，你的修改没有保存。' },
  STOCK_BUSY: { message: '现在有很多人在操作 {{warehouse}} 的 {{item}}，本次没有过账。请重试。' },

  DOCUMENT_BUSY: { message: '现在有很多人在修改 {{document}}，你的修改没有保存。请重试。' },
  ITEM_CHANGED: { message: '{{item}} 的基本单位、小数位数或批次管理设置刚刚被修改，本次没有过账。请重试。' },

  SAME_WAREHOUSE: { message: '调拨需要两个不同的仓库，现在两边都是 {{warehouse}}。', reasons: { shelf: { message: '在 {{warehouse}} 内部调拨，要从一个货架移到另一个货架。第 {{line}} 行两边相同。' } } },

  NO_LINES: { message: '{{document}} 还没有明细行。请至少添加一行，再过账。' },
  TOO_MANY_LINES: {
    message: '{{document}} 有 {{lines}} 行，一次最多过账 500 行。请拆分成几张单据。',
    reasons: {
      filled: { message: '分配批次后，{{document}} 会有 {{lines}} 行，而一次最多过账 500 行。请先拆分成几张单据。' },
      filled_shelves: { message: '填好批次和货架后，{{document}} 会有 {{lines}} 行，而一次最多过账 500 行。请先拆分成几张单据。' },
    },
  },

  ITEM_INACTIVE: { message: '第 {{line}} 行：{{item}} 已停用，不能入库。' },
  WAREHOUSE_INACTIVE: {
    message: '{{warehouse}} 已停用，请选择其他仓库。',
    reasons: { reversing: { message: '{{warehouse}} 已停用。请先重新启用，再冲销。' } },
  },
  WAREHOUSE_HOLDS_STOCK: { message: '{{warehouse}} 还有库存，不能停用。{{item}} 现有 {{on_hand}}。' },

  DATE_IN_FUTURE: {
    message: '日期 {{date}} 晚于今天（{{today}}）。',
    reasons: { counted_at: { message: '盘点时间晚于现在。' } },
  },

  PERIOD_CLOSED: {
    message: '库存已关账到 {{closed_through}}，日期为 {{date}} 的单据不能过账。请改用更晚的日期，或请库存主管重新开放该期间。',
    reasons: {
      count: {
        message: '库存已关账到 {{closed_through}}，而以下各行是在此之前盘点的，并且有差异：{{items}}。请重新盘点，或请库存主管重新开放该期间。',
      },
    },
  },

  NOT_ENOUGH_STOCK_THEN: {
    message: '本次没有过账。',
    reasons: {
      item: { message: '{{warehouse}} 的 {{item}} 在 {{date}} 库存不足：当天结存会变成 {{ending}}。' },
      batch: { message: '{{warehouse}} 的 {{item}} 批次 {{batch}} 在 {{date}} 库存不足：当天结存会变成 {{ending}}。' },
      correcting: { message: '这些货物已经不在了，所以单据保持不变。请另外录入一张入库单或出库单来补上差额。' },
      more: MORE,
    },
  },

  ITEM_CODE_ON_TOO_MANY_ROWS: {
    message: '{{item}} 的编码不能修改，因为它的现有库存、补货设置、价格、供应商物料和物料清单合计超过 1,000 条，而每一条都保存了编码。',
  },
  ITEM_HAS_BATCHES: { message: '{{item}} 已有批次，必须继续按批次管理。如需更改，请先删除它的批次。' },
  ITEM_WITHOUT_BATCHES: { message: '{{item}} 不按批次管理，不能有批次。请去掉批次，或更正物料。' },

  BATCH_MISSING: { message: '第 {{line}} 行：{{item}} 按批次管理，请选择批次。' },
  BATCH_NOT_USED: { message: '第 {{line}} 行：{{item}} 不按批次管理，请清空批次。' },
  BATCH_OF_ANOTHER_ITEM: { message: '第 {{line}} 行：批次 {{batch}} 不属于 {{item}}。' },
  BATCH_EXPIRED: { message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 已于 {{expires_on}} 到期。到期后只能报废或退回供应商。' },
  BATCH_EXPIRED_SINCE: {
    message: '第 {{line}} 行：{{item}} 的批次 {{batch}} 已于 {{expires_on}} 到期。补录到期前的出库，只有库存主管可以过账。',
  },

  NOTHING_TO_FILL: {
    message: '只有草稿状态的出库单和调拨单可以分配批次。',
    reasons: {
      returned: { message: '退回的货物沿用发出时的批次。只有发货单可以分配批次。' },
      received: { message: '收货单是把货物放上货架。只有退给供应商的单据可以自动填写货架。' },
    },
  },

  NOT_POSTED: { message: '{{document}} 还是草稿，请直接修改或删除。' },
  IS_A_REVERSAL: {
    message: '{{document}} 是冲销单，不能再冲销。请重新录入原来的出入库单。',
    reasons: {
      goods: { message: '{{document}} 是冲销单，不能再冲销。请重新收货或发货。' },
      money: { message: '{{document}} 是冲销单，不能再冲销。请重新录入账单或收付款单。' },
      cost_entry: { message: '{{document}} 是冲销单，不能再冲销。请新建一张成本单。' },
    },
  },
  NOT_CORRECTED: {
    message: '{{document}} 没有更正。',
    reasons: {
      held: { message: '{{document}} 的第 {{line}} 行执行的是 {{hold}} 上的处理决定。请冲销 {{document}}，再到扣留单上重新处理。' },
      order_closed: { message: '以下订单已关闭：{{orders}}。请先重新打开并确认，再更正 {{document}}。' },
      left_since: {
        message:
          '{{goods}} 在 {{day}} 随 {{document}} 入库，当时没有其他同样的货物，之后已有出库。那一天已经关账，所以 {{document}} 没有更正：否则已经出库的货物会失去成本。如果成本有误，请在订单上改正价格并重新确认；没有订单或没有价格时，请用类型为“设定成本”的成本单，或等供应商的账单。如果数量有误，请把差额另外录入一张入库单或出库单。',
      },
      billed: { message: '{{document}} 的货物已经开了账单：{{bills}}。请先冲销那张单据，更正 {{document}}，再为新的单据重新录入账单。' },
    },
  },
  REVERSED_TOO_EARLY: {
    message: '{{document}} 的日期是 {{document_date}}，冲销日期不能更早。',
    reasons: {
      return: { message: '{{document}} 的退货单在 {{first_date}} 冲销，{{document}} 的冲销日期不能更早。' },
      pieces: { message: '{{document}} 的产品在 {{document_date}} 入库，冲销日期不能更早。' },
    },
  },

  NOTHING_TO_LOAD: {
    message: '{{warehouse}} 的现有库存都已在草稿盘点单中。',
    reasons: { nothing_on_hand: { message: '{{warehouse}} 没有库存，或没有该物料组的库存。' } },
  },
  COUNT_IS_FULL: { message: '{{document}} 已有 500 行。请把其余的载入另一张盘点单。' },

  ITEM_ALREADY_COUNTED: {
    message: '{{item}} 已在本盘点单的第 {{line}} 行，请在那一行填写数量。',
    reasons: { batch: { message: '{{item}} 的批次 {{batch}} 已在本盘点单的第 {{line}} 行，请在那一行填写数量。' } },
  },

  LINE_STAYS: {
    message: '明细行不能移到另一张盘点单。请在这里删除，再到那张盘点单添加。',
    reasons: {
      order: { message: '明细行不能移到另一张订单。请在这里删除，再到那张订单添加。' },
      receipt: { message: '明细行不能移到另一张收货单。请在这里删除，再到那张收货单添加。' },
      delivery: { message: '明细行不能移到另一张发货单。请在这里删除，再到那张发货单添加。' },
      request: { message: '明细行不能移到另一张采购申请。请在这里删除，再到那张申请添加。' },
      bill: { message: '这一行不能移到另一张物料清单。请在这里删除，再到那张物料清单添加。' },
      work_order: { message: '这一行不能移到另一张工单。请在这里删除，再到那张工单添加。' },
      issue: { message: '明细行不能移到另一张领料单或退料单。请在这里删除，再到那张单据添加。' },
      sales_bill: { message: '明细行不能移到另一张账单。请在这里删除，再到那张账单添加。' },
      payment: { message: '明细行不能移到另一张收付款单。请在这里删除，再到那张单据添加。' },
      cost_entry: { message: '明细行不能移到另一张成本单。请在这里删除，再到那张成本单添加。' },
      blanket_order: { message: '明细行不能移到另一张框架订单。请在这里删除，再到那张框架订单添加。' },
      job: { message: '明细行不能移到另一张工单。请在这里删除，再到那张工单添加。' },
      plan: { message: '明细行不能移到另一个计划。请在这里删除，再到那个计划添加。' },
      inspection: { message: '检验项目不能移到另一张检验单。' },
    },
  },
  COUNTED_ELSEWHERE: {
    message: '第 {{line}} 行是在 {{counted_in}} 盘点的，而 {{document}} 现在盘点的是 {{warehouse}}。把 {{document}} 的仓库改回 {{counted_in}} 后才能恢复这一行。',
    reasons: {
      deleted: { message: '{{document}} 第 {{line}} 行盘点时的仓库已删除，不能恢复这一行。请重新盘点。' },
      unknown: { message: '没有记录 {{document}} 第 {{line}} 行是在哪个仓库盘点的，不能恢复。请重新盘点。' },
    },
  },
  WAREHOUSE_STAYS: { message: '{{document}} 已填写盘点数量，不能更换仓库。请为另一个仓库新建盘点单。', reasons: { shelf: { message: '{{document}} 已填写盘点数量，不能更换货架。请为另一个货架新建盘点单。' } } },
  NOTHING_COUNTED: { message: '{{document}} 还没有填写任何盘点数量。' },
  COUNT_AGAIN: {
    message: '请在 {{warehouse}} 重新盘点以上物料。',
    reasons: {
      since: { message: '请在 {{warehouse}} 重新盘点以下物料，因为盘点后它们又被盘点或更正过，或补录了更早的出入库：{{items}}。' },
      negative: { message: '请在 {{warehouse}} 重新盘点以下物料，因为盘亏的数量超过了现有库存：{{items}}。' },
      negative_then: { message: '请在 {{warehouse}} 重新盘点 {{item}}，因为盘亏的数量超过了 {{date}} 的结存。' },
      then: { message: '{{item}}：盘亏的数量超过了 {{date}} 的结存。' },
      more: MORE,
    },
  },

  BARCODE_UNKNOWN: { message: '第 {{line}} 行：没有物料或单位使用条码 {{barcode}}。' },
  BARCODE_CONTRADICTS: {
    message:
      '第 {{line}} 行：条码 {{barcode}} 对应 {{item}}，单位 {{unit | unit}}，而这一行写的是 {{named_item}}，单位 {{named_unit | unit}}。请填写物料和单位，或只填写条码。',
    reasons: {
      base_unit: {
        message:
          '第 {{line}} 行：条码 {{barcode}} 对应 {{item}}，单位 {{unit | unit}}，而这一行写的是 {{named_item}}，单位 {{named_unit | unit}}。选择物料时会自动填入它的基本单位。如果应该是 {{unit | unit}}，请在“单位”中填写，或另起一行只扫描条码，不选物料。',
      },
      item: { message: '第 {{line}} 行：条码 {{barcode}} 对应 {{item}}，而这一行写的是 {{named_item}}。请填写物料，或只填写条码。' },
      unit: {
        message:
          '第 {{line}} 行：条码 {{barcode}} 对应 {{item}}，单位 {{unit | unit}}，而这一行写的单位是 {{named_unit | unit}}。请填写物料和单位，或只填写条码。',
      },
    },
  },
  BARCODE_TAKEN: { message: '条码 {{barcode}} 已被 {{item}} 使用。' },

  SHELF_NOT_POSSIBLE: {
    message: '这里不能使用货架 {{shelf}}。',
    reasons: {
      gone: { message: '这个货架刚刚被删除，请另选一个。' },
      elsewhere: { message: '货架 {{shelf}} 在另一个仓库里。' },
      not_lowest: { message: '{{shelf}} 里面还有货架，货物只能放在最里层的货架上。' },
      inactive: { message: '货架 {{shelf}} 已停用，不能再放货。' },
      same: { message: '货物已经在那里了，请另选一个货架。' },
      pieces: { message: '这些工件还在工序上，没有放到任何货架。' },
      space: { message: '编码 {{shelf}} 中间有空格，请去掉，例如 01-02。' },
      warehouse_stays: { message: '{{shelf}} 不能换仓库。请在另一个仓库新建货架。' },
      used: { message: '{{shelf}} 上放过货物，里面不能再设货架。请把新货架建在它旁边。' },
      inside_itself: { message: '{{shelf}} 不能放在自己里面，也不能放在它里面的货架里。' },
      inactive_above: { message: '{{shelf}} 不能启用，因为它所在的 {{other}} 已停用。' },
      has_active: { message: '{{shelf}} 不能停用，因为里面的 {{other}} 还在使用。' },
      holds_stock: { message: '{{shelf}} 上还有库存，不能停用。{{item}} 现有 {{on_hand}}。' },
      deep: { message: '{{shelf}} 会超过五层。货架最多五层。' },
      too_many: { message: '{{shelf}} 里面的货架超过 1,000 个，不能一次修改。' },
      was_used: { message: '{{shelf}} 上放过货物，不能删除。请改为停用。' },
      has_shelves: { message: '{{shelf}} 里面还有货架，请先删除它们。' },
    },
  },
  SHELF_ON_LINE: {
    message: '第 {{line}} 行：这里不能使用货架 {{shelf}}。',
    reasons: {
      gone: { message: '第 {{line}} 行：这个货架刚刚被删除，请另选一个。' },
      elsewhere: { message: '第 {{line}} 行：货架 {{shelf}} 不在这张单据的仓库里。' },
      not_lowest: { message: '第 {{line}} 行：{{shelf}} 里面还有货架，请选其中一个。' },
      inactive: { message: '第 {{line}} 行：货架 {{shelf}} 已停用，不能再放货。' },
      hold: { message: '第 {{line}} 行取用扣留的货物，货架以扣留单为准。请把货架留空。' },
      no_goods: { message: '第 {{line}} 行是服务或外协加工，不填货架。请把货架留空。' },
      no_transfer: { message: '第 {{line}} 行：只有调拨才有目标货架。请把货架填在“货架”里。' },
      not_counted: { message: '第 {{line}} 行：{{shelf}} 不在本次盘点的 {{other}} 里。' },
      which_counted: { message: '第 {{line}} 行：请填写是在 {{other}} 里的哪个货架上盘到的。这张盘点单只盘 {{other}}。' },
      counted: { message: '第 {{line}} 行已填写盘点数量，不能更换货架。请删除这一行，或为另一个货架新增一行。' },
    },
  },
  GOODS_WERE_MOVED: {
    message: '请先移回原处，再冲销。',
    reasons: {
      moved: { message: '{{document}} 的货物已从 {{was}} 移到 {{shelf}}。' },
      put_on: { message: '{{document}} 的货物收到时没有上架，现在已放到 {{shelf}}。' },
      taken_off: { message: '{{document}} 的货物已从 {{was}} 取下。' },
      more: MORE,
    },
  },
  WAREHOUSE_CODE_ON_SHELVES: { message: '{{warehouse}} 的货架超过 1,000 个，不能更改编码。' },
  NOTHING_TO_PUT_AWAY: { message: '所选的行没有可以上架的货物：已经在货架上，或全部待检或已扣留。' },
  GROUP_INSIDE_ITSELF: {
    message: '{{group}} 不能属于自己。',
    reasons: { through: { message: '{{group}} 不能属于 {{parent}}，因为 {{parent}} 已经直接或间接属于 {{group}}。' } },
  },

  ...ORDER_REFUSALS,
  ...REQUEST_REFUSALS,
  ...MONEY_REFUSALS,
  ...COST_REFUSALS,
  ...EXPORT_REFUSALS,
  ...MAKING_REFUSALS,
  ...MAINTENANCE_REFUSALS,
  ...OUTSIDE_REFUSALS,
  ...PLANNING_REFUSALS,
  ...CHECK_REFUSALS,
  ...QUALITY_REFUSALS,
  ...WORKSHOP_REFUSALS,
  ...APPROVAL_REFUSALS,
  ...BLANKET_REFUSALS,
};

/** What an action or a hook refuses, by the codes it declares, so that a code added there needs its sentence only here. */
export const refusalsOf = ({ refusals: declared = {} }: { refusals?: object }) =>
  Object.fromEntries((Object.keys(declared) as RefusalCode[]).map((code) => [code, REFUSALS[code]]));
