---
title: Update
description: Move HotERP to a newer version without losing anything.
---

⚠️ Until the first release nobody promises that your data survives an update from one commit to the next.

Do it when nobody works in HotERP: it is away for some minutes.

1. Make a [backup](/docs/run/backup) and check it: `tar -tf backup-files.tar` must list your files.
2. Look whether `docker volume ls` shows a volume that ends in `_uploads`. ⚠️ If there is none, attached files and pictures are still inside
   the container, and the update deletes them. Step 5 brings them back.
3. In the directory of HotERP:

   ```bash
   git checkout main # a restore leaves the directory at an old version
   git pull
   docker compose up -d --build
   ```

4. Sign in, and look at **On Hand** and one or two documents.
5. Only when there was no such volume in step 2:

   ```bash
   docker compose exec -T app tar -xC .objectstack/data < backup-files.tar
   ```

If the new version does not work, go back to the old one by [restoring](/docs/run/backup#restore) the backup.
