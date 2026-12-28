---
title: 网址和 HTTPS
description: 给 HotERP 一个在公司网络或互联网上使用的网址，并加密连接。
---

[安装](/zh-Hans/docs/install)之后，HotERP 在服务器的 4002 端口上运行。别人能不能用，取决于两件事：HotERP 知道的网址，以及连接方式。

## 网址

大家只能在 HotERP 知道的那个网址登录。用别的网址能打开页面，但登录会失败。

它写在 HotERP 的设置里，就是 `OS_BASE_URL` 这一行，末尾不要加斜杠：

```text
OS_BASE_URL=http://erp.example.lan:4002
```

修改这一行，按 Ctrl+O 和回车保存，按 Ctrl+X 退出，然后重新启动 HotERP：

```bash
sudo nano /opt/hoterp/app/.env
sudo systemctl restart hoterp
```

HotERP 会停用大约半分钟。以后更换网址时，请把新网址告诉大家：旧网址不能再登录。

## HTTPS

使用 `http://` 时，所有内容都不加密，包括密码。如果是你自己的封闭网络，你可以决定接受这一点。⚠️ 绝不要这样把 HotERP 开放到互联网。

HotERP 自己不做加密，由它前面的 Web 服务器来做。以 [Caddy](https://caddyserver.com) 为例，它还会自动申请证书：

1. 让域名（例如 `erp.example.com`）指向你的服务器，并让外面能访问它的 80 和 443 端口。
2. 在服务器上安装 Caddy，Ubuntu 上用 `sudo apt install -y caddy`，再把 `/etc/caddy/Caddyfile` 的内容换成：

   ```text
   erp.example.com {
       reverse_proxy localhost:4002
   }
   ```

3. 重新加载：`sudo systemctl reload caddy`。
4. 把 `OS_BASE_URL=https://erp.example.com` 写进 `.env`，不带端口，再像上面那样重新启动 HotERP。
5. 不要让外面访问 4002 端口，请在服务器、路由器或云服务商的防火墙上关闭它。谁能连到这个端口，HotERP 就会回应谁，而且不加密。

其他 Web 服务器也可以。它必须在请求头 `Host` 里，原样传递浏览器访问的域名。

有些 AI 助手需要互联网上的 `https://` 网址：见[使用 AI 助手](/zh-Hans/docs/basics/agents)。
