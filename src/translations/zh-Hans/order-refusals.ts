import type { ORDER_REFUSALS as ENGLISH } from '../../posting/order-refusals.js';

/** The last line where more was found than is listed. */
export const MORE = { message: '另外还有 {{count}} 项。' };

/** The refusals of `src/posting/order-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with those of stage 1. */
export const ORDER_REFUSALS = {
  NOT_BUILT_YET: { message: '这项功能还没有做好。' },

  ORDER_JUST_CHANGED: { message: '{{document}} 刚刚被确认、关闭或取消，你的修改没有保存。如需修改，请先重新打开它。' },
  ORDER_ALREADY_CONFIRMED: { message: '{{document}} 已经确认。' },
  ORDER_IS_DRAFT: {
    message: '{{document}} 还是草稿，请先确认。',
    reasons: {
      reopen: { message: '{{document}} 已经是草稿。请直接修改，再确认。' },
      dates: { message: '{{document}} 还是草稿。请在明细行上修改日期，再确认。' },
      close: { message: '{{document}} 从未确认过，没有未完成的内容。请取消或删除它。' },
    },
  },
  ORDER_IS_CLOSED: { message: '{{document}} 已关闭，请先重新打开。' },
  ORDER_IS_CANCELLED: { message: '{{document}} 已取消，不能恢复。如需再次订购相同内容，请复制它。' },
  ORDER_WAS_CONFIRMED: { message: '{{document}} 曾经确认过，不能删除。请取消它；如果已有收货或发货，请关闭它。' },

  CURRENCY_MISSING: { message: '请填写币种。{{party}} 没有币种，公司也没有设置默认币种。' },
  ADDRESS_OF_ANOTHER: { message: '{{address}} 不是 {{customer}} 的地址。请在“送货地点”中选择该客户的地址，或留空。' },

  ZERO_ON_NEW_LINE: { message: '第 {{line}} 行：{{item}} 的数量为零。请填写数量，或删除这一行。只有以前确认过的行才可以是零。' },

  PRICE_MISSING: {
    message: '{{document}} 没有确认。请逐行填写价格，价格可以是零。',
    reasons: {
      only: { message: '{{document}} 没有确认，因为第 {{line}} 行的 {{item}} 没有价格。请填写价格，价格可以是零。' },
      line: { message: '第 {{line}} 行：{{item}} 没有价格。' },
      more: MORE,
    },
  },

  ORDER_WITHOUT_LINES: {
    message: '{{document}} 还没有明细行。请至少添加一行，再确认。',
    reasons: { zero: { message: '{{document}} 每一行的数量都是零。请至少填写一行的数量，或取消订单。' } },
  },
  ORDER_TOO_LONG: { message: '{{document}} 有 {{lines}} 行，而一张订单最多 500 行。请把其余的放到另一张订单。' },
  PARTY_INACTIVE: { message: '{{party}} 已停用，{{document}} 不能确认。' },
  ORDERED_ITEM_INACTIVE: { message: '第 {{line}} 行：{{item}} 已停用，不能订购。' },
  LINE_WAREHOUSE_INACTIVE: { message: '第 {{line}} 行：{{warehouse}} 已停用，请为 {{item}} 选择其他仓库。' },
  LINE_WAREHOUSE_MISSING: { message: '第 {{line}} 行：请为 {{item}} 选择仓库。' },
  SERVICE_HAS_WAREHOUSE: { message: '第 {{line}} 行：{{item}} 是服务，没有仓库。请清空这一行的仓库。' },
  FOR_ANOTHER_ITEM: {
    message: '第 {{line}} 行订购的是 {{item}}，而它对应的 {{order}} 第 {{order_line}} 行要的是 {{other_item}}。',
  },
  BEFORE_ORDER_DATE: {
    message: '第 {{line}} 行：{{item}} 的预计到货日期 {{date}} 早于订单日期 {{order_date}}。',
    reasons: {
      wanted: { message: '第 {{line}} 行：{{item}} 的客户要求日期 {{date}} 早于订单日期 {{order_date}}。' },
      promised: { message: '第 {{line}} 行：{{item}} 的承诺日期 {{date}} 早于订单日期 {{order_date}}。' },
    },
  },

  LINE_KEEPS_ITEM: { message: '{{document}} 第 {{line}} 行已确认过，不能更换物料和仓库。请减少它的数量，并为另一种物料或仓库另加一行。' },
  ORDER_KEEPS_PARTY: {
    message: '{{document}} 曾经确认过，不能更换客户和币种。如需给另一个客户，请复制它。',
    reasons: { supplier: { message: '{{document}} 曾经确认过，不能更换供应商和币种。如需向另一个供应商订购，请复制它。' } },
  },
  LINE_IS_NAMED: {
    message: '{{document}} 第 {{line}} 行不能删除，因为 {{other}} 引用了它。请把它的数量改为已发数量，或改为零。',
    reasons: { received: { message: '{{document}} 第 {{line}} 行不能删除，因为 {{other}} 引用了它。请把它的数量改为已收数量，或改为零。' } },
  },
  LESS_THAN_DELIVERED: {
    message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 少于已发数量 {{delivered}}。',
    reasons: {
      received: { message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 少于已收数量 {{delivered}}。' },
      billed: { message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 少于已开账单的数量 {{billed}}。' },
    },
  },

  ORDER_HAS_MOVED: {
    message: '{{document}} 没有取消，因为第 {{line}} 行的 {{item}} 已发 {{delivered}}。请改为关闭订单。',
    reasons: {
      received: { message: '{{document}} 没有取消，因为第 {{line}} 行的 {{item}} 已收 {{delivered}}。请改为关闭订单。' },
      billed: { message: '{{document}} 没有取消，因为第 {{line}} 行的 {{item}} 已开账单 {{billed}}。请先冲销账单或退账。' },
    },
  },

  ORDER_LINE_MISSING: { message: '第 {{line}} 行：请选择订单行，或扫描条码。' },
  ORDER_LINE_GONE: {
    message: '第 {{line}} 行：它对应的订单行已被删除。请选择另一个订单行，或删除这一行。',
    reasons: { link: { message: '第 {{line}} 行：它对应的销售订单行或工单用料已被删除。请选择另一个，或留空。' } },
  },
  BARCODE_OF_ANOTHER_UNIT: {
    message:
      '第 {{line}} 行：条码 {{barcode}} 对应 {{item}}，单位 {{unit | unit}}，而这一行写的单位是 {{named_unit | unit}}。请在“单位”中填写 {{unit | unit}}，或只填写条码。',
  },
  BARCODE_OF_ANOTHER_ITEM: {
    message: '第 {{line}} 行：条码 {{barcode}} 对应 {{item}}，而这一行是 {{named_item}}。请另起一行填写条码，不要选择订单行。',
  },
  BARCODE_NOT_ORDERED: { message: '第 {{line}} 行：{{party}} 没有条码为 {{barcode}} 的未完成订单行。' },
  ORDER_OF_ANOTHER_PARTY: { message: '第 {{line}} 行：{{order}} 是 {{other_party}} 的订单，而 {{document}} 属于 {{party}}。' },
  NOT_THE_ORDERED_ITEM: { message: '第 {{line}} 行：{{order}} 的这一行要的是 {{other_item}}，不是 {{item}}。请重新选择订单行。' },
  ORDER_NOT_READY: {
    message: '第 {{line}} 行：{{order}} 正在修改。订单重新确认后，才能过账 {{document}}。',
    reasons: {
      never: { message: '第 {{line}} 行：{{order}} 还没有确认。请先确认它，再过账 {{document}}。' },
      closed: { message: '第 {{line}} 行：{{order}} 已关闭。请重新打开并确认它，再过账 {{document}}。' },
      cancelled: { message: '第 {{line}} 行：{{order}} 已取消。请删除这一行。' },
      reversing: { message: '第 {{line}} 行：{{order}} 正在修改。订单重新确认后，才能冲销 {{document}}。' },
      pieces: { message: '这些工件是按 {{order}} 收的，这张订单正在修改。请先确认或关闭它。' },
    },
  },

  MORE_THAN_ORDERED: {
    message: '本次没有过账。',
    reasons: {
      delivered: {
        message:
          '第 {{line}} 行：{{item}} 的数量 {{quantity}} 超出了 {{order}}。已订 {{ordered}}，已发 {{delivered}}，最多还能发 {{rest}}。请减少数量，或请销售修改订单。',
      },
      received: {
        message:
          '第 {{line}} 行：{{item}} 的数量 {{quantity}} 超出了 {{order}}。已订 {{ordered}}，已收 {{delivered}}，最多还能收 {{rest}}。多出的部分请用出入库单入库，或请采购修改订单。',
      },
      replaced: {
        message:
          '第 {{line}} 行：如果没有这次退货，{{order}} 的 {{item}} 就会有 {{delivered}}，而最多只能有 {{rest}}。请先冲销补货的那张单据。如果没有补过货，就是订单的数量已经减少，需要修改订单。',
      },
      taken_back: { message: '加上这些工件，{{order}} 的 {{item}} 就会收到 {{delivered}}，而最多只能有 {{rest}}。请采购修改订单。' },
      more: MORE,
    },
  },

  NOTHING_TO_DELIVER: {
    message: '{{orders}} 现在没有可以发的货。',
    reasons: {
      nothing_open: { message: '{{orders}} 没有未发的货物。' },
      not_on_hand: { message: '{{orders}} 现在没有可以发的货：未发的货物没有库存。' },
      drafts: { message: '已在这些草稿中：{{drafts}}。' },
      reserved: { message: '{{warehouse}} 的 {{item}} 有 {{quantity}} 已为 {{holders}} 预留。' },
      not_confirmed: { message: '尚未确认：{{orders}}。' },
      missing: { message: '没有库存：{{goods}}。' },
      waiting: { message: '{{warehouse}} 的 {{item}} 有 {{quantity}} 待检：{{inspections}}。' },
      held: { message: '{{warehouse}} 的 {{item}} 有 {{quantity}} 已扣留：{{holds}}。' },
      blocked: { message: '{{warehouse}} 的 {{item}} 有 {{quantity}} 属于已冻结的批次：{{batches}}。' },
      changed: { message: '库存刚刚有变动，请再试一次。' },
      with_goods: { message: '{{orders}} 上的服务随货物一起发出，而货物还没有发完。' },
      more: MORE,
    },
  },
  NOTHING_TO_RECEIVE: {
    message: '{{orders}} 现在没有可以收的货。',
    reasons: {
      nothing_open: { message: '{{orders}} 没有未收的货物。' },
      not_confirmed: { message: '尚未确认：{{orders}}。' },
      drafts: { message: '已在这些草稿中：{{drafts}}。' },
      with_goods: { message: '{{orders}} 上的服务随货物一起收，而货物还没有收完。' },
      more: MORE,
    },
  },

  NOTHING_TO_RETURN: {
    message: '{{document}} 的货物已经全部退回。',
    reasons: {
      waiting: { message: '{{document}} 剩余的货物都在待检（{{inspections}}，请联系 {{ask}}）。检验以后，合格的可以退货，不合格的从扣留单退回。' },
      held: { message: '{{document}} 剩余的货物都已扣留（{{holds}}，请联系 {{ask}}）。请在扣留单上点“退回供应商”。' },
      waiting_and_held: { message: '{{document}} 剩余的货物都在待检（{{inspections}}）或已扣留（{{holds}}）。请联系 {{ask}}。不合格的货物请在扣留单上点“退回供应商”。' },
      services: { message: '{{document}} 只有服务，服务不能退回。' },
      not_posted: { message: '只有已过账的收货单或发货单才能退货，{{document}} 不是。' },
    },
  },
  RETURN_NAMES_NO_LINE: {
    message: '第 {{line}} 行：退货单只能包含原单据上的行。请删除这一行，或用“退货”重新生成退货单。',
    reasons: {
      held: { message: '第 {{line}} 行：退货单只能包含原单据上的行。请删除这一行。{{original}} 的其他货物要用单独的退货单退回：请在 {{original}} 上点“退货”。' },
      item: { message: '第 {{line}} 行：退货行的物料和批次必须与原来的行相同。请用“退货”重新生成退货单。' },
    },
  },
  MORE_THAN_MOVED: {
    message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 太多。{{original}} 收发了 {{moved}}，其中 {{returned}} 已经退回。',
    reasons: { then: { message: '第 {{line}} 行：在 {{date}}，{{item}} 的退回数量会超过 {{original}} 收发的数量。请使用更晚的日期。' } },
  },
  RETURNED_TOO_EARLY: { message: '{{original}} 的日期是 {{original_date}}，退货日期不能更早。' },
  SERVICE_NOT_RETURNED: { message: '第 {{line}} 行：{{item}} 是服务，服务不能退回。' },
  NO_REPLACEMENT: { message: '第 {{line}} 行：{{order}} 已关闭，不会再为它补货。请重新打开并确认订单，或退回 {{item}} 而不要求补货。' },

  GOODS_ON_DELIVERY: {
    message: '第 {{line}} 行：{{item}} 要从仓库发出，所以 {{document}} 要由仓管员或库存主管过账。',
    reasons: { returned: { message: '第 {{line}} 行：{{item}} 要退回仓库，所以 {{document}} 要由仓管员或库存主管过账。' } },
  },

  HAS_RETURN: { message: '{{document}} 不能冲销，因为它的货物已由 {{returns}} 退回。请先冲销退货单。' },

  RESERVED_FOR_OTHERS: {
    message: '本次没有过账。',
    reasons: {
      item: { message: '{{item}} 不能从 {{warehouse}} 出库 {{asked}}：那里的可用数量是 {{usable}}，其中 {{reserved}} 已为 {{orders}} 预留。' },
      more: MORE,
    },
  },

  NOTHING_TO_ORDER: {
    message: '没有生成订单。',
    reasons: {
      planned: { message: '以下物料按需求计划，订购数量由计划给出：{{items}}。请查看“计划建议”的视图“采购建议”。' },
      not_low: { message: '以下物料库存不低，不需要订购：{{items}}。' },
      drafts: { message: '以下草稿中已经有 {{items}}：{{drafts}}。' },
      not_open: { message: '已经没有未订数量：{{items}}。' },
      waits: { message: '以下明细所在的采购申请正在等待贵公司自己设置的审批：{{items}}。审批人：{{people}}。' },
      no_item: { message: '以下明细还没有物料：{{items}}。请逐行按“指定物料”。' },
      item_inactive: { message: '以下明细的物料已停用，订单无法确认：{{items}}。如果还没有订单对应该明细，请按“指定物料”换成其他物料；也可以重新启用原物料，或关闭申请。' },
      no_warehouse: { message: '以下明细还没有仓库：{{items}}。请在按“订购”时选择一个，或逐行按“指定物料”。' },
      named: { message: '以下明细没有仓库，而且已有订单对应它们，不能再填写仓库：{{items}}。其余的数量请手工订购，并在“对应采购申请行”中选择这一行。' },
      part_on_drafts: { message: '以下草稿中已经有 {{items}} 的一部分：{{drafts}}。' },
      no_supplier: { message: '以下物料没有启用的首选供应商：{{items}}。请在物料上选择一个，或在按“订购”时指定供应商。' },
      supplier_inactive: { message: '没有生成订单：{{supplier}} 已停用。请选择其他供应商。' },
      warehouse_inactive: { message: '没有生成订单：{{warehouse}} 已停用。请选择其他仓库。' },
    },
  },

  KIND_STAYS: {
    message: '{{item}} 已在订单或采购申请上，或已有出入库记录，不能再在库存物料和服务之间更改。',
    reasons: { levels: { message: '{{item}} 有补货设置，因此仍是库存物料。请先删除它的补货设置。' } },
  },
  ITEM_IS_ORDERED: { message: '{{item}} 已在订单或采购申请上，不能再修改基本单位和小数位数。' },
  SERVICE_NOT_IN_STOCK: {
    message: '{{item}} 是服务，服务没有库存。',
    reasons: {
      line: { message: '第 {{line}} 行：{{item}} 是服务，服务没有库存。' },
      batches: { message: '{{item}} 是服务，不能按批次管理。' },
    },
  },
  BASE_UNIT_CHANGED: { message: '第 {{line}} 行：保存这一行之后，{{item}} 的基本单位改变了。请删除这一行，重新录入。' },
  WAREHOUSE_HAS_ORDERS: { message: '{{warehouse}} 不能停用，因为 {{orders}} 在该仓库还有未完成的内容。' },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: object }>;
