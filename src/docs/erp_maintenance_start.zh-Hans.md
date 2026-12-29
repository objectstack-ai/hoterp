---
title: 录入第一批设备
description: 怎样导入设备和现有的维护日程，以及之后大家在 HotERP 里能看到什么。
order: 1
---

# 录入第一批设备

你的设备和维护日期，很可能记在一张电子表格里。设备主管可以把它们导入：设备组、设备、每项定期工作的计划，以及每次要做什么、用什么。之后 HotERP 会自动生成工单。

如果只有几台设备，直接在**设备维护 › 设备**和**维护计划**里录入就行。

## 导入之前

- **先给大家分配岗位**：做维护工作的人是“技术员”，安排维护的人是“设备主管”。每个人都要有账号，因为文件里用邮箱地址来指明人员：见[给同事开通账号](./erp_setup_roles.md#给同事开通账号)。
- **录入备件**：要写进文件的备件，例如滤芯和皮带，先作为物料录入：见[从表格导入](./erp_setup_import.md)。
- **阅读那一页的[导入的步骤](./erp_setup_import.md#导入的步骤)**：导入的方法相同。列名要与这一页完全一致，在中文界面里也用英文。日期按“年-月-日”书写，例如 `2027-03-31`；[小数用点](./erp_setup_import.md#逗号作小数点)。

**请按这个顺序导入**，因为后面的要用到前面的：设备组、设备、计划、步骤和备件，最后再导入一次计划。

## 设备组

在**设备组**里导入。也可以不用设备组。

```csv
Name
Saws
Vehicles
```

## 设备

在**设备**里导入。

```csv
Code,Name,Group,Place,Maintained By,Maker,Model,Serial Number,Bought On,Supplier,Under Warranty Until,Unit of the Meter,Note,Active
SAW-1,Panel Saw,Saws,Hall 2,keeper@example.com,,,,2024-05-02,,2027-05-01,,,yes
VAN-1,Delivery Van,Vehicles,Yard,keeper@example.com,,,,,,,kilometre,,yes
```

- **Code**（编码）由你来定，例如铭牌上的编号。请用大写：HotERP 会这样保存。
- **Maintained By**（维护负责人）写邮箱地址，有人报障时会通知这个人。不能留空。
- **Supplier**（供应商）写已有供应商的编码。
- **Unit of the Meter**（表计单位）用于需要读表的设备，例如 *hour*（小时）或 *kilometre*（千米）。见[表计和按运行量的计划](./erp_maintenance_meters.md)。
- 编码已经存在的行，会修改那台设备。

## 维护计划

在**维护计划**里导入。每台设备上的每项定期工作占一行：叉车的年度检验是一个计划，更换电池是另一个。

```csv
Machine,Name,Every,Unit of Time,Counted From,First Due On,Make the Job Days Before,Or Every Run Of,First Due at the Run,Make the Job at Less Run,Technician,Certificate Required,Instructions,Active
SAW-1,Change the Blade,2,Months,When It Was Done,2027-01-15,3,,,,,no,,no
VAN-1,Yearly Inspection of the Van,1,Years,Fixed Dates,2027-03-31,14,,,,,yes,Book it with the garage.,no
VAN-1,Oil Change of the Van,1,Years,When It Was Done,2027-06-30,14,10000,40000,500,,no,,no
```

- **First Due On**（首次到期日）写你日程表里的下一个日期。上次什么时候做的，不用填写。日期已经过去也可以：它的工单一生成就是逾期的。
- **Unit of Time**（时间单位）写 `Days`（天）、`Weeks`（周）、`Months`（个月）或 `Years`（年）。
- **Counted From**（周期起算）：检验晚做了日期也不变的，写 `Fixed Dates`（固定日期）；其他的都写 `When It Was Done`（完成日期）。
- **Or Every Run Of**（或每运行）用于按表计计算的工作，以表计单位计。只要表计还没有读数，**First Due at the Run**（首次到期运行量）就不能留空，而每台设备开始时都没有读数。只按表计计算的工作，请把 **Every**、**Unit of Time** 和 **First Due On** 留空。
- **Technician**（技术员）写邮箱地址。留空时，分配给设备的维护负责人。
- ⚠ **Active（启用）暂时写 `no`。** 启用的计划到了时间，会在下一次检查时（每小时的第 15 分钟）生成工单，而工单带上的是计划当时的步骤和备件。之后再导入的步骤，只会出现在以后的工单里。
- **系统按设备和名称查找计划。** 再次导入这个文件，会修改里面的计划，不会多出一份。

## 计划的步骤和备件

先打开[步骤列表](/_console/apps/app.objectstack.hoterp/erp_maintenance_plan_step)，再打开[备件列表](/_console/apps/app.objectstack.hoterp/erp_maintenance_plan_part)，分别在那里导入。步骤按文件里各行的顺序排列。

```csv
Plan,What to Do or Check
Change the Blade,Pull the plug
Change the Blade,Check the riving knife
Yearly Inspection of the Van,Brakes and lights
```

```csv
Plan,Item,Quantity,Unit
Change the Blade,BLADE-300,1,piece
```

- **Plan**（计划）写计划的名称。⚠ 如果两台设备有同名的计划，这一行会被拒绝，提示**匹配到多条记录**。有两种办法：在导入步骤和备件之前，给每个计划不同的名称，例如 *Inspection SAW-1*；或者不写名称，改写计划的 ID。打开计划时，网址的最后一段就是它的 ID。
- **Item**（物料）写物料的编码。**Unit**（单位）可以留空，这时数量按物料的基本单位计算。
- ⚠ **步骤和备件没有编码，所以同一个文件导入两次，内容就会多出一份。** 请只重新导入被拒绝的行。

## 启用计划

先抽查两三个计划。然后把计划文件里的 **Active** 改成 `yes`，再导入一次。到下一次检查时（每小时的第 15 分钟），HotERP 会为已到时间的计划生成工单，并通知技术员。**近期维护**显示接下来的。

有计划按表计计算的设备，请每台[登记一次读数](./erp_maintenance_meters.md#登记读数)：没有读数，这些计划就不会生成工单。

## 大家会看到什么

技术员和设备主管在电脑上打开 HotERP 时，首先看到**设备维护 › 概览**。在手机上，它在菜单里。

| **设备维护**里的菜单 | 显示什么 |
|---|---|
| 概览 | 有几台设备停机、几张维修没有完成、几张工单逾期，以及几个表计 30 天没有人读。点数字，就能看到是哪些。一张工单可能同时算在其中两个数字里。 |
| 维护工单 | 打开时是**我的维护工单**：分配给你、还没有完成的工单：先是停机设备的，单独列在一个标题下，然后是逾期的，再按计划日期排列。 |
| 维护工单的视图**日历** | 按**计划日期**显示工单，可以看所有人的，也可以只看一个人的。在手机上请选择**日**，因为按月显示时写不下文字。 |
| 维护计划 | 打开时是**近期维护**：按下次到期日排列的计划，还没有生成工单的也在里面。 |
| 设备 | 全部设备。设备的页面上写着从什么时候开始停机、保修到哪天、由谁保修，以及还有什么没有完成。旁边是它的计划、以前的工单、停机记录、读数和备件。 |

**报表的期间可以只填一个日期。** 只填结束日期，就计算到那天为止的全部；只填开始日期，就计算从那天起的全部。不填期间，报表就计算全部。

| **报表**下的报表 | 计算什么 |
|---|---|
| 各设备的维护工作 | 已完成的工单和工时。 |
| 各设备的外协费用 | 外面的公司收了多少钱，只有设备主管能看到。公司来过之后才取消的工单也计算在内。填写期间时，只计算期间内完成的工单。 |
| 领用的备件、退回的备件 | 每台设备用了什么，以及哪些没有用掉、退了回来。 |
| 各工单领用的备件、各工单退回的备件 | 按每张工单显示同样的内容，最新的在前。填写期间时，以出入库单的日期为准。 |

## 打印出来

在工单上点**打印工单**。纸上有设备及其编码和位置、步骤、备件，还有用来填写的空行：什么时候完成、工时、做了什么，以及签名。之后由人用**完成**录入系统。需要证书时，纸上会写明。每一页都有工单号。外协费用从不打印出来。

公司的名称和地址，由管理员在打印页的第一段文字里填写一次。

## 使用 AI 助手

[已连接的助手](./erp_basics_agents.md)能读取你有权查看的内容，并能找到维护的三个按钮：**报障**、**开始**和**完成**。它不能替你点：请自己在 HotERP 里点。其他按钮它找不到。
