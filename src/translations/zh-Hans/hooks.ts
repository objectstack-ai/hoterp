import type { TranslationData } from '@objectstack/spec/system';
import * as hooks from '../../hooks/index.js';
import { refusalsOf } from './refusals.js';

const NUMBERS = '可用 {{usable}}，预计 {{projected}}，最低库存 {{minimum}}。建议补货 {{to_order}}，补足到目标库存 {{target}}。';
const RESERVED_BEYOND = '请在物料上点击“超额预留”，查看哪些订单占用了库存，再决定释放哪一张订单的预留。';
const WITHOUT_KEEPER = '{{warehouse}} 没有可以接收通知的仓库负责人，所以通知发给了管理员。请为它指定负责人。';

/** What hooks write into records, by hook. */
const TEXTS = {
  erp_low_stock_notice_words: {
    title: { message: '{{warehouse}} 的 {{item}} 库存偏低' },
    message: { message: NUMBERS },
    message_without_keeper: { message: NUMBERS + WITHOUT_KEEPER },
  },
  erp_rejected_request_words: { title: { message: '{{request}} 已驳回' } },
  erp_reserved_beyond_notice_words: {
    title: { message: '{{warehouse}} 的 {{item}} 预留数量超过可用数量' },
    message: { message: RESERVED_BEYOND },
    message_without_keeper: { message: RESERVED_BEYOND + WITHOUT_KEEPER },
  },
};

/** Every hook that refuses something, with the sentences of the codes it declares, and those that write something. */
export const hookTexts: TranslationData['hooks'] = {
  ...Object.fromEntries(
    Object.values(hooks)
      .filter((hook) => hook.refusals)
      .map((hook) => [hook.name, { refusals: refusalsOf(hook) }]),
  ),
  ...Object.fromEntries(Object.entries(TEXTS).map(([hook, texts]) => [hook, { texts }])),
};
