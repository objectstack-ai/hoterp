<p align="center">
  <img src="assets/icon.svg" alt="" width="88" height="88">
</p>
<h1 align="center">HotERP</h1>
<p align="center">
  <b>An open-source ERP for small and mid-size manufacturers and traders who run on spreadsheets today.</b><br>
  You host it yourself, on PostgreSQL. The full source is open, so you, or your AI agent, can change it.
</p>
<p align="center">
  <a href="https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml"><img src="https://github.com/objectstack-ai/hoterp/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="License: AGPL-3.0-only"></a>
  <a href="https://github.com/objectstack-ai/objectstack"><img src="https://img.shields.io/badge/built%20on-ObjectStack-orange" alt="Built on ObjectStack"></a>
</p>
<p align="center">
  <a href="#try-it">Try it</a> · <a href="https://hoterp.ai/docs/install">Install</a> · <a href="https://hoterp.ai/docs">Manual</a> · <a href="docs/ROADMAP.md">Roadmap</a> · <a href="https://hoterp.ai">hoterp.ai</a>
</p>

![The On Hand list of a furniture maker: each item with its code, warehouse, quantity and unit, and the batch and expiry date where the item has them.](docs/images/on-hand.png)

> HotERP is in preview. Try it, but do not run your business on it before it has passed its final acceptance: until then nobody
> promises that your data survives an update.

## What it does

Begin with stock alone, and add the rest when you need it.

| | |
|---|---|
| **Stock** | Receipts, issues, transfers and counts, by hand, by barcode or from a spreadsheet. Batches, expiry dates, and what runs low. |
| **Purchasing and sales** | Requests, orders, deliveries in parts, returns. A sales order reserves its goods. |
| **Bills and payments** | Who owes what and since when, deposits, statements, credit limits. |
| **Costs and margins** | What every item, work order and sale costs, and what you earn on it. |
| **Production and planning** | Bills of materials, work orders, and every night what to order, what to make and by which day. |
| **Quality and equipment** | Inspections, held goods, blocked batches, maintenance plans and faults. |

General ledger, tax and payroll stay in the software you already use for them, and HotERP exports to it. The screens and the
manual are in English and Simplified Chinese, and it works on a phone. [The whole list](https://hoterp.ai/docs/what)

## Numbers you can trust

- **Nobody oversells.** When 40 people each issue 3 desks at the same moment and 50 are there, 16 succeed, 24 are told that there are
  not enough, and 2 desks are left. CI runs exactly this on PostgreSQL.
- **What is posted stays.** A posted row is never changed or deleted. A mistake is corrected by a reversal that names the original.
- **Every quantity can be explained.** An item shows each receipt, issue and transfer behind its number, with the document.

## What you get from ObjectStack

HotERP is built on [ObjectStack](https://github.com/objectstack-ai/objectstack), an open-source platform for business software. That gives you:

- **Fields of your own.** An administrator [adds a field](https://hoterp.ai/docs/make/first-change) in the running system, and an update
  does not overwrite it. Other screens, rules and documents are [changes to the source](https://hoterp.ai/docs/change), which your coding agent can make.
- **Your AI assistant, at work in it.** [Connect the one you already use](https://hoterp.ai/docs/basics/agents). It signs in as you, sees what
  you may see, looks things up and prepares drafts. It cannot post or approve.
- **Rules that hold for everybody.** What each position may see and do is checked on the server, for people and AI assistants alike.
- **A system that is yours.** It runs on your own server, and your data is in your own PostgreSQL.

An assistant prepared this transfer. Asked to post it too, it was refused: a person presses **Post**.

![The transfer that the assistant prepared, as a draft: 4 oak chairs from the Main Warehouse to the Shop, with the button Post.](docs/images/agent-draft.png)

## Try it

You need [Node.js](https://nodejs.org) 24 and [pnpm](https://pnpm.io) 10.15 or later.

```bash
git clone https://github.com/objectstack-ai/hoterp.git
cd hoterp
pnpm install
pnpm dev
```

Open <http://localhost:4002/_console/> and sign in to the demo company as the stock clerk, `marcus.reyes@example.com`, with the password
`admin123`. [Nine more people, and what to try as each](https://hoterp.ai/docs/try)

To run it for your company, follow the [installation guide](https://hoterp.ai/docs/install). You need a Linux server with 4 GB of memory.
Do not use the `Dockerfile` and the `docker-compose.yml` here: they do not work with this version.

## Contribute

Open an [issue](https://github.com/objectstack-ai/hoterp/issues) when something is wrong, missing or hard to understand. A real example with
numbers helps most. To send a change, first [get on the list](.github/CONTRIBUTING.md) of people who can open pull requests, and read
[`AGENTS.md`](AGENTS.md). Do not copy from other ERP products, neither code nor texts nor table layouts.

## License

[AGPL-3.0 only](LICENSE). Copyright (C) 2026 ObjectStack AI LLC. For other terms there is a commercial licence:
[sales@objectstack.ai](mailto:sales@objectstack.ai). HotERP comes without any warranty, to the extent the law permits (AGPL sections 15 and 16).
The skills in `.claude/skills/` come from [ObjectStack](https://github.com/objectstack-ai/objectstack) and are under Apache-2.0.
