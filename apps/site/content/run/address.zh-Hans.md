---
title: 网址和 HTTPS
description: 给 HotERP 一个在公司网络或互联网上使用的网址，并加密连接。
---

⚠️ **预览版不适用。** 预览版只供试用，用 `pnpm dev` 启动，做法见[试用演示公司](/zh-Hans/docs/try)。本页的步骤用于 Docker 安装，以后的版本才会提供。

安装之后，HotERP 的网址是 `http://localhost:8080`，只能在服务器本机上使用。别人能不能用，取决于两件事：HotERP 知道的网址，以及连接方式。

## 网址

大家只能在 HotERP 知道的那个网址登录。用别的网址能打开页面，但登录会失败。

把网址写进 `.env`，末尾不要加斜杠，然后重新启动 HotERP：

```bash
echo 'OS_BASE_URL=http://erp.example.lan:8080' >> .env
docker compose up -d
```

以后要更换时，修改 `.env` 里的这一行，再运行第二条命令。请把新网址告诉大家：旧网址不能再登录。

## HTTPS

使用 `http://` 时，所有内容都不加密，包括密码。如果是你自己的封闭网络，你可以决定接受这一点。⚠️ 绝不要这样把 HotERP 开放到互联网。

HotERP 自己不做加密，由它前面的 Web 服务器来做。以 [Caddy](https://caddyserver.com) 为例，它还会自动申请证书：

1. 让域名（例如 `erp.example.com`）指向你的服务器，并让外面能访问它的 80 和 443 端口。
2. 在服务器上安装 Caddy，在它的 `Caddyfile` 里写入：

   ```text
   erp.example.com {
       reverse_proxy localhost:8080
   }
   ```

3. 重新加载 Caddy，把 `OS_BASE_URL=https://erp.example.com` 写进 `.env`，不带端口，再运行 `docker compose up -d`。
4. 不要让外面访问 8080 端口，请在路由器或云服务商的防火墙上关闭它。⚠️ 服务器自身的防火墙，例如 `ufw`，挡不住 Docker 打开的端口。

其他 Web 服务器也可以。它必须在请求头 `Host` 里，原样传递浏览器访问的域名。

有些 AI 助手需要互联网上的 `https://` 网址：见[使用 AI 助手](/zh-Hans/docs/basics/agents)。
