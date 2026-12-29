import type { ObjectTranslationData } from '@objectstack/spec/system';
import { shownOfOrder } from './approval-words.js';
import { atMostFiveDecimals } from './words.js';

/** What the lines of both orders, and those of receipts and deliveries, have in common: the Chinese of `src/objects/order-lines.ts`. */
type Fields = NonNullable<ObjectTranslationData['fields']>;

export const document = (label: string) => ({ label });

const itemOfLine = {
  line_number: { label: '行号' },
  item: { label: '物料' },
  item_code: { label: '物料编码' },
  quantity: { label: '数量' },
  unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
  base_quantity: { label: '基本单位数量' },
  base_unit: { label: '基本单位' },
} satisfies Fields;

/** `moved` is 已发 on a sales order and 已收 on a purchase order, `open` 未发 or 未收, `replace` 待补发 or 待补收. */
export const orderLine = ({ moved, open, replace, movedHelp }: { moved: string; open: string; replace: string; movedHelp: string }) => ({
  name: { label: '名称' },
  ...itemOfLine,
  description: { label: '说明', help: '打印在物料旁边。' },
  base_units_per_unit: { label: '折合基本单位', help: '这一行首次确认时，一个这种单位等于多少基本单位。' },
  warehouse: { label: '仓库', help: '留空时使用订单的仓库。服务没有仓库。' },
  confirmed: { label: '已确认' },
  unit_changed: { label: '单位已改' },
  search_text: { label: '搜索文字' },
  reopened: { label: '已重新打开' },
  price: { label: '价格', help: '本行一个单位的不含税价格，按订单币种。' },
  discount: { label: '折扣' },
  delivered_at_price: { label: `按此价格${moved}`, help: `新的价格或折扣也适用于${moved}但还没有开账单的数量。已过账的账单保持原价。` },
  amount: { label: '金额' },
  amount_now: { label: '金额' },
  ordered_quantity: { label: '已订数量', help: '订单最近一次确认时，这一行订购的数量。' },
  delivered_quantity: { label: `${moved}数量`, help: movedHelp },
  returned_quantity: { label: '已退数量', help: '已经退回的数量。' },
  to_replace_quantity: { label: `${replace}数量`, help: '已退数量中要求补货的部分。' },
  open_quantity: { label: `${open}数量`, help: '订单关闭或取消后为零。' },
  billed_quantity: { label: '已开账单数量', help: '已在过账的账单上的数量，已扣除退账的数量。这些账单保持原价。' },
}) satisfies Fields;

export const partyOfLine = (label: string) => ({ label, help: '订单确认时从订单带入。' });

/** The lines of receipts and deliveries. */
export const movedLine: Fields = {
  ...itemOfLine,
  scanned_barcode: { label: '条码', help: '扫描或输入条码，保存时自动填入订单行和单位。' },
  order_line: { label: '订单行' },
  batch: { label: '批次' },
  base_units_per_unit: { label: '折合基本单位', help: '过账时，一个这种单位等于多少基本单位。' },
  returned_line: { label: '退回的明细行', help: '这些货物原来所在的明细行。' },
  replacement_wanted: { label: '要求补货', help: '退回的数量会重新计入订单，等待补货。' },
};

/** The order of a line, and what the tabs of the order say of the line's document. */
export const orderOfLine = (order: 'purchase_order' | 'sales_order'): Fields => ({
  [order]: { label: '订单', help: '取自订单行。' },
  document_date: { label: '日期' },
  document_status: { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } },
});

/** What both orders keep. */
export const orderFields = {
  order_number: { label: '单号' },
  revision: { label: '版次', help: '订单确认过的次数。' },
  first_confirmed_at: { label: '首次确认时间' },
  status: { label: '状态', options: { draft: '草稿', confirmed: '已确认', closed: '已关闭', cancelled: '已取消' } },
  order_date: { label: '订单日期', help: '不能晚于今天。' },
  note: { label: '备注' },
  total: { label: '合计', help: '不含税。' },
  last_line_number: { label: '最后行号' },
  held_by_line: { label: '明细行占用中' },
  today: { label: '今天' },
} satisfies Fields;

/** What receipts and deliveries keep. */
export const goodsFields = {
  status: { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } },
  note: { label: '备注' },
  posted_at: { label: '过账时间' },
  last_line_number: { label: '最后行号' },
  today: { label: '今天' },
  reverses: { label: '冲销的单据' },
} satisfies Fields;
export const GOODS_DATE = '货物实际收发的日期。可以早于今天，不能晚于今天。';

export const lineValidations = { erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量') };
export const pricedLineValidations = { ...lineValidations, erp_price_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：价格') };
export const orderLineSections = { line: { label: '明细' }, price: { label: '价格' }, quantities: { label: '基本单位数量' } };

/** What an order keeps of the settings, for the day from which it reserves. */
export const RESERVE_DAYS_AHEAD = { label: '最多提前几天预留' };

/** The buttons that both orders have. */
export const CONFIRM = {
  label: '确认',
  description: '要确认 {{ record.order_number }} 吗？确认后如需修改，要先重新打开。',
  submitText: '确认',
  params: shownOfOrder,
  successMessage: '{{ record.order_number }} 已确认。',
};
/** The texts `LATE` of src/posting/late.ts. */
export const LATE_WORDS = {
  overdue: { message: '逾期 {{overdue}} {{currency}}，最长已逾期 {{days}} 天。' },
  overdue_and_not_used: { message: '逾期 {{overdue}} {{currency}}，最长已逾期 {{days}} 天。尚未使用：{{not_used}} {{currency}}。' },
};
/** The same for all ticked rows of the list. */
export const CONFIRM_TICKED = {
  label: CONFIRM.label,
  texts: {
    refused: { message: '没有确认。请打开这张订单，在那里点“确认”，会看到需要更正的地方。' },
    not_a_draft: { message: '无需确认：只有草稿可以确认，而这张订单不是草稿，或已不再是草稿。' },
    unexpected: { message: '没有确认，因为出现了意外错误。请打开这张订单，在那里点“确认”。' },
    waits: { message: '还没有确认：正在等待 {{people}} 审批。' },
    to_approve: { message: '没有确认：需要你审批。请打开订单，看过内容后在那里点“确认”。' },
    waiting: { message: '没有确认：这张订单已经在等待审批。打开订单可以看到审批人。' },
    not_reached: { message: '还没有确认，因为一次勾选的订单太多。请再次勾选。' },
  },
};
export const COPY = {
  label: '复制',
  description: '新建一张明细和价格相同的草稿，日期为今天。',
  successMessage: '已新建草稿 {{ result.order_number }}，明细相同。',
};
export const CHANGE_DATES = { label: '修改日期', description: '只修改日期，订单仍为已确认状态。', submitText: '修改日期', successMessage: '日期已修改。' };
export const EMPTY_DATE = '留空表示去掉日期。';
/** On the list *Reserved* and on an item. */
export const RESERVED_BEYOND_STOCK = {
  label: '超额预留',
  description: '列出预留数量超过可用库存的地方，以及是哪些订单预留的。',
  resultDialog: {
    title: '超额预留',
    description: '列出预留数量超过可用数量的物料。请决定让哪张订单等待，并在销售订单上点“释放预留”，或在生产工单上点“释放用料”。没有数据时，表示所有预留都有足够的库存。',
    acknowledge: '关闭',
    columns: { beyond: { item: '物料', warehouse: '仓库', usable: '可用数量', reserved: '已预留', orders: '订单' } },
  },
};
