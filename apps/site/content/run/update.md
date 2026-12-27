---
title: Update
description: Move HotERP to a newer version without losing anything.
---

⚠️ **Not for the preview version.** It is for trying only, and is started with `pnpm dev`, as under [Try the Demo Company](/docs/try). The steps on this page belong
to an installation with Docker, which comes in a later version.

From the first version on, your data stays. Until then nobody promises it.

**To the version with bills and payments.** Look at the currency under **Setup › Company Settings › Language & Region** before you update. From that
version on it stays once it is chosen, because what you bill is kept in it. If another currency than your company's stands there, correct it in the
old version first. If there is none, choose it after the update, before the first bill.

**To the version with costs of goods.** If you buy in another currency than your company's, enter its exchange rate first, under **Money › Exchange
Rates**: for today, and for the days on which your old purchase orders were confirmed. From that version on **Confirm** on such an order is refused while
there is no rate, and what you received before gets its cost from the rate of the day the order was first confirmed, or else from the first one after it.

Do it when nobody works in HotERP: it is away for some minutes.

1. Read in the [changelog](https://github.com/objectstack-ai/hoterp/blob/main/CHANGELOG.md) what the new version asks of you. Coming from a commit
   before the first version, follow the steps under 0.2.0 there: attached files need one more.
2. Make a [backup](/docs/run/backup) and check it: `tar -tf backup-files.tar` must list your files, if you have any.
3. In the directory of HotERP, with the new version from [Releases](https://github.com/objectstack-ai/hoterp/releases) in place of `vX.Y.Z`:

   ```bash
   git fetch --tags
   git checkout vX.Y.Z
   docker compose up -d --build
   ```

4. Sign in, and look at **On Hand** and one or two documents.

What was delivered or received before you came to the version with bills stands under **To Bill** about ten minutes after the update.

⛔ Do not run the branch `main` for your company: the next version is being built there.

If the new version does not work, go back to the old one by [restoring](/docs/run/backup#restore) the backup. ⛔ Not by starting the old version on the
database that the new one has changed.
