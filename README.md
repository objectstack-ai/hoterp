# HotERP

An open-source ERP for small and mid-size manufacturers and traders, built on
[ObjectStack](https://github.com/objectstack-ai/objectstack).

> **Early development, no release yet.** The stock module is nearly complete and can be tried from this repository. What is done, what
> is in work and what comes next is in the [roadmap](docs/ROADMAP.md).

It will cover purchasing, sales, stock, receivables and payables, production, planning, quality and equipment. General ledger, tax
and payroll stay in the software you already use for them.

## Run it

Node.js 22 and pnpm 10 are required.

```bash
pnpm install
pnpm dev        # http://localhost:4002/_console/
```

On an empty database the development server creates an administrator, `admin@objectos.ai` / `admin123`. Development only.
It also loads a demo company, *Maple Lane Furniture*, with two months of stock behind it, and three people of it who sign in with the same
password: `priya.nair@example.com` keeps the master data, `dana.whitfield@example.com` is a stock manager and `marcus.reyes@example.com` a
stock clerk. An installation of your own starts empty.

HotERP looks every hour for what runs low. The development server runs such scheduled work only when you ask for it, and the first check
comes at the next full hour:

```bash
OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true pnpm dev
```

To run it with PostgreSQL in containers, create the `.env` file described in [`docker-compose.yml`](docker-compose.yml), then:

```bash
docker compose up -d      # http://localhost:8080/_console/
```

The first person to register owns the installation but holds no HotERP role yet. To give yourself all of them, press **All apps** on the
start page and open **Setup**. Under **Access & Sharing › Position Holders** pick **HotERP Administrator**, press **Add holder**, tick
your name and press **Confirm**.
Give your colleagues their positions, such as *Stock Clerk*, on the same page.

Before the first posting, set your company's time zone in **Setup**, under **Settings › Localization**, and leave the environment
variable `OS_LOCALIZATION_TIMEZONE` unset. HotERP does not read that variable, and while it is set, Settings
does not let you choose a time zone.

## Work on it

```bash
pnpm verify     # validate, lint, types, build, tests
```

CI also runs the app on PostgreSQL, with many people at once and in a browser: [`test/kit`](test/kit/README.md).

Read [`AGENTS.md`](AGENTS.md) first: it holds the rules for people and AI agents alike.

## License

[Apache-2.0](LICENSE)
