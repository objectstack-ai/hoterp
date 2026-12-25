---
title: 更新
description: 把 HotERP 换成新版本，不丢失任何数据。
---

从第一个正式版开始，更新后数据会保留。在那之前没有人作这个保证，从一个预览版到下一个预览版也一样。

请在没有人使用 HotERP 的时候更新，它会停用几分钟。

1. 在[更新日志](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md)（英文）里查看新版本需要你做什么。如果你现在用的是第一个正式版之前的某次提交或预览版，请按其中 0.2.0 下面的步骤做：附件需要多做一步。
2. 做一次[备份](/zh/docs/run/backup)并检查：如果你有附件，`tar -tf backup-files.tar` 必须列出它们。
3. 在 HotERP 的目录里运行下面的命令，把 `v0.3.0-preview.1` 换成[发布页](https://github.com/objectstack-ai/hoterp/releases)上的新版本：

   ```bash
   git fetch --tags
   git checkout v0.3.0-preview.1
   docker compose up -d --build
   ```

4. 登录，看看**现有库存**和一两张单据。

⛔ 不要用 `main` 分支来管理公司的业务：那里正在开发下一个版本。

如果新版本不能正常使用，请用备份[恢复](/zh/docs/run/backup#恢复)到旧版本。⛔ 不要直接用旧版本打开已经被新版本改过的数据库。
