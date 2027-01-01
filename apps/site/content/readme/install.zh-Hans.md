---
title: 安装
description: 把 HotERP 装在自己的服务器上，用自己的 PostgreSQL，并随服务器自动启动。
---

HotERP 运行在你自己的服务器上，使用自己的 PostgreSQL，并随服务器自动启动。⚠️ 它目前还是预览版：可以安装、试用、熟悉，但在 HotERP 通过最终验收之前，公司的业务请继续放在现在的地方。

你需要一台带 systemd 的 Linux 服务器、4 GB 内存、5 GB 可用磁盘空间，以及管理员权限（`sudo`）。下面每一步都在 Ubuntu 24.04 上用 0.3.0 版试过；从建数据库到第一次登录的步骤，又用 0.4.0 在成本部分最后改动之前的代码走过一遍，只有用 systemd 启动没有再试。用其他 Linux 时，安装软件包的命令不同。⛔ 不要使用仓库里的 `Dockerfile` 和 `docker-compose.yml`：平台的预览版没有 Docker 镜像，这个版本用不了它们。

每次复制一段命令，并且一直用同一个终端窗口。有些网页终端只运行一段命令的第一行，遇到这种情况，请一行一行地复制。

### 1. PostgreSQL 和 Node.js

```bash
sudo apt update
sudo apt install -y git curl xz-utils openssl locales nano postgresql
sudo locale-gen en_US.UTF-8
sudo systemctl restart postgresql
```

