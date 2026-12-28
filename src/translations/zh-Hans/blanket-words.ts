import type { ObjectTranslationData } from '@objectstack/spec/system';
import * as actions from '../../actions/index.js';
import { orderFields, pricedLineValidations } from './order-words.js';
import { refusalsOf } from './refusals.js';

/** Blanket orders in Simplified Chinese: those with a customer and those with a supplier say the same (src/objects/blanket.ts). */
const PARTY = { customer: '客户', supplier: '供应商' };
type Party = keyof typeof PARTY;
const KIND = { customer: '销售', supplier: '采购' };
const FROM = { label: '开始日期' };
const THROUGH = { label: '结束日期' };
const STATUS = orderFields.status;

export const blanketOrder = (party: Party): ObjectTranslationData => {
  const side = party === 'customer' ? 'sales' : 'purchase';
  const Side = party === 'customer' ? 'Sales' : 'Purchase';
  const refused = (button: 'Confirm' | 'Reopen' | 'Close' | 'Cancel') => refusalsOf(actions[`${button}Blanket${Side}Order`]);
  const { order_number, revision, first_confirmed_at, note, total, last_line_number, held_by_line, today } = orderFields;
  const list = { being_changed: { label: '修改中' }, running: { label: '执行中' }, ending: { label: '30 天内到期' }, ended: { label: '已到期' } };
  return {
    label: `${KIND[party]}框架订单`,
    pluralLabel: `${KIND[party]}框架订单`,
    description: `与${PARTY[party]}约定的一段时间内的数量和价格，以及已经取用多少。`,
    fields: {
      order_number, first_confirmed_at, note, total, last_line_number, held_by_line, today,
      revision: { ...revision, help: '确认过的次数。' },
      status: STATUS,
      [party]: { label: PARTY[party] },
      their_number: { label: '对方编号', help: `${PARTY[party]}给它的编号。` },
      valid_from: { ...FROM, help: '适用的第一个订单日期，可以早于今天。' },
      valid_through: { ...THROUGH, help: '适用的最后一个订单日期。何时发货或收货没有影响。' },
      currency: { label: '币种', help: `${PARTY[party]}的币种；没有时使用公司的币种。有明细行后不能再修改。` },
      warehouse: { label: '仓库', help: '用于“下达订单”生成的订单，可以留空。' },
    },
    _validations: { [`erp_blanket_${side}_order_period`]: { message: '结束日期早于开始日期。请填写更晚的日期。' } },
    _actions: {
      [`erp_confirm_blanket_${side}_order`]: {
        label: '确认',
        confirmText: '要确认 {{ record.order_number }} 吗？确认后，订单日期在此期间内的订单会从中取货。如需修改，要先重新打开。',
        successMessage: '{{ record.order_number }} 已确认。',
        refusals: refused('Confirm'),
      },
      [`erp_reopen_blanket_${side}_order`]: {
        label: '重新打开',
        confirmText: '确定重新打开 {{ record.order_number }} 进行修改？重新确认之前，新的订单行使用普通价格，也不计入取用数量，以后也不会自动更正。',
        successMessage: '现在可以修改 {{ record.order_number }}。请尽快确认：在此之前录入的订单行使用普通价格，也不计入取用数量。',
        refusals: refused('Reopen'),
      },
      [`erp_close_blanket_${side}_order`]: {
        label: '关闭',
        confirmText: '确定关闭 {{ record.order_number }}？之后不能再从中取货。已确认的订单保持原价。',
        successMessage: '{{ record.order_number }} 已关闭。',
        refusals: refused('Close'),
      },
      [`erp_cancel_blanket_${side}_order`]: {
        label: '取消框架订单',
        confirmText: '确定取消 {{ record.order_number }}？取消后不能恢复。已有订单从中取货的，请改为关闭。',
        successMessage: '{{ record.order_number }} 已取消。',
        refusals: refused('Cancel'),
      },
      [`erp_print_blanket_${side}_order`]: { label: '打印', description: party === 'customer' ? '给客户的框架订单。从未确认过时打印为报价单。' : '给供应商的框架订单。' },
    },
    _views: { default: { label: `全部${KIND[party]}框架订单` }, ...list },
    _sections: { order: { label: '框架订单' }, lines: { label: '明细' }, more: { label: '更多' } },
    _relatedLists: { [`erp_blanket_${side}_order_line`]: { label: '明细' }, [`erp_${side}_order_line`]: { label: '从中取货的订单行' }, [`erp_blanket_${side}_order_contract`]: { label: '合同' } },
  };
};

export const blanketOrderLine = (party: Party): ObjectTranslationData => ({
  label: `${KIND[party]}框架订单明细`,
  pluralLabel: `${KIND[party]}框架订单明细`,
  description: '框架订单上的一种物料，以及约定、已取用和剩余的数量。',
  fields: {
    name: { label: '名称' },
    [party === 'customer' ? 'blanket_sales_order' : 'blanket_purchase_order']: { label: '框架订单' },
    [party]: { label: PARTY[party], help: '框架订单确认时带入。' },
    currency: { label: '币种' },
    valid_from: FROM,
    valid_through: THROUGH,
    document_status: STATUS,
    line_number: { label: '行号' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    description: { label: '说明', help: '打印在物料旁边，也写在“下达订单”生成的订单上。' },
    quantity: { label: '数量', help: '整个期间的数量。' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
    base_units_per_unit: { label: '折合基本单位', help: '这一行首次确认时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量', help: '这一行的数量，按物料的基本单位。' },
    base_unit: { label: '基本单位' },
    price: { label: '价格', help: '本行一个单位的不含税价格。从中取货的订单使用这个价格。' },
    discount: { label: '折扣' },
    amount: { label: '金额' },
    agreed_quantity: { label: '约定数量', help: '框架订单最近一次确认时的数量。' },
    taken_quantity: { label: '已取用数量', help: '已确认的订单从中取用的数量。已关闭的订单只计实际收发并留下的数量。' },
    left_quantity: { label: '剩余数量', help: '订单还可以取用的数量。框架订单不是已确认状态时为零。' },
    confirmed: { label: '已确认' },
    search_text: { label: '搜索文字' },
  },
  _validations: pricedLineValidations,
  _views: { default: { label: '全部明细' }, what_is_left: { label: '剩余数量' } },
  _sections: { line: { label: '明细' }, price: { label: '价格' }, quantities: { label: '基本单位数量' } },
});

export const blanketContract = (party: Party): ObjectTranslationData => ({
  label: `${KIND[party]}框架订单合同`,
  pluralLabel: `${KIND[party]}框架订单合同`,
  description: '与框架订单一起保存的已签合同。',
  fields: {
    name: { label: '名称' },
    [party === 'customer' ? 'blanket_sales_order' : 'blanket_purchase_order']: { label: '框架订单' },
    file: { label: '文件' },
    note: { label: '备注' },
  },
});

/** What an order line says of the blanket order that it is taken from. */
export const takenFromBlanket = {
  blanket_order_line: { label: '框架订单行', help: '选择物料时自动找到，并填入约定价格。你填写的价格保持不变。如不想从框架订单取货，请在这一行保存后清空此字段。' },
  blanket_order: { label: '框架订单', help: '取自框架订单行。' },
  takes_quantity: { label: '取用数量', help: '订单最近一次确认后，这一行取用框架订单的数量。' },
  confirmed_blanket_order_line: { label: '已确认的框架订单行' },
};
