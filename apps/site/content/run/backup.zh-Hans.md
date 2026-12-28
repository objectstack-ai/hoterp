---
title: 备份和恢复
description: 一个文件夹包含全部数据：怎样每晚自动生成，以及怎样用它恢复。
---

⚠️ 在通过最终验收之前，HotERP 是预览版。本页的步骤用 0.3.0 版试过，安装方式见[安装](/zh-Hans/docs/install)。

一份备份是一个文件夹，里面有四个文件：

| 文件 | 内容 |
|---|---|
| `database.dump` | 数据库：你录入的全部内容 |
| `files.tar.gz` | 附件和图片 |
| `env` | HotERP 的设置和密钥。没有它们，备份就不能完整使用 |
| `version.txt` | 生成备份的 HotERP 是哪个版本 |

## 备份

安装之后做一次下面的设置。第一条命令写入一个小程序，它在 HotERP 运行的同时做备份，然后删除 14 天以前的备份：

```bash
sudo tee /usr/local/bin/hoterp-backup > /dev/null <<'END'
#!/bin/bash
set -euo pipefail   # 有内容写入失败时，以错误结束，也不删除旧备份
umask 077           # 文件里有你的数据和密钥：只有用户 hoterp 能读取
cd /opt/hoterp/app
to=/opt/hoterp/backup/$(date +%F-%H%M%S)
rm -rf /opt/hoterp/backup/*.part   # 清理没有完成的备份
mkdir -p "$to.part" .objectstack/data/uploads
git rev-parse HEAD > "$to.part/version.txt"
cp .env "$to.part/env"
pg_dump --format=custom --file="$to.part/database.dump" hoterp
tar -czf "$to.part/files.tar.gz" -C .objectstack/data uploads || [ $? -eq 1 ]   # 1：期间有文件增加或删除，没有影响
mv "$to.part" "$to"
find /opt/hoterp/backup -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -rf {} +
echo "Backup written: $to"
END
sudo chmod 755 /usr/local/bin/hoterp-backup
```

下面的命令让它每天夜里三点半（服务器的时间）自动运行：

```bash
sudo tee /etc/systemd/system/hoterp-backup.service > /dev/null <<'END'
[Unit]
Description=Backup of HotERP

[Service]
Type=oneshot
User=hoterp
ExecStart=/usr/local/bin/hoterp-backup
END
sudo tee /etc/systemd/system/hoterp-backup.timer > /dev/null <<'END'
[Unit]
Description=Backup of HotERP every night

[Timer]
OnCalendar=*-*-* 03:30
Persistent=true

[Install]
WantedBy=timers.target
END
sudo systemctl daemon-reload
sudo systemctl enable --now hoterp-backup.timer
```

现在就做第一份备份，并看一看：

```bash
sudo systemctl start hoterp-backup
sudo journalctl -u hoterp-backup -n 5 --no-pager   # Backup written: /opt/hoterp/backup/…
sudo ls -lR /opt/hoterp/backup
```

- **每天把这些文件夹复制到另一台机器上。** 放在同一块硬盘上，硬盘坏了，备份也就没了。副本要放在只有你能读取的地方：里面有你的数据和密钥。在那里每个月留一份，保存得更久：数据丢失后 14 天都没人发现的话，这台服务器上的每份备份都已经缺了这些数据。这些文件夹只有 `hoterp` 和管理员能读取，所以用下面的命令，把一个文件夹发送到另一台机器上你的主目录：

  ```bash
  sudo tar -C /opt/hoterp/backup -cf - 2026-12-28-033000 | ssh you@other-machine 'umask 077; tar -xf -'   # 换成你的文件夹和机器
  ```

- **经常看看昨晚的备份在不在。** 名字以 `.part` 结尾的，是没有完成的备份；`sudo journalctl -u hoterp-backup` 会显示原因。
- **先试着恢复一次**，在另一台机器上做，然后才能放心依靠它。

## 恢复

在新机器上，先做[安装](/zh-Hans/docs/install)的第 1 步和第 2 步：PostgreSQL、Node.js、用户和空的数据库。新机器的 PostgreSQL 必须和原来的版本相同，或者更新。不要生成新的密钥。然后把备份的文件夹复制到新机器上，例如放进你自己用户的主目录，再把它交给 HotERP，放在 `/opt/hoterp/restore`：

```bash
sudo mv ~/2026-12-28-033000 /opt/hoterp/restore   # 换成你的文件夹名
sudo chown -R hoterp: /opt/hoterp/restore
sudo -iu hoterp
```

下载生成备份的那个版本的 HotERP。先恢复，以后再更新：

```bash
git clone https://github.com/objectstack-ai/hoterp.git app
cd app
git checkout "$(cat ~/restore/version.txt)"
```

放回设置、数据和文件，然后构建：

```bash
(umask 077; cp ~/restore/env .env)
pg_restore --no-owner --exit-on-error --single-transaction --dbname=hoterp ~/restore/database.dump
mkdir -p .objectstack/data
tar -xzf ~/restore/files.tar.gz -C .objectstack/data
pnpm install --frozen-lockfile
pnpm build
```

```bash
exit
```

如果新机器用别的网址，请在 `.env` 里[修改](/zh-Hans/docs/run/address#网址)。然后做[安装](/zh-Hans/docs/install)的第 4 步，用原来的密码登录，看看**现有库存**、一两张单据和一张图片。新机器上也要设置备份，并删除 `/opt/hoterp/restore`。

⚠️ **如果只是试着恢复**，这个副本会像原来的系统一样工作：它会运行后台任务；如果原来的系统能发邮件，它也会发。看够了就停掉它：`sudo systemctl disable --now hoterp`。

### 在同一台机器上退回

这会丢掉备份之后录入的所有内容。例如更新出了问题时：

```bash
sudo systemctl stop hoterp
sudo ls /opt/hoterp/backup   # 选一个
```

```bash
sudo rm -rf /opt/hoterp/restore
sudo cp -a /opt/hoterp/backup/2026-12-28-033000 /opt/hoterp/restore &&   # 换成你的文件夹名
sudo -u hoterp pg_restore --file=/dev/null /opt/hoterp/restore/database.dump &&   # 能读取吗？
sudo -u postgres dropdb hoterp &&   # ⚠️ 删除 HotERP 的数据库
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp &&
sudo -iu hoterp
```

其中一行出错时，它后面的几行不会运行。请先解决原因，例如文件夹名写错了，再继续。全部成功时，命令提示符以 `hoterp@` 开头：

```bash
cd app
mv .objectstack/data/uploads ".objectstack/data/uploads-$(date +%F-%H%M%S)"
git checkout "$(cat ~/restore/version.txt)"
```

接着做上面“放回设置、数据和文件，然后构建”那一步，运行 `exit` 之后启动 HotERP：`sudo systemctl start hoterp`。确认内容都回来之后，删除 `/opt/hoterp/restore`，以及 `/opt/hoterp/app/.objectstack/data` 里的 `uploads-…` 文件夹。
