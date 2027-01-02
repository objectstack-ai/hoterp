---
title: Update
description: Move HotERP to a newer version, with a backup first.
---

⚠️ HotERP is a preview version until its final acceptance, and until then nobody promises that your data survives an update. The steps on this page belong to an
installation as under [Install](/docs/install). The update to 0.4.0 was tried with four small companies, three filled with
0.3.0, one of them with bills and payments, and one filled with 0.2.0. In these, every row of every table of HotERP was the same afterwards, but for fields that are new. The background jobs then work out the costs. After the last changes to 0.4.0 this was not tried by hand again: only the automatic test ran, which updates from 0.3.0.

**From a version before 0.3.0.** Go straight to 0.4.0, never to 0.3.0. Where `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is `true`, a background job
of 0.3.0 gives older receipt and delivery lines, posted or draft, the item and the unit of another line of the same order. What was posted before stays right
in stock and on bills, but a draft with a wrong unit posts a wrong quantity. If you have updated to 0.3.0 already, keep the backup from before, post no draft from
before that update, and update to 0.4.0: it puts these lines right, as said below. A new installation of 0.3.0 does not have this problem.

**Data from before 0.3.0: fill in *Usable Here*.** On old rows of **On Hand** this column is empty until something is posted for them, and a filter on it leaves them out. Quantities, postings and costs are right. To fill them all at once, run this after the new version has started for the first time. It was tried with a few rows only, and takes longer with many, so run it when few people work. It can be run again:

```bash
sudo -iu hoterp
cd app
pnpm exec objectstack migrate stored-expressions --object erp_stock_balance --apply --yes
exit
```

One of the last lines says how many rows were filled, such as *Wrote 5 row(s)*. The warnings before it, about services that are missing and about *schema-drift*, mean nothing here. ⛔ Do not run the command `os migrate apply --allow-destructive` that they suggest.

**To 0.4.0, the version with costs of goods.** If you buy in another currency than your company's, enter its exchange rate before the update, in 0.3.0 under **Money ›
Exchange Rates**: for today, and for the days on which your old purchase orders were confirmed. From 0.4.0 on **Confirm** on such an order is refused while
there is no rate, and what you received before gets its cost from the rate of the day the order was first confirmed, or else from the first one after it.

If you deliver more than ordered of some items, enter **May Be Delivered Above the Order By** on them right after that update. **May Exceed the Order By**
used to hold for deliveries too and holds for receipts alone from then on, and the new percentage starts at 0. The [import of items](/docs/setup/import) can fill
it in for many items at once.

**From 0.3.0, on data from before it.** A mistake of 0.3.0 gave older receipt and delivery lines the item and the unit of another line of their order, and a
receipt of outside work for two products gave all its production reports the product of one of them. 0.4.0 puts them right by itself, by a job that
begins within ten minutes of its start, when `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is `true`. Follow it in **Setup** under **Job Runs**: the job is
`erp_repair_lines`. With some hundred thousand lines it needs several runs, and those before the last say *degraded* and *Not finished yet*. No server of 0.3.0
may still run on the same data. Until the job has finished, do not post, return or reverse receipts and deliveries from before the update, and do not pick by a
picking slip of such a delivery.

When it has finished, its runs say *success*, or *degraded* with the documents and lines that you have to compare with the paper. It names what it cannot
tell and does not guess: a draft that somebody has changed since, a document that was posted in the wrong unit, and, where the audit log from before is
gone, every draft and each posted line whose unit does not follow from what was posted. Without that log, a posted line whose unit was deleted from the item
since gets the unit that holds the same. Without that log the job cannot see a line that was posted in the wrong unit during 0.3.0, or one that says another
unit of its item that holds the same: it leaves both and does not name them. Of more than 200 lines it names the documents alone. Where somebody used **Fill in
Batches** on a draft while its unit was wrong, the quantity is wrong too: the job names that line and the lines that the button split off it. For 30 days every
run names them again, also those that you have put right meanwhile. A line whose unit was wrong when it was posted has moved the wrong quantity of stock: reverse the document and enter it again.

Do it when nobody works in HotERP: it is away for some minutes.

1. Read in the [changelog](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md) what the new version asks of you.
2. Stop HotERP and make a backup. This needs the program of [Back Up and Restore](/docs/run/backup): set it up first if you have not. The last command has to say *Backup written*, with the time of now:

   ```bash
   sudo systemctl stop hoterp
   sudo systemctl start hoterp-backup
   sudo journalctl -u hoterp-backup -n 5 --no-pager
   ```

3. Become the user of HotERP:

   ```bash
   sudo -iu hoterp
   ```

4. Get the new version from [Releases](https://github.com/objectstack-ai/hoterp/releases), in place of `vX.Y.Z`, and build it:

   ```bash
   cd app
   git fetch --tags
   git checkout vX.Y.Z
   pnpm install --frozen-lockfile
   pnpm build
   ```

   Near the end stands *Build complete*. If it does not, do not start the new version: go back to the old one, as below.
5. Start it:

   ```bash
   exit
   ```

   ```bash
   sudo systemctl start hoterp
   ```

6. After about half a minute, or some minutes with a very large database, sign in, and look at **On Hand** and one or two documents.

⛔ Do not run the branch `main` for your company: the next version is being built there.

If the new version does not work, go back to the old one with the backup: see [Go Back on the Same Machine](/docs/run/backup#go-back-on-the-same-machine).
⛔ Not by starting the old version on the database that the new one has changed.
