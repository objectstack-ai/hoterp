---
title: 安装
description: 用 Docker 和 PostgreSQL，为你的公司运行 HotERP。
---

⚠️ 第一个版本发布之前，HotERP 只供评估：`main` 里是正在开发的内容，从一次提交更新到下一次提交，没有人保证你的数据还在。

⚠️ **现在请不要安装：下面的命令会停在 `docker compose up` 这一步。** 目前 `main` 使用的是平台的开发版，它没有 Docker 镜像。等平台的下一个正式版发布后，就又能用 Docker 安装。在那之前，请从源码启动 HotERP，做法见[试用演示公司](/zh-Hans/docs/try)。用 `OS_DATABASE_URL=postgres://… pnpm dev` 启动时，数据保存在你自己的 PostgreSQL 里。

你需要 Docker。先下载 HotERP，生成密钥，再连同它自带的 PostgreSQL 一起启动。

```bash
git clone https://github.com/objectstack-ai/hoterp.git
cd hoterp
(umask 077; printf 'POSTGRES_PASSWORD=%s\nOS_AUTH_SECRET=%s\nOS_SECRET_KEY=%s\n' \
  "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
docker compose up -d      # http://localhost:8080/_console/
```

- **密钥只生成一次**，并保管好 `.env` 文件。不要再次运行生成它的命令：新的密钥打不开已有的数据库。
- **使用其他网址。** 如果大家要用别的网址打开 HotERP，请把它写进 `.env`，再运行一次 `docker compose up -d`，例如 `OS_BASE_URL=http://erp.example.lan:8080`。不写的话，只能在 `http://localhost:8080` 登录。
- **从空白开始。** 你自己安装的 HotERP 里没有演示公司。镜像设置了 `NODE_ENV=production`，请不要改：换成任何别的值，都会把演示公司装进空的数据库。
- **使用多台服务器。** 可以让几台服务器使用同一个数据库。它们的时钟相差不能超过 60 秒，最好每台都用 NTP 对时：货物的成本是根据每次过账的时间计算的。
- **备份和更新。** 请每天[备份](/zh-Hans/docs/run/backup)，每次[更新](/zh-Hans/docs/run/update)之前也要备份。新版本需要你做什么，写在[更新日志](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md)里（英文）。⚠️ `docker compose down -v` 会删除所有数据。

然后，在给任何单据过账之前：

1. **马上注册。** 第一个注册的人拥有这套系统，但还没有任何 HotERP 岗位。
2. **给自己分配岗位。** 在工作台首页点**全部应用**，打开**系统设置**。在**访问与共享 › 岗位**里打开 **HotERP 管理员**，选择**成员**标签页，点**添加成员**，勾选你的名字，再点**添加**。
3. **让同事加入。** 在**用户与组织 › 用户**里，为每位同事点一次**创建用户**。密码留空：HotERP 会生成一个，并且只显示一次。然后像上面那样，在**岗位**里给他们分配岗位，例如**仓管员**。
4. **设置公司的时区和币种**，位置在**系统设置**的**公司设置 › 语言与区域**。⚠️ 币种以后不能再改：成本、信用额度和所有账单的合计都按它计。选错了，就只能用一个空的安装重新开始。如果服务器上设置了环境变量 `OS_LOCALIZATION_TIMEZONE`，时区就以它为准，那个页面上也不能再选择时区。币种也可以用环境变量 `OS_LOCALIZATION_CURRENCY` 设置。用了就请一直保留它：去掉以后，每十分钟一次的成本计算会停下来，也没有提示。
5. **导入库存。** [告别电子表格](/zh-Hans/docs/setup/start)会带你从手里的表格，走到第一个正常工作日。
