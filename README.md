<p align="center">
  <img src="assets/icon.svg" alt="HotERP" width="96" height="96"/>
</p>

# HotERP

**An open-source ERP for small and mid-size manufacturers and traders who run on spreadsheets today.**

You host it yourself, on PostgreSQL. The whole application is readable definitions, so you, or your AI agent, can change it.

[![CI](https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Built on ObjectStack](https://img.shields.io/badge/built%20on-ObjectStack-orange.svg)](https://github.com/objectstack-ai/objectstack)

[What works today](#what-works-today) · [Try it](#try-it) · [Install it](#install-it-for-your-company) · [Roadmap](docs/ROADMAP.md) · [Contribute](#contribute)

> **No version is released yet.** Stock, purchasing and sales, bills and payments, production, planning, quality and maintenance are built and
> accepted. The first version waits for the platform's next official version, because on the current one a number such as 1.05 that is typed
> into a table of lines can be stored as 15. Until the first version HotERP is for trying, not for running your business on it.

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

## Try it

You need [Node.js](https://nodejs.org) 22 and [pnpm](https://pnpm.io) 10.15 or later.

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
| `hanna.brandt@example.com` | Production | Open **Suggestions to Make**: three big desks will be late. Tick them and the three tops below them, and press **Make**. The new drafts wait under **Work Orders** for you to release |
| `tom.alder@example.com` | Shop floor | Open **To Do**: seven frames of `WO-000016` are back from the powder coater. Open *Assemble*, press **Report** and enter 7 as **Good** |
| `ingrid.solberg@example.com` | Quality manager | Open **To Inspect**: the first is a desk top from the panel saw. Press **Start**, **Fill In** and **Finish** on it, then decide under **Held Goods** about the one that is chipped. Tick the glue and the handles on **To Inspect** and press **Accept**. **Supplier Quality** shows whose goods were not OK. When the stock clerk has posted the receipt `SM-000045`, its oak panels wait too. Under **Blocked Batches** open the glue `CA-93` and press **Where Did It Go**: ten walnut desks were made with it |
| `greta.lindholm@example.com` | Purchasing | Confirm the draft `PO-000014`, then press **Receive** on it: the draft receipt waits for the stock clerk |
| `edith.varga@example.com` | Accounts manager | Open **Payments Received**, choose the list **Drafts** and post the transfer of the school. Then open **Bills from Suppliers**, again its **Drafts**: the bill of the screws is refused until Purchasing has pressed **Accept Difference** on it |
| `priya.nair@example.com` | Master data keeper | Open **Items** and import some of your own |
| `admin@objectos.ai` | Administrator of the server | Open **Setup** and give someone a position |

This server is for trying and developing only: its passwords are public.

HotERP looks for what runs low at every full hour. The development server does so only when you start it with
`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true pnpm dev`.

## Install it for your company

⚠️ Until the first version HotERP is for evaluation: `main` holds what is being built, and nobody promises that your data survives an update
from one commit to the next.

⚠️ **Do not install it today: these commands stop at `docker compose up`.** At the moment `main` runs on a development version of the platform, of
which there is no Docker image. Installing with Docker comes back with the platform's next official version. Until then HotERP is started from
its source, as under [Try it](https://hoterp.ai/docs/try). With `OS_DATABASE_URL=postgres://… pnpm dev` it keeps its data in your PostgreSQL.

You need Docker. Get HotERP, create the secrets, then start it with its own PostgreSQL.

```bash
git clone https://github.com/objectstack-ai/hoterp.git
cd hoterp
(umask 077; printf 'POSTGRES_PASSWORD=%s\nOS_AUTH_SECRET=%s\nOS_SECRET_KEY=%s\n' \
  "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
docker compose up -d      # http://localhost:8080/_console/
```

- **Create the secrets once** and keep the `.env` file. Do not run the command that makes it again: new secrets no longer open the existing
  database.
- **Another address.** If people will open HotERP at another address, add it to `.env` and run `docker compose up -d` again, for example
  `OS_BASE_URL=http://erp.example.lan:8080`. Without it, sign-in works only at `http://localhost:8080`.
- **An empty start.** An installation of your own begins without the demo company. The image sets `NODE_ENV=production`. Do not change it:
  any other value loads the demo company into an empty database.
- **Several servers.** More than one can work on the same database. Keep their clocks within 60 seconds of each other, best with NTP on each of them: what goods
  cost is worked out from the moments at which something was posted.
- **Backup and update.** [Back up](https://hoterp.ai/docs/run/backup) every day, and before every [update](https://hoterp.ai/docs/run/update). The
  [changelog](CHANGELOG.md) says what a new version asks of you.
  ⚠️ `docker compose down -v` deletes all data.

Then, before anything is posted:

1. **Register at once.** Whoever registers first owns the installation, but holds no HotERP position yet.
2. **Give yourself the positions.** Press **All apps** on the start page and open **Setup**. Under **Access & Sharing ›
   Positions** open **HotERP Administrator**, choose the tab **Members**, press **Add members**, tick your name and press **Add**.
3. **Bring in your colleagues.** Under **Users & Organization › Users** press **Create User** for each of them. Leave
   the password empty: HotERP then makes one and shows it once. Then give them their positions, such as *Stock Clerk*, under **Positions**
   as above.
4. **Set the time zone and the currency** of your company in **Setup**, under **Company Settings › Language & Region**. ⚠️ The currency is
   final: costs, credit limits and the totals of all bills are kept in it. Whoever chose the wrong one starts again with an empty installation.
   While the environment variable `OS_LOCALIZATION_TIMEZONE` is set on the server, it is used instead, and that page does not let you choose a
   zone.
   The currency can come from `OS_LOCALIZATION_CURRENCY` in the same way. Leave that variable set for as long as the installation lives: without it
   the costs that are worked out every ten minutes stop without a message.
5. **Bring your stock.** [Leaving Your Spreadsheet](src/docs/erp_setup_start.md) leads you from your lists to the first ordinary day.

## Work with your AI agent

HotERP has no AI of its own and needs no AI key. You connect the assistant you already use, over [MCP](https://modelcontextprotocol.io).
It signs in as you and works under your permissions. It can look things up and prepare a movement as a draft. Posting changes your stock,
so you do that yourself, in HotERP. [How to connect it, and what to ask](src/docs/erp_basics_agents.md)

⚠️ Connect it by signing in, not with an API key. A key is for your own programs: whoever holds it can also post. An installation offers the
sign-in only at an `https://` address, at `localhost` or at a private IP address, and not at a name such as `http://erp.example.lan:8080`.

```bash
claude mcp add --transport http hoterp http://localhost:4002/api/v1/mcp    # the demo server, in Claude Code
```

## What comes next

| Part | When |
|---|---|
| Stock, purchasing and sales, bills and payments, production, planning and outside work, quality, equipment and maintenance | accepted, comes with the first version |
| What goods cost, what a sale earns, closing a month, and the export to accounting software | in the version after it |

The [roadmap](docs/ROADMAP.md) says what each stage contains and when it counts as done. General ledger, tax and payroll are left out
on purpose: they stay in the software you already use for them, and HotERP will export to it. The screens and
the manual are in English and Simplified Chinese, the demo company in English.

## Change it

HotERP is a metadata application on [ObjectStack](https://github.com/objectstack-ai/objectstack), an open-source platform. Objects, screens,
permissions and rules are typed files under `src/`, and the platform turns them into the database, the API and the user interface. Add a
field to a file, and it is in all three.

**An AI agent can do it.** In the repository it finds the rules in `AGENTS.md` and the platform's skills in `.claude/skills/`. In a running
installation, an administrator adds a field in **Studio**. After the first such change, the administrator's assistant can draft further ones
too, [connected by signing in](src/docs/erp_basics_agents.md), and a person publishes them in Studio. Changes made this way are kept apart
from HotERP's own files, so an update leaves them in place.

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
- **Send a change.** Read [`AGENTS.md`](AGENTS.md) first: it holds the rules for people and AI agents alike. For anything larger than a
  repair, open an issue before you write it.
- **Write the manual in both languages.** Each page of it stands in English and in Simplified Chinese, and a change changes both.
  The Chinese terms are in [`words.ts`](src/translations/zh-Hans/words.ts).
- ⚠️ **Do not copy from other ERP products**, neither code nor texts nor table layouts. `AGENTS.md` says what may be read, and by whom.

## License

[Apache-2.0](LICENSE)
