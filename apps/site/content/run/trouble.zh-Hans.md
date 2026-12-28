---
title: 出问题时
description: HotERP 启动不了、大家都登录不了，或者没有进行低库存检查时，先看什么。
---

⚠️ **预览版不适用。** 预览版只供试用，用 `pnpm dev` 启动，做法见[试用演示公司](/zh-Hans/docs/try)。本页的步骤用于 Docker 安装，以后的版本才会提供。

先在 HotERP 的目录里运行这几条命令：

```bash
docker compose ps                  # app 和 db 在运行吗？
docker compose logs --tail 100 app # HotERP 最后输出了什么？
curl http://localhost:8080/api/v1/ready
```

HotERP 和它的数据库都正常时，最后一条命令会返回 `"status":"ready"`。

| 你看到的情况 | 怎么办 |
|---|---|
| 页面能打开，但所有人都登录不了 | 大家用的网址不是 HotERP 知道的那个。见[网址和 HTTPS](/zh-Hans/docs/run/address)。 |
| 只有一个人登录不了 | 在**系统设置**的**用户**里，看这个人是不是被封禁了。如果没有，请设置新密码。 |
| 有人登录了，却做不了自己的工作 | 这个人还没有岗位。见[各岗位能做什么](/zh-Hans/docs/setup/roles)。 |
| 重新安装之后，数据库拒绝密码 | `.env` 重新生成过，里面的密钥与数据库对不上了。请放回原来的 `.env`。 |
| 应该是低库存的物料，却没有显示 | 见[如果没有进行检查](/zh-Hans/docs/stock/low#如果没有进行检查)。 |
| 出入库单的日期差一天，或者盘点单不能过账 | 时区不对。请在**系统设置**的**公司设置 › 语言与区域**里选择时区。如果那里不能选择，说明服务器上设置了 `OS_LOCALIZATION_TIMEZONE`：请在服务器上改正或者删掉它，然后运行 `docker compose up -d`。 |
| 更新之后，图片和附件不见了 | 它们原来存在容器里面。请从[备份](/zh-Hans/docs/run/backup)里恢复。 |
| 几百行的单据**过账**时，提示 *timed out* | 服务器太忙，超过了每个按钮的 30 秒时限。单据没有过账，再点一次即可：见[过账](/zh-Hans/docs/stock/movements#过账)。如果经常这样，请在 `.env` 里加上 `OS_SANDBOX_WALL_CEILING_MS=120000`，然后运行 `docker compose up -d`，每个按钮就有两分钟。这样一来，如果别人正在处理同一条记录，等待答复的时间也可能长达两分钟。 |

⚠️ 不要为了从头再来而运行 `docker compose down -v`：它会删除所有数据。

如果还是不行，请到 GitHub 上提交一个 [issue](https://github.com/objectstack-ai/hoterp/issues)，附上日志里的相关内容。请先删掉其中的姓名、地址和密码。
