import type { HomeText } from '@/lib/home/en';
import { stagesOf } from '@/lib/home/stages';
import { more } from '@/lib/home/styles';
import { site } from '@/lib/site';
import { notice, stages } from '@/.collected/home.json';

// The terms are those of the app: src/translations/zh-Hans/words.ts. A message in quotation marks is the one the app shows.

/** What this page takes from the README and the roadmap, by its English. */
const COLLECTED: Record<string, string> = {
  "No version is released yet. Stock, purchasing and sales, bills and payments, production, planning, quality and maintenance are built and accepted. The first version waits for the platform's next official version, because on the current one a number such as 1.05 that is typed into a table of lines can be stored as 15. Until the first version HotERP is for trying, not for running your business on it.":
    '尚未发布任何版本。库存、采购和销售、账单和收付款、生产、计划、质量和设备维护都已完成并通过验收。第一个版本要等平台的下一个正式版，因为目前的正式版有个问题：在明细表里输入 1.05 这样的数字，可能会存成 15。第一个版本发布之前，HotERP 只供试用，请不要用它管理实际业务。',

  Stock: '库存',
  'Purchasing and sales': '采购和销售',
  'Receivables and payables': '应收和应付',
  Production: '生产',
  'Planning and subcontracting': '计划和外协',
  'Quality and equipment': '质量和设备',

  done: '已完成',
  released: '已发布',
  'being accepted': '验收中',
  accepted: '已验收',
  'being built': '开发中',
  designed: '已设计',
  planned: '计划中',
};
const zhOf = (text: string) => {
  if (!text) return text;
  const found = COLLECTED[text];
  if (!found) throw new Error(`The Chinese home page has no words for a text of README.md or docs/ROADMAP.md. Add them to COLLECTED in apps/site/lib/home/zh.tsx:\n${text}`);
  return found;
};

