---
title: Try the Demo Company
description: Start HotERP on your own computer, with a furniture maker’s stock in it.
---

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
