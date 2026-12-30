---
title: 出问题时
description: HotERP 启动不了、大家都登录不了，或者没有进行低库存检查时，先看什么。
---

先在服务器上运行这几条命令：

```bash
systemctl status hoterp postgresql --no-pager    # 两个都是 active 吗？
sudo journalctl -u hoterp -n 100 --no-pager      # HotERP 最后输出了什么？
curl http://localhost:4002/api/v1/ready
```

HotERP 和它的数据库都正常时，最后一条命令会返回 `"status":"ready"`。启动之后大约要等半分钟。

| 你看到的情况 | 怎么办 |
|---|---|
| 页面能打开，但所有人都登录不了 | 大家用的网址不是 HotERP 知道的那个。见[网址和 HTTPS](/zh-Hans/docs/run/address)。 |
| 只有一个人登录不了 | 在**系统设置**的**用户**里，看这个人是不是被封禁了。如果没有，请设置新密码。 |
| 有人登录了，却做不了自己的工作 | 这个人还没有岗位。见[各岗位能做什么](/zh-Hans/docs/setup/roles)。 |
| HotERP 打不开，日志里反复出现 `Port 4002 is already in use` | 别的程序占用了这个端口，或者有人手动又启动了一次 HotERP。用 `sudo ss -ltnp` 可以看到是哪个程序。停掉它，HotERP 就会自己启动。 |
| HotERP 打不开，日志里有 `Refusing to start: the home currency` | `/opt/hoterp/app/.env` 里的 `OS_LOCALIZATION_CURRENCY` 被改过。请改回原来的币种，日志里写着是哪一个。 |
| 最后一条命令返回 *Data driver unavailable* | PostgreSQL 停了：运行 `sudo systemctl restart postgresql`。HotERP 会自己重新连上它。 |
| HotERP 停了半分钟，又自己恢复 | 它退出过，服务器又把它启动了。请看日志里启动之前的内容，并告诉我们。 |
| 应该是低库存的物料，却没有显示 | 见[如果没有进行检查](/zh-Hans/docs/stock/low#如果没有进行检查)。 |
| 出入库单的日期差一天，或者盘点单不能过账 | 时区不对。请在**系统设置**的**公司设置 › 语言与区域**里选择时区。如果那里不能选择，说明服务器上设置了 `OS_LOCALIZATION_TIMEZONE`：请在 `/opt/hoterp/app/.env` 里改正或者删掉这一行，然后运行 `sudo systemctl restart hoterp`。 |
| 图片和附件不见了 | 它们存放在 `/opt/hoterp/app/.objectstack/data/uploads`。这个文件夹被删除了，或者 HotERP 重新安装过。请从[备份](/zh-Hans/docs/run/backup)里恢复。 |
| 几百行的单据**过账**时，提示 *…用时过长，已被停止* | 服务器太忙，超过了每个按钮的 30 秒时限。单据没有过账，再点一次即可：见[过账](/zh-Hans/docs/stock/movements#过账)。如果经常这样，请在 `/opt/hoterp/app/.env` 里加上 `OS_SANDBOX_WALL_CEILING_MS=120000`，然后运行 `sudo systemctl restart hoterp`，每个按钮就有两分钟。这样一来，如果别人正在处理同一条记录，等待答复的时间也可能长达两分钟。 |

## 从头再来

换成空的数据库，例如币种不对的时候。这时要先在 `/opt/hoterp/app/.env` 的 `OS_LOCALIZATION_CURRENCY` 这一行写上正确的币种。⚠️ 这会永久删除录入的所有内容：

```bash
sudo systemctl stop hoterp
sudo -u postgres dropdb hoterp
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp
sudo rm -rf /opt/hoterp/app/.objectstack/data/uploads
sudo systemctl start hoterp
```

然后像[安装](/zh-Hans/docs/install)里那样，马上重新注册：第一个注册的人拥有这套系统。

## 向我们求助

如果还是不行，请到 GitHub 上提交一个 [issue](https://github.com/objectstack-ai/hoterp/issues)，附上日志里的相关内容。请先删掉其中的姓名、地址和密码。
