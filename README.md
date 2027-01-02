<p align="center">
  <img src="assets/icon.svg" alt="HotERP" width="96" height="96"/>
</p>

# HotERP <sup>Preview</sup>

**An open-source ERP for small and mid-size manufacturers and traders who run on spreadsheets today.**

> **This is a preview version.** HotERP is still being developed. Try it, but do not run your business on it before
> it has passed its final acceptance: nobody promises until then that your data survives an update.

You host it yourself, on PostgreSQL. The full source is open, so you, or your AI agent, can change it.

[![CI](https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)
[![Built on ObjectStack](https://img.shields.io/badge/built%20on-ObjectStack-orange.svg)](https://github.com/objectstack-ai/objectstack)

[What works today](#what-works-today) · [Why ObjectStack](#what-you-get-from-objectstack) · [Try it](#try-it) · [Install it](#install-it-for-your-company) · [Roadmap](docs/ROADMAP.md) · [Contribute](#contribute)

![The On Hand list of a furniture maker: each item with its code, warehouse, quantity and unit, and the batch and expiry date where the item has them.](docs/images/on-hand.png)

## What works today

Begin with stock alone, and add the rest when you need it.

- **Stock.** Receipts, issues and transfers, by hand, by barcode or from a spreadsheet, in any unit you buy or sell in: a box of 200 screws or a
  drum of oil. *Fill in Batches* picks what expires first, and expired goods cannot be sold. You count on screen or on paper, while others go on
  working. An hourly check tells the keeper of a warehouse what runs low and how much to order.
- **Purchasing and sales.** Requests that everybody can write, orders, receipts and deliveries in as many parts as you need, returns. A sales
  order reserves its goods, and nobody else can take them. What runs low is ordered from its supplier with one button. Order confirmation, purchase
  order, picking slip and delivery note are printed with your company's header.
- **Bills and payments.** Bill a part of an order or several deliveries at once, check the bills of your suppliers, take deposits, and match each
  payment with what it is for. You see who owes what and since when, print statements, and set a credit limit. These are business documents, not
  tax invoices.
- **Costs and margins.** What every item, work order and sale costs, and what you earn on each line of a bill. Close a month, and give your
  accountant its bills, payments and costs as files.
- **Production.** Bills of materials with versions, work orders, materials issued by hand or taken when somebody reports, scrap, and batches that
  you can follow from the material to the customer.
- **Planning and outside work.** Every night HotERP works out what to order, what to make and by which day. An operation that a supplier does for
  you is ordered, sent out and received like goods.
- **Quality.** What comes in or is made is inspected by a plan. Goods that are not OK are held, and nobody can issue or deliver them, until
  somebody decides about them. A bad batch is blocked everywhere at once.
- **Equipment and maintenance.** Plans that make their own jobs when they are due, faults that anybody reports, spare parts out of the stock, and how
  long each machine stood still, and why.
- **Answers.** What is on hand now, what was on hand on any past date, and every row that explains the number.
- **Your lists, imported.** Items, units, warehouses, customers, suppliers, batches, opening stock and open orders from Excel or CSV.
- **Positions** for everybody from the stock clerk to the accounts manager. Only those you choose see costs.
- **A user manual** inside the app. It begins with how the work runs, and leads you out of your spreadsheet step by step.

## What sets it apart

**It never lets more go out than is there.** Here a clerk wants to hand out 20 oak chairs, and the shop has 15:

![A draft issue of the Shop. Posting it is refused with the message: Not enough CHR-OAK in STORE, 20 asked, 15 on hand.](docs/images/not-enough.png)

**Every quantity can be explained.** An item shows each receipt, issue and transfer behind its number, with the document:

![The ledger of the item Oak Chair: each sale, transfer and receipt with its document, date, signed quantity and warehouse.](docs/images/item-ledger.png)

It works the same on a phone:

<p align="center">
  <img src="docs/images/phone-on-hand.png" width="280" alt="On Hand on a phone: one card for each item and warehouse, with its quantity.">
  &nbsp;&nbsp;
  <img src="docs/images/phone-post.png" width="280" alt="A draft transfer from the Main Warehouse to the Shop on a phone, with the buttons Post and Fill in Batches.">
</p>

## Numbers you can trust

- **Nobody oversells.** When 40 people each issue 3 desks at the same moment and 50 are there, 16 succeed, 24 are told that there are not
  enough, and 2 desks are left. CI runs exactly this on PostgreSQL.
- **What is posted stays.** A posted row is never changed or deleted. A mistake is corrected by a reversal that names the original.
- **The answers came before the code.** The [worked examples](docs/stages/01/examples.md) were calculated twice, independently, and the
  tests hold the app to them. A second model of the ledger, which shares no code with the app, must agree with it on random stories of
  receipts, issues, transfers, counts and reversals.

## What you get from ObjectStack

HotERP is built on [ObjectStack](https://github.com/objectstack-ai/objectstack), an open-source platform for business software. That gives you:

- **An ERP that fits your company.** An administrator adds a field in the running system, without a developer. It is kept apart from HotERP's own
  files, so an update does not overwrite it. For other screens, rules and documents you, or your coding agent, [change the source](#change-it).
- **Your AI assistant, at work in it.** Connect the one you already use. It signs in as you, sees what you may see, looks things up and prepares drafts.
  It cannot post or approve: [you do that yourself](#work-with-your-ai-agent).
- **Rules that hold for everybody.** What each position may see and do is checked on the server, for people and AI assistants alike, and not only hidden on the
  screen. Large payments can wait for an approval.
- **A system that is yours.** It runs on your own server, and your data is in your own PostgreSQL.

Asked to move 4 oak chairs to the Shop, an assistant prepared this transfer. Asked to post it too, it was refused: a person presses **Post**.

![The transfer that the assistant prepared, as a draft: 4 oak chairs from the Main Warehouse to the Shop, with the button Post.](docs/images/agent-draft.png)

What makes it an ERP, such as posting stock, working out costs and planning, is HotERP's own code, and open too.

## Try it

You need [Node.js](https://nodejs.org) 24 and [pnpm](https://pnpm.io) 10.15 or later. Use Node.js 24 wherever you run HotERP without Docker: it is the
version that HotERP is tested with and that the Docker image of the platform has, and with 22 a large document takes longer to post.

```bash
git clone https://github.com/objectstack-ai/hoterp.git
cd hoterp
pnpm install
pnpm dev
```

Open <http://localhost:4002/_console/>. The development server has loaded a demo company, *Maple Lane Furniture*, with two months of
stock, purchases, sales and production behind it. Sign in as one of its people; the password is always `admin123`:

| Sign in as | Position | Try this |
|---|---|---|
| `marcus.reyes@example.com` | Stock clerk | Open **Movements** and post the transfer `SM-000047`: it is refused, because the chairs are not there yet. Post the receipt `SM-000046` first, then the transfer again |
| `dana.whitfield@example.com` | Stock manager | Open **Counts**, enter what you counted, and post the count |
| `owen.castellano@example.com` | Sales | Open **Sales Orders**, choose the list **Drafts**, tick them all and press **Confirm**. Then look under **To Deliver** what is late |
| `hanna.brandt@example.com` | Production | Open **Suggestions**, view **To Make**: three big desks will be late. Tick them and the three tops below them, and press **Make**. The new drafts wait under **Work Orders** for you to release |
| `tom.alder@example.com` | Shop floor | Open **To Do**: seven frames of `WO-000017` are back from the powder coater. Open *Assemble*, press **Report** and enter 7 as **Good** |
| `ingrid.solberg@example.com` | Quality manager | Open **Inspections**: the first is a desk top from the panel saw. Press **Start**, **Fill In** and **Finish** on it, then decide under **Held Goods** about the one that is chipped. Tick the glue and the handles under **Inspections** and press **Accept**. **Supplier Quality** shows whose goods were not OK. When the stock clerk has posted the receipt `SM-000045`, its oak panels wait too. Under **Stock › Batches**, in the view **Blocked Batches**, open the glue `CA-93` and press **Where Did It Go**: ten walnut desks were made with it |
| `greta.lindholm@example.com` | Purchasing | Confirm the draft `PO-000014`, then press **Receive** on it: the draft receipt waits for the stock clerk |
| `edith.varga@example.com` | Accounts manager | Open **Payments Received**, choose the list **Drafts** and post the transfer of the school. Then open **Bills from Suppliers**, again its **Drafts**: the bill of the screws is refused, because the supplier asks more than was agreed. Press **Accept Difference** on it, which Purchasing may do too, then post it. The list **To Approve** has the repair of the glue press: press **Approve**, then **Post** |
| `priya.nair@example.com` | Master data keeper | Open **Items** and import some of your own |
| `admin@objectos.ai` | Administrator of the server | Open **Setup** and give someone a position |

This server is for trying and developing only: its passwords are public.

HotERP looks for what runs low at every full hour. The development server does so only when you start it with
`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true pnpm dev`.

## Install it for your company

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
- **A new version** comes with an [update](https://hoterp.ai/docs/run/update). The [changelog](CHANGELOG.md) says what it asks of you.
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
5. **Bring your stock.** [Leaving Your Spreadsheet](src/docs/erp_setup_start.md) leads you from your lists to the first ordinary day.

## Work with your AI agent

You connect the AI assistant you already use, over [MCP](https://modelcontextprotocol.io). HotERP needs no AI key for that.
The assistant signs in as you and works under your permissions. It can look things up and prepare a movement as a draft. Posting changes your stock,
so you do that yourself, in HotERP. [How to connect it, and what to ask](src/docs/erp_basics_agents.md)

⚠️ Connect it by signing in, not with an API key. A key is for your own programs: whoever holds it can also post. An installation offers the
sign-in only at an `https://` address, at `localhost` or at a private IP address, and not at a name such as `http://erp.example.lan:4002`.

```bash
claude mcp add --transport http hoterp http://localhost:4002/api/v1/mcp    # the demo server, in Claude Code
```

## What comes next

| Part | When |
|---|---|
| Stock, bills and payments, production, planning and outside work, equipment and maintenance | accepted, in 0.4.0 |
| Purchasing and sales, quality | being accepted, in 0.4.0 |
| What goods cost, what a sale earns, closing a month, and the export to accounting software | accepted, new in 0.4.0 |

The [roadmap](docs/ROADMAP.md) says what each stage contains and when it counts as done. General ledger, tax and payroll are left out
on purpose: they stay in the software you already use for them, and HotERP exports to it. The screens and
the manual are in English and Simplified Chinese, the demo company in English.

## Change it

HotERP is a metadata application on [ObjectStack](https://github.com/objectstack-ai/objectstack), an open-source platform. Objects, screens,
permissions and rules are typed files under `src/`, and the platform turns them into the database, the API and the user interface. Add a
field to a file, and it is in all three.

**An AI agent can do it.** In the repository it finds the rules in `AGENTS.md` and the platform's skills in `.claude/skills/`. In a running
installation, an administrator adds a field in **Studio**. After the first such change, the administrator's assistant can draft further ones
too, [connected by signing in](src/docs/erp_basics_agents.md), and a person publishes them in Studio. Changes made this way are kept apart
from HotERP's own files, so an update leaves them in place.

**Home › Source Code** in the menu leads everybody to the source of the version they use. If you change HotERP, put the address of your own source into
[`src/apps/source-code.ts`](src/apps/source-code.ts).

```
src/objects/       items, warehouses, movements, counts, the ledger …
src/actions/       Post, Reverse, Fill in Batches, Load Stock …
src/logic/         what the buttons, the checks on saving and the jobs do: ordinary TypeScript functions
src/views/  src/pages/  src/dashboards/  src/reports/      what people see
src/security/      positions and what each may do
src/docs/          the user manual
docs/stages/       the design and the worked examples of each stage
```

```bash
pnpm verify            # validate, lint, types, build, record access, tests: run it before a pull request
pnpm test:postgres     # many people at once, on PostgreSQL
pnpm test:browser      # walks through the screens
```

The last two need a PostgreSQL server: see [`test/kit`](test/kit/README.md).

## Contribute

- **Tell us how your company works.** Open an [issue](https://github.com/objectstack-ai/hoterp/issues) when something is wrong, missing or
  hard to understand. A real example with numbers helps most.
- **Send a change.** Only people on [our list](.github/VOUCHED.td) or with write access can open pull requests, and one from anybody else is
  closed: [how to get on it](.github/CONTRIBUTING.md). Whoever on it is not one of us has signed the [contributor agreement](CLA.md) first: you keep your
  copyright, and ObjectStack AI LLC may offer your change under its commercial licence too. Read [`AGENTS.md`](AGENTS.md) first: it holds the rules for
  people and AI agents alike. For anything larger than a repair, open an issue before you write it.
- **Write the manual in both languages.** Each page of it stands in English and in Simplified Chinese, and a change changes both.
  The Chinese terms are in [`words.ts`](src/translations/zh-Hans/words.ts).
- ⚠️ **Do not copy from other ERP products**, neither code nor texts nor table layouts. `AGENTS.md` says what may be read, and by whom.

## License

HotERP is licensed under [AGPL-3.0 only](LICENSE). Copyright (C) 2026 ObjectStack AI LLC. The text of the licence decides. For other terms there is a
commercial licence: [sales@objectstack.ai](mailto:sales@objectstack.ai). HotERP comes without any warranty, to the extent the law permits (AGPL sections 15 and 16).

The skills in `.claude/skills/` come from [ObjectStack](https://github.com/objectstack-ai/objectstack) and are under Apache-2.0.
