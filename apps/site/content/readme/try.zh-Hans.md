---
title: 试用演示公司
description: 在你自己的电脑上启动 HotERP，里面已经有一家家具厂的库存。
---

你需要 [Node.js](https://nodejs.org) 24，以及 [pnpm](https://pnpm.io) 10.15 或更高版本。只要不用 Docker 运行 HotERP，都请用 Node.js 24：HotERP 就是用这个版本测试的，平台的 Docker 镜像里也是它；用 22 时，大单据过账要更久。

```bash
git clone https://github.com/objectstack-ai/hoterp.git
cd hoterp
pnpm install
pnpm dev
```

打开 <http://localhost:4002/_console/>。开发服务器已经装入一家演示公司 *Maple Lane Furniture*，里面有两个月的库存、采购、销售和生产数据。请用其中一个人的账号登录，密码都是 `admin123`：

| 登录账号 | 岗位 | 可以试试 |
|---|---|---|
| `marcus.reyes@example.com` | 仓管员 | 打开**出入库单**，给调拨单 `SM-000047` 过账：会被拒绝，因为椅子还没有入库。先给入库单 `SM-000046` 过账，再给调拨单过账 |
| `dana.whitfield@example.com` | 库存主管 | 打开**盘点单**，录入盘到的数量，然后过账 |
| `owen.castellano@example.com` | 销售 | 打开**销售订单**，选择**草稿**列表，全部勾选后点**确认**。再到**待发货**里看看哪些已经晚了 |
| `hanna.brandt@example.com` | 生产计划 | 打开**生产建议**：有三张大办公桌要晚交。勾选它们和下面的三块桌面，再点**生产**。生成的草稿在**生产工单**里等你下达 |
| `tom.alder@example.com` | 车间 | 打开**待办工序**：`WO-000016` 有七个桌架已经喷好粉送回来了。打开其中的 *Assemble* 工序，点**报工**，在**合格**里填 7 |
| `ingrid.solberg@example.com` | 质量主管 | 打开**待检验**：排在最前的是一块刚裁好的办公桌面板。在它上面依次点**开始**、**填写**和**完成**，再到**扣留货物**里决定边上磕坏的那一块怎样处理。回到**待检验**，勾选胶水和拉手，点**验收**。在**供应商质量**里可以看到谁的货不合格。仓管员给入库单 `SM-000045` 过账后，其中的橡木板也会出现在**待检验**里。再到**已冻结的批次**里打开胶水 `CA-93`，点**批次去向**：有十张胡桃木办公桌用了它 |
| `greta.lindholm@example.com` | 采购 | 确认草稿 `PO-000014`，再在这张订单上点**收货**：收货单草稿等仓管员来处理 |
| `edith.varga@example.com` | 财务主管 | 打开**收款单**，选择**草稿**列表，给学校的那笔转账过账。再打开**供应商账单**，同样看**草稿**：螺丝的账单过不了账，要等采购在上面点**接受差异**。列表**待批准**里有涂胶压机的修理账单：点**批准**，再点**过账** |
| `priya.nair@example.com` | 基础资料管理员 | 打开**物料**，导入几个你自己的物料 |
| `admin@objectos.ai` | 服务器管理员 | 打开**系统设置**，给某个人分配岗位 |

演示公司的数据是英文的。界面使用你的浏览器的语言，也可以自己选：见[登录](/zh-Hans/docs/basics/signing-in#语言和主题)。

这个服务器只供试用和开发：它的密码是公开的。

HotERP 每到整点检查一次低库存。开发服务器只有在这样启动时才会检查：`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true pnpm dev`。
