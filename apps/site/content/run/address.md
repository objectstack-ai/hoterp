---
title: Address and HTTPS
description: Give HotERP a name in your network or on the internet, and encrypt the connection.
---

⚠️ **Not for the preview version.** It is for trying only, and is started with `pnpm dev`, as under [Try the Demo Company](/docs/try). The steps on this page belong
to an installation with Docker, which comes in a later version.

After the installation HotERP answers at `http://localhost:8080`, on the server itself. Two things decide whether others can use it: the address
it knows, and the connection.

## The Address

People can sign in only at the address that HotERP knows. Anywhere else the page opens, and signing in fails.

Put it into `.env`, without a slash at the end, and start HotERP again:

```bash
echo 'OS_BASE_URL=http://erp.example.lan:8080' >> .env
docker compose up -d
```

To change it later, change the line in `.env` and run the second command again. Tell people the new address: the old one no longer lets them in.

## HTTPS

Over `http://` everything, passwords included, crosses the network unencrypted. In a closed network of your own you may decide that this is
acceptable. ⚠️ Never open HotERP to the internet that way.

HotERP does not encrypt by itself. A web server in front of it does. With [Caddy](https://caddyserver.com), which gets the certificate too:

1. Have the name, such as `erp.example.com`, point to your server, and let ports 80 and 443 reach it.
2. Install Caddy on the server and write this into its `Caddyfile`:

   ```text
   erp.example.com {
       reverse_proxy localhost:8080
   }
   ```

3. Reload Caddy, put `OS_BASE_URL=https://erp.example.com` into `.env`, without a port, and run `docker compose up -d`.
4. Keep port 8080 closed to the outside, in your router or the firewall of your provider. ⚠️ A firewall on the server itself, such as `ufw`, does not
   stop a port that Docker has opened.

Another web server works as well. It has to pass on the name that the browser asked for, in the header `Host`.

Some AI assistants need an `https://` address on the internet: see [Working With an AI Assistant](/docs/basics/agents).
