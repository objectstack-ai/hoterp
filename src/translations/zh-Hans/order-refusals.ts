import type { Translated } from './refusals.js';

/** The last line where more was found than is listed. */
export const MORE = { message: '另外还有 {{count}} 项。' };

/** The refusals of `src/posting/order-refusals.ts` in Simplified Chinese. `refusals.ts` puts them together with those of stage 1. */
export const ORDER_REFUSALS = {
  // ⛔ Goes when the last card of stage 2A has landed.
  NOT_BUILT_YET: { message: '这项功能还没有做好。' },

  ORDER_JUST_CHANGED: { message: '{{document}} 刚刚被确认、关闭或取消，你的修改没有保存。要修改，请先重新打开。' },
  ORDER_ALREADY_CONFIRMED: { message: '{{document}} 已经确认过了。' },
  ORDER_IS_DRAFT: {
    message: '{{document}} 还是草稿，请先确认。',
    reasons: {
      reopen: { message: '{{document}} 本来就是草稿。请直接修改，再确认。' },
      dates: { message: '{{document}} 还是草稿。请在明细行里修改日期，再确认。' },
      close: { message: '{{document}} 从未确认过，没有未完成的数量。请取消或删除它。' },
    },
  },
  ORDER_IS_CLOSED: { message: '{{document}} 已关闭，请先重新打开。' },
  ORDER_IS_CANCELLED: { message: '{{document}} 已取消，不能恢复。要再订同样的内容，请复制它。' },
  ORDER_WAS_CONFIRMED: { message: '{{document}} 曾经确认过，不能删除。请取消它；如果已有货物收发，请关闭它。' },

  ZERO_ON_NEW_LINE: { message: '第 {{line}} 行：{{item}} 的数量为零。请填写数量，或删除这一行。只有以前确认过的行可以为零。' },

  CURRENCY_MISSING: { message: '请填写币种。{{party}} 没有设置币种，公司也没有默认币种。' },
  ADDRESS_OF_ANOTHER: { message: '{{address}} 不是 {{customer}} 的地址。请在“收货地址”中选择该客户的地址，或留空。' },

  PRICE_MISSING: {
    message: '{{document}} 没有确认。请逐行填写价格，零也是价格。',
    reasons: {
      only: { message: '{{document}} 没有确认，因为第 {{line}} 行的 {{item}} 没有价格。请填写价格，零也是价格。' },
      line: { message: '第 {{line}} 行：{{item}} 没有价格。' },
      more: MORE,
    },
  },

  ORDER_WITHOUT_LINES: {
    message: '{{document}} 还没有明细行。请至少添加一行，再确认。',
    reasons: { zero: { message: '{{document}} 每一行的数量都是零。请至少在一行填写数量，或取消订单。' } },
  },
  ORDER_TOO_LONG: { message: '{{document}} 有 {{lines}} 行，而一张订单最多 500 行。请把其余的放到另一张订单。' },
  PARTY_INACTIVE: { message: '{{party}} 已停用，{{document}} 不能确认。' },
  ORDERED_ITEM_INACTIVE: { message: '第 {{line}} 行：{{item}} 已停用，不能订购。' },
  LINE_WAREHOUSE_INACTIVE: { message: '第 {{line}} 行：{{warehouse}} 已停用。请为 {{item}} 选择其他仓库。' },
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

  LINE_KEEPS_ITEM: {
    message: '{{document}} 第 {{line}} 行已确认过，不能更换物料和仓库。请减少这一行的数量，再为另一种物料或仓库添加一行。',
  },
  ORDER_KEEPS_PARTY: {
    message: '{{document}} 曾经确认过，不能更换客户和币种。要卖给其他客户，请复制它。',
    reasons: { supplier: { message: '{{document}} 曾经确认过，不能更换供应商和币种。要向其他供应商采购，请复制它。' } },
  },
  LINE_IS_NAMED: {
    message: '{{document}} 第 {{line}} 行不能删除，因为 {{other}} 引用了它。请把数量改为已发数量，或改为零。',
    reasons: { received: { message: '{{document}} 第 {{line}} 行不能删除，因为 {{other}} 引用了它。请把数量改为已收数量，或改为零。' } },
  },
  LESS_THAN_DELIVERED: {
    message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 少于已发货的 {{delivered}}。',
    reasons: { received: { message: '第 {{line}} 行：{{item}} 的数量 {{quantity}} 少于已收货的 {{delivered}}。' } },
  },

  ORDER_HAS_MOVED: {
    message: '{{document}} 不能取消，因为第 {{line}} 行的 {{item}} 已发货 {{delivered}}。请改为关闭。',
    reasons: { received: { message: '{{document}} 不能取消，因为第 {{line}} 行的 {{item}} 已收货 {{delivered}}。请改为关闭。' } },
  },

  ORDER_LINE_MISSING: { message: '第 {{line}} 行：请选择订单明细，或扫描条码。' },
  ORDER_LINE_GONE: {
    message: '第 {{line}} 行：它对应的订单明细已被删除。请重新选择，或删除这一行。',
    reasons: { link: { message: '第 {{line}} 行：它对应的销售订单明细已被删除。请重新选择，或留空。' } },
  },
  BARCODE_NOT_ORDERED: { message: '第 {{line}} 行：{{party}} 没有条码为 {{barcode}} 的未完成订单明细。' },
  BARCODE_OF_ANOTHER_ITEM: { message: '第 {{line}} 行：条码 {{barcode}} 是 {{item}}，但这一行是 {{named_item}}。请新增一行只输入条码，不要选择订单明细。' },
  ORDER_OF_ANOTHER_PARTY: { message: '第 {{line}} 行：{{order}} 是 {{other_party}} 的订单，而 {{document}} 属于 {{party}}。' },
  NOT_THE_ORDERED_ITEM: { message: '第 {{line}} 行：{{order}} 在那一行要的是 {{other_item}}，不是 {{item}}。请重新选择订单明细。' },
  ORDER_NOT_READY: {
    message: '第 {{line}} 行：{{order}} 正在修改。订单重新确认后，{{document}} 才能过账。',
    reasons: {
      never: { message: '第 {{line}} 行：{{order}} 还没有确认。请先确认，再过账 {{document}}。' },
      closed: { message: '第 {{line}} 行：{{order}} 已关闭。请重新打开并确认，再过账 {{document}}。' },
      cancelled: { message: '第 {{line}} 行：{{order}} 已取消，请删除这一行。' },
    },
  },

  MORE_THAN_ORDERED: {
    message:
      '第 {{line}} 行：{{item}} 的数量 {{quantity}} 超出了 {{order}}。订购 {{ordered}}，已发货 {{delivered}}，最多还能发 {{rest}}。请减少数量，或请销售人员修改订单。',
    reasons: {
      received: {
        message:
          '第 {{line}} 行：{{item}} 的数量 {{quantity}} 超出了 {{order}}。订购 {{ordered}}，已收货 {{delivered}}，最多还能收 {{rest}}。多出的请用出入库单入库，或请采购人员修改订单。',
      },
      replaced: { message: '第 {{line}} 行：{{order}} 退回的这 {{quantity}} {{item}} 已经补过货，所以这张退货单不能冲销。' },
    },
  },

  NOTHING_TO_DELIVER: {
    message: '{{orders}} 现在没有可以发的货。',
    reasons: {
      nothing_open: { message: '{{orders}} 没有未发的数量。' },
      not_on_hand: { message: '{{orders}} 现在没有可以发的货：未发的物料没有库存。' },
      not_confirmed: { message: '尚未确认：{{orders}}。' },
      drafts: { message: '已在这些草稿中：{{drafts}}。' },
      reserved: { message: '{{warehouse}} 的 {{item}} 有 {{quantity}} 已为 {{holders}} 预留。' },
      missing: { message: '没有库存：{{goods}}。' },
      with_goods: { message: '{{orders}} 上的服务随货物一起发，货物还没有发完。' },
      more: MORE,
    },
  },
  NOTHING_TO_RECEIVE: {
    message: '{{orders}} 现在没有可以收的货。',
    reasons: {
      nothing_open: { message: '{{orders}} 没有未收的数量。' },
      not_confirmed: { message: '尚未确认：{{orders}}。' },
      drafts: { message: '已在这些草稿中：{{drafts}}。' },
      with_goods: { message: '{{orders}} 上的服务随货物一起收，货物还没有收完。' },
      more: MORE,
    },
  },

  NOTHING_TO_RETURN: {
    message: '{{document}} 的货物已全部退回。',
    reasons: {
      services: { message: '{{document}} 只有服务，服务不能退货。' },
      not_posted: { message: '只有已过账的收货单或发货单可以退货，{{document}} 不是。' },
    },
  },
  RETURN_NAMES_NO_LINE: {
    message: '第 {{line}} 行：退货单只能包含原单据的明细行。请删除这一行，或用“退货”重新生成退货单。',
    reasons: { item: { message: '第 {{line}} 行：退货行的物料和批次必须与原单据的明细行相同。请用“退货”重新生成退货单。' } },
  },
  MORE_THAN_MOVED: {
    message: '第 {{line}} 行：{{item}} 的退货数量 {{quantity}} 太多。{{original}} 的数量是 {{moved}}，其中 {{returned}} 已经退回。',
  },
  RETURNED_TOO_EARLY: { message: '{{original}} 的日期是 {{original_date}}，退货日期不能更早。' },
  SERVICE_NOT_RETURNED: { message: '第 {{line}} 行：{{item}} 是服务，服务不能退货。' },
  NO_REPLACEMENT: {
    message: '第 {{line}} 行：{{order}} 已关闭，不会再补货。请重新打开并确认订单，或退回 {{item}} 而不要求补货。',
  },

  HAS_RETURN: { message: '{{document}} 不能冲销，因为它的货物已通过 {{returns}} 退回。请先冲销退货单。' },

  RESERVED_FOR_OTHERS: {
    message: '本次没有过账。',
    reasons: {
      item: { message: '{{warehouse}} 的 {{item}} 不能出库 {{asked}}：那里可用 {{usable}}，其中 {{reserved}} 已为 {{orders}} 预留。' },
      more: MORE,
    },
  },

  NOTHING_TO_ORDER: {
    message: '没有生成订单。',
    reasons: {
      not_low: { message: '没有生成订单，勾选的物料都不是低库存。' },
      drafts: { message: '这些草稿已经订了：{{drafts}}。' },
      no_supplier: { message: '以下物料没有首选供应商：{{items}}。请在物料上选择，或在这里指定供应商。' },
    },
  },

  KIND_STAYS: { message: '{{item}} 已在订单中使用，或已有出入库记录，不能再在库存物料和服务之间更改。' },
  ITEM_IS_ORDERED: { message: '{{item}} 已在订单中使用，不能再修改基本单位和小数位数。' },
  SERVICE_NOT_IN_STOCK: {
    message: '{{item}} 是服务，服务没有库存。',
    reasons: {
      line: { message: '第 {{line}} 行：{{item}} 是服务，服务没有库存。' },
      batches: { message: '{{item}} 是服务，不能按批次管理。' },
    },
  },
  BASE_UNIT_CHANGED: { message: '第 {{line}} 行：{{item}} 的基本单位在本行保存后改过。请删除这一行，重新录入。' },
  WAREHOUSE_HAS_ORDERS: { message: '{{warehouse}} 不能停用，因为 {{orders}} 还有该仓库未完成的数量。' },
} satisfies Partial<Translated>;
