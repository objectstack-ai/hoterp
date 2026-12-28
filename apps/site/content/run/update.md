---
title: Update
description: Move HotERP to a newer version without losing anything.
---

⚠️ HotERP is a preview version until its final acceptance, and until then nobody promises that your data survives an update. The steps on this page belong to an
installation as under [Install](/docs/install). They were tried from version 0.3.0 to what was being built after it: every row of every table of HotERP was the same
afterwards.

**To the version with bills and payments.** Look at the currency under **Setup › Company Settings › Language & Region** before you update. From that
version on it stays once it is chosen, because what you bill is kept in it. If another currency than your company's stands there, correct it in the
old version first. If there is none, choose it after the update, before the first bill.

**To the version with costs of goods.** If you buy in another currency than your company's, enter its exchange rate first, under **Money › Exchange
Rates**: for today, and for the days on which your old purchase orders were confirmed. From that version on **Confirm** on such an order is refused while
there is no rate, and what you received before gets its cost from the rate of the day the order was first confirmed, or else from the first one after it.

Do it when nobody works in HotERP: it is away for some minutes.

1. Read in the [changelog](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md) what the new version asks of you.
2. Stop HotERP and make a [backup](/docs/run/backup). The last command has to say *Backup written*, with the time of now:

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

   At the end stands *Build complete*. If it does not, do not start the new version: go back to the old one, as below.
5. Start it:

   ```bash
   exit
   ```

   ```bash
   sudo systemctl start hoterp
   ```

6. After about half a minute, sign in, and look at **On Hand** and one or two documents.

What was delivered or received before you came to the version with bills stands under **To Bill** about ten minutes after the update.

⛔ Do not run the branch `main` for your company: the next version is being built there.

If the new version does not work, go back to the old one with the backup: see [Go Back on the Same Machine](/docs/run/backup#go-back-on-the-same-machine).
⛔ Not by starting the old version on the database that the new one has changed.
