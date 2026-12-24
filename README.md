# HotERP

**An open-source ERP for small and mid-size manufacturers and traders who run on spreadsheets today.**

You host it yourself, on PostgreSQL. The whole application is readable definitions, so you, or your AI agent, can change it.

[![CI](https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Built on ObjectStack](https://img.shields.io/badge/built%20on-ObjectStack-orange.svg)](https://github.com/objectstack-ai/objectstack)

[What works today](#what-works-today) · [Try it](#try-it) · [Install it](#install-it-for-your-company) · [Roadmap](docs/ROADMAP.md) · [Contribute](#contribute)

> **Early development, no release yet.** The stock module is nearly complete and you can try it with a demo company. Purchasing,
> sales, receivables and production are not built yet. Do not run your business on it before the first release.

![The On Hand list of a furniture maker: each item with its code, warehouse, quantity and unit, and the batch and expiry date where the item has them.](docs/images/on-hand.png)

## What works today

- **Receipts, issues and transfers**, by hand, by barcode or from a spreadsheet, in any unit you buy or sell in: a box of 200 screws or a
  drum of oil.
- **Batches and expiry dates.** *Fill in Batches* picks what expires first, and expired goods cannot be sold.
- **Counting**, on screen or on paper, while others go on working.
- **Reorder levels.** An hourly check tells the keeper of a warehouse what runs low and how much to order.
- **Answers.** What is on hand now, what was on hand on any past date, and every row that explains the number.
- **Printed slips** for receipts, issues and transfers, and a counting sheet.
- **Your lists, imported.** Items, units, warehouses, customers, suppliers, batches and opening stock from Excel or CSV.
- **Positions** for stock clerks, stock managers and whoever keeps the master data. Only those you choose see costs.
- **A user manual** inside the app, starting with how to leave your spreadsheet.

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

## Try it

You need [Node.js](https://nodejs.org) 22 and [pnpm](https://pnpm.io) 10.15 or later.

```bash
git clone https://github.com/objectstack-ai/hoterp.git
cd hoterp
pnpm install
pnpm dev
```

Open <http://localhost:4002/_console/>. The development server has loaded a demo company, *Maple Lane Furniture*, with two months of
stock behind it. Sign in as one of its people; the password is always `admin123`:

| Sign in as | Position | Try this |
|---|---|---|
| `marcus.reyes@example.com` | Stock clerk | Open **Movements** and post the transfer `SM-000064`: it is refused, because the chairs are not there yet. Post the receipt `SM-000063` first, then the transfer again |
| `dana.whitfield@example.com` | Stock manager | Open **Counts**, enter what you counted, and post the count |
| `priya.nair@example.com` | Master data keeper | Open **Items** and import some of your own |
| `admin@objectos.ai` | Administrator of the server | Open **Setup** and give someone a position |

This server is for trying and developing only: its passwords are public.

HotERP looks for what runs low at every full hour. The development server does so only when you start it with
`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true pnpm dev`.

## Install it for your company

⚠️ Until the first release this is for evaluation. Nobody promises yet that your data survives an update from one commit to the next.

**Update.** Make the backup below first and check it: `tar -tf backup-files.tar` must list your files. Only then run `git pull` and
`docker compose up -d --build`.

⚠️ **No volume ending in `_uploads` in `docker volume ls`?** Then attached files and pictures are still inside the container, and the
update deletes them. Bring them back after it: `docker compose exec -T app tar -xC .objectstack/data < backup-files.tar`.

You need Docker. In the cloned directory, create the secrets, then start HotERP with its own PostgreSQL:

```bash
(umask 077; printf 'POSTGRES_PASSWORD=%s\nOS_AUTH_SECRET=%s\nOS_SECRET_KEY=%s\n' \
  "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
docker compose up -d      # http://localhost:8080/_console/
```

- **Create the secrets once** and keep the `.env` file. Do not run the first command again: new secrets no longer open the existing
  database.
- **Another address.** If people will open HotERP at another address, add it to `.env` before the first start, for example
  `OS_BASE_URL=http://erp.example.lan:8080`. Without it, sign-in works only at `http://localhost:8080`.
- **An empty start.** An installation of your own begins without the demo company. The image sets `NODE_ENV=production`. Do not change it:
  any other value loads the demo company into an empty database.
- **Backup.** In the directory of HotERP. A backup that fails leaves the one before it as it was. Keep a copy of `.env` with the three
  files, because its secrets belong to them.

  ```bash
  (
    umask 077 # the files hold your data and the hashes of passwords: only you may read them
    docker compose exec -T db pg_dump -U objectstack hoterp > backup.new && mv backup.new backup.sql && git rev-parse HEAD > backup-version.txt
    docker compose exec -T app tar -cC .objectstack/data uploads > backup.new && mv backup.new backup-files.tar
  )
  ```

  The attached files and pictures are in `backup-files.tar`. If the last command answers `No such file or directory`, nobody has attached any
  yet. `docker compose down -v` deletes all data.
- **Restore.** Clone HotERP on the new machine and put the old `.env` and the three files into the directory. Do not create new secrets. The
  database must be empty: where HotERP has run already, `docker compose down -v` comes first, and deletes what is there. Restore with the
  version that made the backup, and update afterwards. Without a `backup-files.tar`, leave out its line.

  ```bash
  git checkout "$(cat backup-version.txt)" # to update later: git checkout main
  docker compose up -d --wait db
  docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U objectstack hoterp < backup.sql
  docker compose up -d
  docker compose exec -T app sh -c 'mkdir -p .objectstack/data && tar -xC .objectstack/data' < backup-files.tar
  ```

Then, before anything is posted:

1. **Register at once.** Whoever registers first owns the installation, but holds no HotERP position yet.
2. **Give yourself the positions.** Press **All apps** on the start page and open **Setup**. Under **Access & Sharing › Position
   Holders** pick **HotERP Administrator**, press **Add holder**, tick your name and press **Confirm**.
3. **Bring in your colleagues.** Under **Users & Organization › Users** press **Create User** for each of them. Leave
   the password empty: HotERP then makes one and shows it once. Then give them their positions, such as *Stock Clerk*, under **Position
   Holders** as above.
4. **Set the time zone** of your company in **Setup**, under **Company Settings › Language & Region**. Leave the environment variable
   `OS_LOCALIZATION_TIMEZONE` unset: HotERP does not read it, and while it is set, that page does not let you choose a zone.
5. **Bring your stock.** [Leaving Your Spreadsheet](src/docs/erp_stock_start.md) leads you from your lists to the first ordinary day.

## Work with your AI agent

HotERP has no AI of its own and needs no AI key. You connect the assistant you already use, over [MCP](https://modelcontextprotocol.io).
It signs in as you and works under your permissions. It can look things up and prepare a movement as a draft. Posting changes your stock,
so you do that yourself, in HotERP. [How to connect it, and what to ask](src/docs/erp_stock_agents.md)

⚠️ Connect it by signing in, not with an API key. A key is for your own programs: whoever holds it can also post. An installation offers the
sign-in only at an `https://` address, at `localhost` or at a private IP address, and not at a name such as `http://erp.example.lan:8080`.

```bash
claude mcp add --transport http hoterp http://localhost:4002/api/v1/mcp    # the demo server, in Claude Code
```

## What comes next

| Stage | State |
|---|---|
| Stock | nearly complete |
| Purchasing and sales | designed, built next |
| Receivables and payables, costs and margin | being designed |
| Production | designed |
| Planning and subcontracting | planned |
| Quality | planned |
| Equipment and maintenance | designed |

The [roadmap](docs/ROADMAP.md) says what each stage contains and when it counts as done. General ledger, tax and payroll are left out
on purpose: they stay in the software you already use for them, and HotERP will export to it. The screens are in
English and Simplified Chinese, the manual and the demo company in English.

## Change it

HotERP is a metadata application on [ObjectStack](https://github.com/objectstack-ai/objectstack), an open-source platform. Objects, screens,
permissions and rules are typed files under `src/`, and the platform turns them into the database, the API and the user interface. Add a
field to a file, and it is in all three.

**An AI agent can do it.** In the repository it finds the rules in `AGENTS.md` and the platform's skills in `.claude/skills/`. In a running
installation, an administrator adds a field in **Studio**. After the first such change, the administrator's assistant can draft further ones
too, [connected by signing in](src/docs/erp_stock_agents.md), and a person publishes them in Studio. Changes made this way are kept apart
from HotERP's own files, so an update leaves them in place.

```
src/objects/       items, warehouses, movements, counts, the ledger …
src/actions/       Post, Reverse, Fill in Batches, Load Stock …
src/posting/       the rules of posting
src/views/  src/pages/  src/dashboards/  src/reports/      what people see
src/security/      positions and what each may do
src/docs/          the user manual
docs/stages/       the design and the worked examples of each stage
```

```bash
pnpm verify            # validate, lint, types, build, tests: run it before a pull request
pnpm test:postgres     # many people at once, on PostgreSQL
pnpm test:browser      # walks through the screens
```

The last two need a PostgreSQL server: see [`test/kit`](test/kit/README.md).

## Contribute

- **Tell us how your company works.** Open an [issue](https://github.com/objectstack-ai/hoterp/issues) when something is wrong, missing or
  hard to understand. A real example with numbers helps most.
- **Send a change.** Read [`AGENTS.md`](AGENTS.md) first: it holds the rules for people and AI agents alike. For anything larger than a
  repair, open an issue before you write it.
- ⚠️ **Do not copy from other ERP products**, neither code nor texts nor table layouts. `AGENTS.md` says what may be read, and by whom.

## License

[Apache-2.0](LICENSE)
