# Changelog

What each version of HotERP brings, and what it asks of whoever runs the server. Read it before every update.

## 0.2.0

**Never published.** A number such as 1.05, typed into a table of lines, is stored as 15 on ObjectStack 19.0.0, without an error. The first
version that is published brings what stands here, on a platform that repairs it.

It covers **stock**, for one company on its own server, and runs on ObjectStack 19.0.0 and PostgreSQL 17.

- **Your lists.** Items with other units, barcodes, batches and expiry dates; warehouses, customers and suppliers; imported from Excel or CSV.
- **Receipts, issues and transfers**, by hand, by barcode or from a spreadsheet. HotERP refuses to post more than is there, today or on any
  day since the date of the movement, also when many people post at the same moment.
- **Nothing posted is changed.** A mistake is taken back with *Reverse* and entered again with *Copy*.
- **Fill in Batches** chooses what expires first. Expired goods are not sold.
- **Counting**, on the screen or on paper, while others go on working. Clerks do not see what the system expects.
- **Reorder levels.** An hourly check sends the keeper of a warehouse one notice for each item that runs low.
- **What is on hand**, now and on any past date, and the ledger behind every number.
- **Printed slips** and a counting sheet.
- **Positions** for clerks, managers, master data and the administrator. Only those you choose see costs.
- **The AI assistant you already use** can be connected. It looks things up and prepares a draft, and you post it.
- **English and Simplified Chinese** screens. The manual and the demo company are in English.
- **A user manual** inside the app, and pages for whoever runs the server on [hoterp.ai/docs](https://hoterp.ai/docs): people, HTTPS, mail,
  backups and updates.

How it was tried before the release, and what was not tried, is in the [acceptance record](docs/stages/01/acceptance.md). The record is about
the commit `049286f`. After it came only the mark in the menu, one sentence in Chinese, pages of the manual and of the website, and tests.

### Good to know

- **A decimal comma in an import.** `0,755` in a file is read as 755. Write `0.755`.
- **The time of a count.** *Counted At* is read in the time zone of the device it is entered on, and shown in that of the company. Enter a
  count on a device that is set to the company's time zone.
- **An AI assistant that signs in as you cannot post**, also not after your yes: it prepares the movement and you press *Post*. Whoever holds
  an API key can, so [connect it by signing in](src/docs/erp_basics_agents.md). That needs an `https://` address or a private IP address.
  What the assistant reads goes to the company that runs it.
- **200 lines at once.** *Edit* refuses to save when 200 lines or more were changed or added in it; 199 are fine. Save in between, or import
  the lines.
- **A new code** for an item with many batches takes a moment, up to 10 seconds with 1,000 of them.
- **On a Chinese screen** the goods inside a message that names several are listed in English, and the low stock notices are in English.

### If you installed HotERP before the first release

What ran until then were commits for evaluation. These steps are for commits from `fa64f5f` (2026-12-24) on, and keep your data. With an older
one, start anew: enter what is on hand as opening stock. Reversals and returns from before that commit would not be right any more.

In the directory of HotERP, in this order:

1. **Save the attached files while the old version still runs.** Until 2026-12-24 they were kept inside the container, and an update deletes
   them: `docker compose exec -T app tar -cC .objectstack/data uploads > backup-files.tar`. If it answers `No such file or directory`,
   nobody has attached any, and step 4 falls away. Check that `tar -tf backup-files.tar` lists your files.
2. **[Back up](https://hoterp.ai/docs/run/backup) the database.**
3. If people open HotERP at another address than `http://localhost:8080`, set `OS_BASE_URL` in `.env`. Then `git fetch --tags`,
   `git checkout` with the tag of the first release, and `docker compose up -d --build`.
4. `docker compose exec -T app tar -xC .objectstack/data < backup-files.tar`

Afterwards:

- If `OS_LOCALIZATION_TIMEZONE` is set on the server, remove it and choose the time zone in **Setup**, under **Company Settings › Language &
  Region**.
- **On Hand** and **Reorder Levels** are now in the order of the item codes. The hourly check fills the code in, on 500 rows of On Hand each
  hour; until then those rows stand together at one end of the list, and the first posting that moves them takes longer: up to 10 seconds
  for a receipt of 500 lines, and 16 for a transfer.
- Whoever may post counts now enters quantities with **Edit** on the count.
- A batch that was created for an item that is not kept in batches stays, and no movement and no count takes it.
- Programs that write lines through the API send a barcode as `scanned_barcode`.
