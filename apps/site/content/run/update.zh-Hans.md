---
title: 更新
description: 把 HotERP 换成新版本，不丢失任何数据。
---

⚠️ 在通过最终验收之前，HotERP 是预览版，没有人保证更新后数据还在。本页的步骤用于按[安装](/zh-Hans/docs/install)装好的系统。我们从 0.3.0 版更新到之后正在开发的版本试过：更新后，HotERP 每张表的每一行都和原来相同。

**从 0.3.0 之前的版本更新。** 请不要更新到 0.3.0，等下一个版本。如果 `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` 是 `true`，0.3.0 的一个后台任务会把以前的收货明细和发货明细的物料和单位，改成同一订单里另一行的，草稿和已过账的单据都会改。以前已过账的库存和账单仍然是对的，但单位错了的草稿，过账后数量也会错。如果你已经更新，请保留更新前的备份。如果更新后这项设置从来不是 `true`，请保持关闭，等下一个版本。如果曾经是，现在关闭也不能修复：更新前留下的草稿，过账之前请把每一行与随货单据核对，选择正确的单位并保存。保存时物料也会改正。新安装的 0.3.0 没有这个问题。

**更新到带货物成本的版本。** 如果你用公司本币以外的货币采购，请先在**财务 › 设置 › 汇率**里录入它的汇率：今天的，以及以前的采购订单确认那几天的。从那个版本开始，没有汇率时这类订单不能**确认**；以前收到的货物按订单首次确认那天的汇率计算成本，那天没有汇率时，用之后最早的一个。

如果有些物料的发货量会超过订单，更新后请马上在这些物料上填写**发货允许超出订单**。原来的**允许超出订单**对发货也有效，从那个版本起改名为**收货允许超出订单**，只管收货；新的比例一开始是 0。物料很多时，可以用[物料导入](/zh-Hans/docs/setup/import)一次填好。

请在没有人使用 HotERP 的时候更新，它会停用几分钟。

1. 在[更新日志](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md)（英文）里查看新版本需要你做什么。
2. 停止 HotERP，做一次备份。这要用到[备份和恢复](/zh-Hans/docs/run/backup)里的小程序，还没有设置的话，请先设置。最后一条命令必须显示 *Backup written*，时间是刚才：

   ```bash
   sudo systemctl stop hoterp
   sudo systemctl start hoterp-backup
   sudo journalctl -u hoterp-backup -n 5 --no-pager
   ```

3. 切换到 HotERP 的用户：

   ```bash
   sudo -iu hoterp
   ```

4. 下载并构建新版本，把 `vX.Y.Z` 换成[发布页](https://github.com/objectstack-ai/hoterp/releases)上的版本：

   ```bash
   cd app
   git fetch --tags
   git checkout vX.Y.Z
   pnpm install --frozen-lockfile
   pnpm build
   ```

   快结束时会显示 *Build complete*。如果没有，不要启动新版本，请按下面的说明退回旧版本。
5. 启动：

   ```bash
   exit
   ```

   ```bash
   sudo systemctl start hoterp
   ```

6. 大约半分钟后登录，看看**现有库存**和一两张单据。

⛔ 不要用 `main` 分支来管理公司的业务：那里正在开发下一个版本。

如果新版本不能正常使用，请用备份退回旧版本：见[在同一台机器上退回](/zh-Hans/docs/run/backup#在同一台机器上退回)。⛔ 不要直接用旧版本打开已经被新版本改过的数据库。
