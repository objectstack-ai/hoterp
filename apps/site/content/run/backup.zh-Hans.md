---
title: 备份和恢复
description: 三个文件包含全部数据：怎样生成，以及怎样用它们恢复。
---

⚠️ **预览版不适用。** 预览版只供试用，用 `pnpm dev` 启动，做法见[试用演示公司](/zh-Hans/docs/try)。本页的步骤用于 Docker 安装，以后的版本才会提供。

一份备份是三个文件，再加上 `.env` 的副本。`.env` 里的密钥与数据是一套的：没有它，备份就不能完整使用。

## 备份

在 HotERP 的目录里运行，HotERP 不用停下来。如果某个文件写入失败，上一次的那个文件会保持原样。遇到这种情况，请把整段命令重新运行一次，让三个文件都是同一天的。

```bash
(
  umask 077 # 这些文件里有你的数据和密码的哈希值：只有你自己能读取
  set -e    # 有文件写入失败时，以错误结束
  docker compose exec -T db pg_dump -U objectstack hoterp > backup.new
  mv backup.new backup.sql
  git rev-parse HEAD > backup-version.txt
  docker compose exec -T app sh -c 'mkdir -p .objectstack/data/uploads && tar -cC .objectstack/data uploads' > backup.new
  mv backup.new backup-files.tar
)
```

| 文件 | 内容 |
|---|---|
| `backup.sql` | 数据库：你录入的全部内容 |
| `backup-files.tar` | 附件和图片 |
| `backup-version.txt` | 生成备份的 HotERP 是哪个版本 |

- **把这些文件和 `.env` 复制到另一台机器上。** 放在同一块硬盘上，硬盘坏了，备份也就没了。
- **每天备份**，最好自动进行，并且不要只留最近一份：每次运行都会覆盖这些文件。每晚自动运行的程序，可以从退出码知道三个文件是不是都写好了；请让它在没有写好时通知你。
- **先试着恢复一次**，在另一台机器上做，然后才能放心依靠它。

## 恢复

在新机器上克隆 HotERP，把原来的 `.env` 和那三个文件放进它的目录。不要生成新的密钥。数据库必须是空的。⚠️ 如果 HotERP 已经在这里运行过，要先运行 `docker compose down -v`，它会删除已有的数据。

请用生成备份的那个版本来恢复，之后再更新。如果没有 `backup-files.tar`，就去掉它那一行。

```bash
git checkout "$(cat backup-version.txt)"
docker compose up -d --wait db
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U objectstack hoterp < backup.sql
docker compose up -d --build
docker compose exec -T app sh -c 'mkdir -p .objectstack/data && tar -xC .objectstack/data' < backup-files.tar
```
