---
title: Install
description: On your own server, with your own PostgreSQL, started together with the server.
---


HotERP runs on a server of your own, with its own PostgreSQL, and starts by itself with the server. ⚠️ It is still a preview version: install it, try it
and get used to it, but keep running your business where you run it today until HotERP has passed its final acceptance.

You need a server with Linux and systemd, 4 GB of memory, 5 GB of free disk, and the rights of its administrator (`sudo`). Every step below was tried on
Ubuntu 24.04 with version 0.3.0. The steps from the database to the first sign-in were followed again with the code of 0.4.0 before its last changes to costs, but for the start by systemd. On another Linux the
packages are installed with other commands. ⛔ Do not use the `Dockerfile` and the `docker-compose.yml` of the repository: they do not work with this
version, because the platform has no Docker image of its preview.

Copy one block at a time, and stay in the same terminal. Where only the first line of a block runs, which happens in some terminals of a browser, copy its lines
one by one.

### 1. PostgreSQL and Node.js

```bash
sudo apt update
sudo apt install -y git curl xz-utils openssl locales nano postgresql
sudo locale-gen en_US.UTF-8
sudo systemctl restart postgresql
```

Node.js 24 comes from [nodejs.org](https://nodejs.org), because the one of Ubuntu is too old. The line with `sha256sum` has to answer `OK`:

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
node -v   # v24, and a number behind it
```

### 2. A user and an empty database

HotERP gets a user of its own on the server, `hoterp`, with the home `/opt/hoterp`. PostgreSQL knows this user from Linux, so the database has no password that
you would have to keep.

```bash
sudo useradd --create-home --home-dir /opt/hoterp --shell /bin/bash hoterp
sudo -u postgres createuser hoterp
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp
```

### 3. HotERP

Become that user:

```bash
sudo -iu hoterp
```

Get HotERP. In place of `v0.4.0` write the newest version under [Releases](https://github.com/objectstack-ai/hoterp/releases):

```bash
git clone --branch v0.4.0 https://github.com/objectstack-ai/hoterp.git app
cd app
```

Create its settings and its secrets. ⚠️ **First put the currency of your company** in place of `USD` in the line `OS_LOCALIZATION_CURRENCY`, such as `EUR` or `CNY`.
It is final as soon as somebody has registered: costs, credit limits and the totals of all bills are kept in it.
Leave the line there afterwards: HotERP reads the currency from it.

```bash
(umask 077; cat > .env <<END
NODE_ENV=production
OS_DATABASE_URL=postgres://hoterp@localhost/hoterp?host=/var/run/postgresql
OS_AUTH_SECRET=$(openssl rand -hex 32)
OS_SECRET_KEY=$(openssl rand -hex 32)
OS_BASE_URL=http://localhost:4002
OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true
OS_LOCALIZATION_CURRENCY=USD
END
)
```

- **Create the secrets once** and keep the file `.env`. Do not run this command again: new secrets no longer open what is stored in the existing database.
- **The address.** People can sign in only at the address in `OS_BASE_URL`. If they will use another one than `http://localhost:4002`, such as
  `http://erp.example.lan:4002`, write it there now, with `nano .env`. [Address and HTTPS](https://hoterp.ai/docs/run/address) says more.
- **The currency.** Leave its line in the file for as long as the installation lives. Without the line no currency is set until an
  administrator saves one, and with another code HotERP refuses to start later.
- **An empty start.** `NODE_ENV=production` keeps the demo company out. ⚠️ Do not change it, and never run `pnpm dev` in this directory: both load the demo company
  into your database.

Build HotERP, which takes about a minute, and go back to your own user. Near the end stands *Build complete*. The warnings before it and the
advice after it, to run `os deploy`, are for developers.

```bash
pnpm install --frozen-lockfile
pnpm build
```

```bash
exit
```

### 4. Start it with the server

⚠️ **Can your server be reached from the internet? Then close port 4002 first**, in the firewall of your provider or of the server. From here on HotERP answers on
it to everybody, unencrypted, and whoever registers first owns the installation. After this step set up [HTTPS](https://hoterp.ai/docs/run/address#https), and
register at the `https://` address immediately.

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

It starts again by itself after the server was restarted, and when it ended for whatever reason. After about half a minute this answers `"status":"ready"`:

```bash
curl http://localhost:4002/api/v1/ready
```

Then open `/_console/` at your address, for example <http://localhost:4002/_console/>. When nothing answers, see
[When Something Is Wrong](https://hoterp.ai/docs/run/trouble).

- **Back it up from the first day on.** [Back Up and Restore](https://hoterp.ai/docs/run/backup) sets up a backup for every night.
- **A new version** comes with an [update](https://hoterp.ai/docs/run/update). The [changelog](/docs/release-notes) says what it asks of you.
- **Several servers.** More than one can work on the same database. Keep their clocks within 60 seconds of each other, best with NTP on each of them: what goods
  cost is worked out from the moments at which something was posted. One of them at a time works that out; when it
  stops, another one goes on, within a quarter of an hour.

### 5. Before anything is posted

1. **Register at once**, with **Create the owner account**. Whoever registers first owns the installation, but holds no HotERP position yet. The organization you are
   asked for is your company.
2. **Give yourself the positions.** After registering you are in **Setup**; later **All apps** on the start page leads there. Under **Access & Sharing ›
   Positions** open **HotERP Administrator**, choose the tab **Members**, press **Add members**, tick your name and press **Add**.
3. **Bring in your colleagues.** Under **Users & Organization › Users** press **Create User** for each of them. Leave
   the password empty: HotERP then makes one and shows it once. Then give them their positions, such as *Stock Clerk*, under **Positions**
   as above.
4. **Set the time zone** of your company in **Setup**, under **Company Settings › Language & Region**: write it in full, such as `America/New_York`, and press
   **Save changes**. While the environment variable `OS_LOCALIZATION_TIMEZONE` is set on the server, it is used instead, and that page does not let you
   choose a zone. The same page shows the currency. Is it the wrong one? Post nothing, and [start afresh](https://hoterp.ai/docs/run/trouble#start-afresh).
5. **Bring your stock.** [Leaving Your Spreadsheet](/docs/setup/start) leads you from your lists to the first ordinary day.