export const zh: HomeText = {
  url: '/zh-Hans',
  docs: '/zh-Hans/docs',
  other: { url: '/', lang: 'en', name: 'English' },
  nav: { docs: '文档', roadmap: '功能和进度' },
  images: 'zh/',

  title: (
    <>
      <span className="block">从接单到收款，</span>
      <span className="block">一套系统。</span>
    </>
  ),
  intro: 'HotERP 是面向小型制造企业和贸易商的开源 ERP。采购、库存、生产、质量、发货和账单都在一起，部署在你自己的服务器上。',
  preview: { label: '当前为预览版', text: '可以试用，请先不要用它管理实际业务。', more: '哪些已经完成，哪些还没有' },
  notice: notice && zhOf(notice),
  run: '在你的电脑上试用',
  manual: '阅读用户手册',
  languages: '界面和文档都有简体中文。演示公司的数据只有英文。本页截图里的物料、客户、仓库和人名是为展示而翻译的。',
  hero: '桦木花坊室内设计的销售订单 SO-000029：12 张橡木办公桌，4,908.00 美元，已确认，全部发货，账单全部已开。',
  phoneHero: '手机上的同一张订单：已确认，全部发货，账单全部已开。',

  story: {
    title: '一张订单，从头走到尾',
    text: '一家家具厂接到 12 张橡木办公桌的订单，主仓库里一张空闲的都没有。在 HotERP 里，它是这样走完的。',
    steps: [
      ['接单', '销售录入订单，价格来自价格表，然后确认。HotERP 显示：没有现货可以预留。'],
      ['安排生产', '按一下按钮，就有了生产 12 张办公桌的工单。需要 48 条钢制桌腿，库里有 16 条。'],
      ['采购缺少的料', '夜里 HotERP 算出还缺 32 条桌腿，最晚哪天要订。按一下按钮，就有了采购订单。'],
      ['生产', '车间报工：合格 12 张。用掉的料从库存里扣减，做好的办公桌预留给这个客户。'],
      ['发货', '仓管员给发货单过账，订单上显示“全部发货”。'],
      ['开账单，收款', '账单直接从订单生成。收到 4,908.00 美元，这张账单就结清了。'],
    ],
    materials: '工单的用料：桌腿还需 48 件，已预留 16 件；其他用料都已足额预留。',
    materialsCaption: '12 张办公桌的用料。只缺桌腿：还需 48 件，已预留 16 件。',
    paid: '收款单 CP-000013，4,908.00 美元，已过账，明细里是账单 SB-000013。',
    paidCaption: '收款单上写明，这笔钱付的是哪张账单。',
    all: '查看完整的业务流程',
  },

  assistant: {
    title: 'AI\u00a0助手起草，由你过账',
    asked: [
      ['“橡木椅还有多少？在哪个仓库？”', '共 21 件：主仓库 6 件，门店 15 件。'],
      ['“从主仓库调 4 件到门店。”', '助手准备好调拨单 SM-000066，状态是草稿。'],
      ['“帮我过账。”', 'HotERP 拒绝。你核对草稿后，自己按“过账”。'],
    ],
    connect: '接入你的助手',
    image: '助手准备的调拨单，状态是草稿：从主仓库调 4 件橡木椅到门店，上方有“过账”按钮。',
    limits: (
      <>
        助手用你的身份登录，只能看到你有权看的内容，并为你准备草稿。<strong className="text-fd-foreground">它不能过账。</strong>
        HotERP 没有自带的聊天功能：助手用你自己的，也不需要把 AI 密钥交给 HotERP。
      </>
    ),
  },

  refusal: {
    title: '货还没出门，就先拦下来',
    image: '门店的一张出库单草稿。过账被拒绝，提示：STORE 的 CHR-OAK 库存不足：需要 20，现有 15。',
    text: (
      <>
        仓管员要出库 20 件橡木椅，而门店只有 15 件。这张单据没有过账，HotERP 说明了原因：
        <strong className="text-hot">“STORE 的 CHR-OAK 库存不足：需要 20，现有 15。”</strong>STORE 和 CHR-OAK 是门店和橡木椅的编码。
      </>
    ),
    rush: '40 个人：16 人各领到 3 张办公桌，24 人被拒绝。',
    rushText: (
      <>
        50 张办公桌，40 个人同时各领 3 张。<strong className="text-fd-foreground">16 人领到</strong>，
        <strong className="text-hot">24 人被告知库存不足</strong>，最后剩 2 张。HotERP 的每次改动都要运行这项测试。
      </>
    ),
  },

  ledger: {
    title: '每个数字，都查得到来历',
    text: (
      <>
        <p>打开一个物料，就能看到它的数量是由哪些入库、出库和调拨得来的，每一笔都有单据。</p>
        <p>过了账的记录不再改动。记错了就冲销，冲销单上写着原来的单据，谁也不能悄悄改掉上个月的账。</p>
        <p>
          先有答案，再写程序：<a className={more} href={`${site.github}/blob/main/docs/stages/01/examples.md`}>算例</a>
          经过两次独立计算，测试要求 HotERP 算出同样的结果。
        </p>
      </>
    ),
    image: '橡木椅的库存台账：每一笔销售、调拨和入库的单据号、日期、带正负号的数量和仓库。',
  },

  leaving: {
    title: '四步告别电子表格',
    steps: [
      ['整理表格', '给每个物料一个简短的编码。'],
      ['导入资料', '物料、单位、仓库、客户、供应商和批次。'],
      ['盘点一次，录入盘到的数量', '这就是你的期初库存。'],
      ['不再改表格', '从此只录入进了什么、出了什么，其余的由 HotERP 来算。'],
    ],
    all: '查看完整步骤',
    image: '手机上的一张调拨单草稿，从主仓库到门店，下方有“过账”和“分配批次”按钮。',
    caption: '站在货架旁，就能给调拨单过账',
  },

  parts: {
    title: '能管什么，各做到哪一步',
    text: '可以先只管库存，其他的需要时再用。',
    stages: stagesOf(stages, {
      Stock: ['入库、出库、调拨和盘点，买卖用什么单位就按什么单位录入。批次和到期日，库存偏低时发通知，过去任何一天的库存都能查。', '/stock/movements'],
      'Purchasing and sales': ['为一个客户预留的货，别人拿不走。收货和发货可以分多次，可以退货，单据可以打印。', '/sales/orders'],
      'Receivables and payables': ['可以只开订单的一部分，也可以几次发货合开一张账单。每笔收款都对应到账单，没付清的一目了然。', '/money/billing'],
      Production: ['物料清单、生产工单、车间报工。一批原料用在了哪里、卖给了哪些客户，都追得到。', '/making/start'],
      'Planning and subcontracting': ['每天夜里算出该订什么、该做什么、最晚哪一天。交给供应商做的工序，也用采购订单来订。', '/planning/start'],
      'Quality and equipment': ['检验不合格的货，有人作出决定之前谁也不能动用。设备到期自动生成维护工单，谁都可以报故障。', '/quality/start'],
    }, zhOf),
    later: '货物的成本和毛利、关账，以及导出到财务软件，放在第一个版本之后的那一版。',
    leftOut: '总账、报税和工资是有意不做的，继续用你现在的软件处理。',
    full: '完整路线图',
  },

  yours: {
    title: '自己部署，也可以自己改',
    parts: [
      ['在你自己的服务器上', '数据存放在你自己的 PostgreSQL 里。Apache-2.0 许可证允许你使用和修改全部代码。Docker 安装还没有准备好，放在第一个版本之后。', '怎么运行', '/install'],
      [
        '一句话就能改',
        '“我们想在每个物料上看到它放在哪个货架。”AI 根据这句话，给运行中的 HotERP 加上了这个字段，下一次更新之后它还在。你也可以自己改：定义写在文件里，看得懂。',
        '怎么改',
        '/change',
      ],
    ],
  },

  footer: { licence: 'HotERP，Apache-2.0', tell: '告诉我们你的公司怎么运作', platform: '基于 ObjectStack 构建' },
};