Ubuntu 自带的 Node.js 太旧，所以 Node.js 24 从 [nodejs.org](https://nodejs.org) 下载。带 `sha256sum` 的那一行必须显示 `OK`：

```bash
cd /tmp
curl -fsSLO https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt
node_file=$(grep -o "node-v.*-linux-$(dpkg --print-architecture | sed s/amd64/x64/).tar.xz" SHASUMS256.txt)
curl -fsSLO "https://nodejs.org/dist/latest-v24.x/$node_file"
sha256sum --check --ignore-missing SHASUMS256.txt
```

```bash
sudo tar -xJf "$node_file" -C /usr/local --strip-components=1 --no-same-owner
sudo npm install -g pnpm@10
node -v   # 显示 v24 开头的版本号
```

### 2. 用户和空的数据库

HotERP 在服务器上有自己的用户 `hoterp`，主目录是 `/opt/hoterp`。PostgreSQL 直接认这个 Linux 用户，所以数据库没有需要你保管的密码。

```bash
sudo useradd --create-home --home-dir /opt/hoterp --shell /bin/bash hoterp
sudo -u postgres createuser hoterp
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp
```

### 3. HotERP

切换到这个用户：

```bash
sudo -iu hoterp
```

下载 HotERP。请把 `v0.4.0` 换成[发布页](https://github.com/objectstack-ai/hoterp/releases)上最新的版本：

```bash
git clone --branch v0.4.0 https://github.com/objectstack-ai/hoterp.git app
cd app
```

生成设置和密钥。⚠️ **请先看币种**：公司的币种如果不是人民币，把 `OS_LOCALIZATION_CURRENCY` 这一行的 `CNY` 换成你的币种，例如 `EUR` 或 `USD`。只要有人注册过，它就不能再改：成本、信用额度和所有账单的合计都按它计。之后也请保留这一行：HotERP 从这里读取币种。

```bash
(umask 077; cat > .env <<END
NODE_ENV=production
OS_DATABASE_URL=postgres://hoterp@localhost/hoterp?host=/var/run/postgresql
OS_AUTH_SECRET=$(openssl rand -hex 32)
OS_SECRET_KEY=$(openssl rand -hex 32)
OS_BASE_URL=http://localhost:4002
OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true
OS_LOCALIZATION_CURRENCY=CNY
END
)
```

- **密钥只生成一次**，并保管好 `.env` 文件。不要再次运行这条命令：新的密钥打不开已有数据库里加密保存的内容。
- **网址。** 大家只能在 `OS_BASE_URL` 写的网址登录。如果不用 `http://localhost:4002`，而是用别的网址，例如 `http://erp.example.lan:4002`，现在就用 `nano .env` 写进去。详见[网址和 HTTPS](/zh-Hans/docs/run/address)。
- **币种。** 这一行要一直保留在文件里。没有它，在管理员保存一个币种之前，公司就没有币种；以后换成别的代码，HotERP 会拒绝启动。
- **从空白开始。** 有 `NODE_ENV=production`，就不会装入演示公司。⚠️ 不要改它，也绝不要在这个目录里运行 `pnpm dev`：两者都会把演示公司装进你的数据库。

构建 HotERP，大约需要一分钟，然后回到你自己的用户。快结束时会显示 *Build complete*。它前面的警告，以及后面让你运行 `os deploy` 的提示，都是给开发者看的。

```bash
pnpm install --frozen-lockfile
pnpm build
```

```bash
exit
```

### 4. 随服务器启动

⚠️ **服务器能从互联网访问吗？请先关闭 4002 端口**，在云服务商或服务器的防火墙上设置。从这一步开始，谁能连到这个端口，HotERP 就会回应谁，而且不加密；第一个注册的人就拥有这套系统。做完这一步，请设置 [HTTPS](/zh-Hans/docs/run/address#https)，然后立即用 `https://` 网址注册。

```bash
sudo tee /etc/systemd/system/hoterp.service > /dev/null <<'END'
[Unit]
Description=HotERP
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=hoterp
WorkingDirectory=/opt/hoterp/app
ExecStart=/opt/hoterp/app/node_modules/.bin/objectstack start -p 4002
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
END
sudo systemctl daemon-reload
sudo systemctl enable --now hoterp
```

服务器重启之后，或者 HotERP 因为任何原因退出之后，它都会自动重新启动。大约半分钟后，下面的命令会返回 `"status":"ready"`：

```bash
curl http://localhost:4002/api/v1/ready
```

然后在你的网址后面加上 `/_console/` 打开，例如 <http://localhost:4002/_console/>。如果打不开，见[出问题时](/zh-Hans/docs/run/trouble)。

- **从第一天起就备份。** [备份和恢复](/zh-Hans/docs/run/backup)里有每晚自动备份的设置方法。
- **换成新版本**的做法见[更新](/zh-Hans/docs/run/update)。新版本需要你做什么，写在[更新日志](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md)里（英文）。
- **使用多台服务器。** 可以让几台服务器使用同一个数据库。它们的时钟相差不能超过 60 秒，最好每台都用 NTP 对时：货物的成本是根据每次过账的时间计算的。同一时间只由其中一台计算成本；这台停止后，最多约一刻钟后由另一台接着算。

### 5. 给任何单据过账之前

1. **马上注册**，点**创建所有者账户**。第一个注册的人拥有这套系统，但还没有任何 HotERP 岗位。注册时要填的组织名称，就是你的公司。
2. **给自己分配岗位。** 注册之后你就在**系统设置**里；以后从工作台首页的**全部应用**进入。在**访问与共享 › 岗位**里打开 **HotERP 管理员**，选择**成员**标签页，点**添加成员**，勾选你的名字，再点**添加**。
3. **让同事加入。** 在**用户与组织 › 用户**里，为每位同事点一次**创建用户**。密码留空：HotERP 会生成一个，并且只显示一次。然后像上面那样，在**岗位**里给他们分配岗位，例如**仓管员**。
4. **设置公司的时区**，位置在**系统设置**的**公司设置 › 语言与区域**：填写完整的名称，例如 `Asia/Shanghai`，再点**保存更改**。如果服务器上设置了环境变量 `OS_LOCALIZATION_TIMEZONE`，时区就以它为准，那个页面上也不能再选择时区。同一页上还能看到币种。币种不对？不要给任何单据过账，请[从头再来](/zh-Hans/docs/run/trouble#从头再来)。
5. **导入库存。** [告别电子表格](/zh-Hans/docs/setup/start)会带你从手里的表格，走到第一个正常工作日。
