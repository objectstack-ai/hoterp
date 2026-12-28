---
title: 更新
description: 把 HotERP 换成新版本，不丢失任何数据。
---

⚠️ 在通过最终验收之前，HotERP 是预览版，没有人保证更新后数据还在。本页的步骤用于按[安装](/zh-Hans/docs/install)装好的系统。我们从 0.3.0 版更新到之后正在开发的版本试过：更新后，HotERP 每张表的每一行都和原来相同。

**更新到带账单和收付款的版本。** 更新之前，请先在**系统设置 › 公司设置 › 语言与区域**里查看币种。从那个版本开始，币种选定后就不能再改，因为账单的金额都用它记录。如果那里的币种不是你公司的本币，请先在旧版本里改正。如果还没有选择币种，请在更新之后、开第一张账单之前选择。

**更新到带货物成本的版本。** 如果你用公司本币以外的货币采购，请先在**财务 › 汇率**里录入它的汇率：今天的，以及以前的采购订单确认那几天的。从那个版本开始，没有汇率时这类订单不能**确认**；以前收到的货物按订单首次确认那天的汇率计算成本，那天没有汇率时，用之后最早的一个。

请在没有人使用 HotERP 的时候更新，它会停用几分钟。

1. 在[更新日志](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md)（英文）里查看新版本需要你做什么。
2. 停止 HotERP，做一次[备份](/zh-Hans/docs/run/backup)。最后一条命令必须显示 *Backup written*，时间是刚才：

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

   最后会显示 *Build complete*。如果没有，不要启动新版本，请按下面的说明退回旧版本。
5. 启动：

   ```bash
   exit
   ```

   ```bash
   sudo systemctl start hoterp
   ```

6. 大约半分钟后登录，看看**现有库存**和一两张单据。

更新到带账单的版本之前已经发货或收货的数量，大约在更新后十分钟出现在**待开账单**里。

⛔ 不要用 `main` 分支来管理公司的业务：那里正在开发下一个版本。

如果新版本不能正常使用，请用备份退回旧版本：见[在同一台机器上退回](/zh-Hans/docs/run/backup#在同一台机器上退回)。⛔ 不要直接用旧版本打开已经被新版本改过的数据库。
