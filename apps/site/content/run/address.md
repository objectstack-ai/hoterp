---
title: Address and HTTPS
description: Give HotERP a name in your network or on the internet, and encrypt the connection.
---

After the [installation](/docs/install) HotERP listens on port 4002 of your server. Two things decide whether others can use it: the address
it knows, and the connection.

## The Address

People can sign in only at the address that HotERP knows. Anywhere else the page opens, and signing in fails.

It is the line `OS_BASE_URL` in the settings of HotERP, without a slash at the end:

```text
OS_BASE_URL=http://erp.example.lan:4002
```

Change the line, save with Ctrl+O and Enter, leave with Ctrl+X, and start HotERP again:

```bash
sudo nano /opt/hoterp/app/.env
sudo systemctl restart hoterp
```

HotERP is away for about half a minute. When you change the address later, tell people the new one: the old one no longer lets them in.

## HTTPS

Over `http://` everything, passwords included, crosses the network unencrypted. In a closed network of your own you may decide that this is
acceptable. ⚠️ Never open HotERP to the internet that way.

HotERP does not encrypt by itself. A web server in front of it does. With [Caddy](https://caddyserver.com), which gets the certificate too:

1. Have the name, such as `erp.example.com`, point to your server, and let ports 80 and 443 reach it.
2. Install Caddy on the server, on Ubuntu with `sudo apt install -y caddy`, and replace what stands in `/etc/caddy/Caddyfile` with this:

   ```text
   erp.example.com {
       reverse_proxy localhost:4002
   }
   ```

3. Reload it: `sudo systemctl reload caddy`.
4. Put `OS_BASE_URL=https://erp.example.com` into `.env`, without a port, and start HotERP again, as above.
5. Keep port 4002 closed to the outside, in the firewall of the server, of your router or of your provider. HotERP answers on it to everybody who
   reaches it, and unencrypted.

Another web server works as well. It has to pass on the name that the browser asked for, in the header `Host`.

Some AI assistants need an `https://` address on the internet: see [Working With an AI Assistant](/docs/basics/agents).
