import type { HomeText } from '@/lib/home/en';
import { more } from '@/lib/home/styles';
import { site } from '@/lib/site';
import { notice, stages } from '@/.collected/home.json';

// The terms are those of the app: src/translations/zh-Hans/words.ts. A message in quotation marks is the one the app shows.

/** What this page takes from the README and the roadmap, by its English. */
const COLLECTED: Record<string, string> = {
  "No version is released yet. Stock is finished and accepted. The first version waits for the platform's next official version, because on the current one a number such as 1.05 that is typed into a table of lines can be stored as 15. Until the first version HotERP is for trying, not for running your business on it. Purchasing and sales, production, quality and maintenance can be tried too, but are not accepted yet.":
    '尚未发布任何版本。库存已经完成并通过验收。第一个版本要等平台的下一个正式版，因为目前的正式版有个问题：在明细表里输入 1.05 这样的数字，可能会存成 15。第一个版本发布之前，HotERP 只供试用，请不要用它管理实际业务。采购和销售、生产、质量、设备维护也可以试用，但尚未验收。',

  Stock: '库存',
  'items, units, warehouses, customers, suppliers; spreadsheet import; receipts, issues, transfers, counts, batches, low-stock reminders':
    '物料、单位、仓库、客户、供应商；从表格导入；入库、出库、调拨、盘点、批次、低库存通知',
  'Purchasing and sales': '采购和销售',
  'requests, orders, reserving stock for an order, partial receipts and deliveries, returns; every order line keeps ordered, delivered and billed quantities':
    '申请、订单、为订单预留库存、分批收货和发货、退货；每行订单明细都记录已订、已交和已开账单的数量',
  'Receivables and payables': '应收和应付',
  'bills to customers and from suppliers, for part of an order or several deliveries at once (business documents, not tax invoices); open items, receipts and payments, prepayments, matching, statements, ageing, goods received before the invoice, cost and margin, export to accounting software':
    '客户账单和供应商账单，可以只开订单的一部分，也可以几次发货合开一张（业务单据，不是税务发票）；未结款项、收款和付款、预收预付、核销、对账单、账龄、货到票未到、成本和毛利、导出到财务软件',
  Production: '生产',
  'bills of material, routings, work orders, material issue, job reporting, completion': '物料清单、工艺路线、工单、领料、报工、完工入库',
  'Planning and subcontracting': '计划和委外',
  'requirements calculation, purchase and production suggestions, subcontracting': '需求计算、采购建议和生产建议、委外加工',
  'Quality and equipment': '质量和设备',
  'incoming, in-process and final inspection, nonconforming goods, maintenance plans, repairs': '来料、过程和成品检验，不合格品，保养计划，维修',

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
  nav: { docs: '文档', roadmap: '路线图' },
  images: 'zh/',

  title: (
    <>
      <span className="block">库存有多少，一查就清楚。</span>
      <span className="block">没有的货，发不出去。</span>
    </>
  ),
  intro: `HotERP 是面向小型制造企业和贸易商的开源 ERP，分阶段开发，${notice ? '先做库存' : '库存现在就能用'}。由你部署在自己的服务器上。`,
  notice: zhOf(notice),
  run: '在你的电脑上试用',
  manual: '阅读用户手册',
  languages: '界面和文档都有简体中文。演示公司的数据只有英文。本页截图里的物料、仓库和人名是为展示而翻译的。',
  onHand: '一家家具厂的现有库存列表：每个物料的编码、仓库、数量和单位，有批次的还列出批次和到期日。',
  phoneOnHand: '手机上的现有库存：每个物料在每个仓库各有一张卡片，写着数量。',

  assistant: {
    title: '用你现有的 AI\u00a0助手，直接问库存',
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

  stock: {
    title: notice ? '第一个版本能做什么' : '现在能做什么',
    parts: [
      ['入库、出库、调拨', '手工录入、扫条码或从表格导入。买卖用什么单位，就按什么单位录入：一盒 200 个螺丝，或者一桶油。', '/zh-Hans/docs/stock/movements'],
      ['批次和到期日', '按一下按钮，先到期的批次先出。过期的货不能销售。', '/zh-Hans/docs/stock/batches'],
      ['盘点', '在屏幕上盘，或者用打印的盘点表盘，其他人照常工作。', '/zh-Hans/docs/stock/counting'],
      ['补货设置', '每小时检查一次，告诉仓库负责人什么快没了、该订多少。', '/zh-Hans/docs/stock/low'],
      ['过去任何一天的库存', '月底那天有多少库存，以及这个数字背后的每一笔记录。', '/zh-Hans/docs/stock/enquiries'],
      ['谁能做什么', '仓管员、库存主管和基础资料管理员各有权限。只有你指定的人能看到成本。', '/zh-Hans/docs/setup/roles'],
    ],
  },

  ledger: {
    title: '每个数量，都查得到来历',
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

  roadmap: {
    title: '接下来做什么',
    stages: stages.map((stage) => ({ name: zhOf(stage.name), what: zhOf(stage.what), state: zhOf(stage.state) })),
    leftOut: '总账、税务和工资是有意不做的，继续用你现在的软件处理。',
    full: '完整路线图',
  },

  yours: {
    title: '自己部署，也可以自己改',
    parts: [
      ['在你自己的服务器上', '用 Docker 和 PostgreSQL 运行。数据留在你手里，Apache-2.0 许可证允许你使用和修改全部代码。', '安装', '/zh-Hans/docs/install'],
      ['定义写在文件里，看得懂', '在文件里加一个字段，数据库、API 和界面上就都有了。你可以自己加，也可以让 AI 编程助手来加。', '动手修改', '/zh-Hans/docs/change'],
      [
        '也可以交给 AI 来改',
        '“我们想在每个物料上看到它放在哪个货架。”AI 根据这句话，给运行中的 HotERP 加上了这个字段，下一次更新之后它还在。',
        '怎么改',
        '/zh-Hans/docs/change',
      ],
    ],
  },

  footer: { licence: 'HotERP，Apache-2.0', tell: '告诉我们你的公司怎么运作', platform: '基于 ObjectStack 构建' },
};
