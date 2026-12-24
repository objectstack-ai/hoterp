---
"hoterp": minor
---

Files attached to movements and pictures of items are kept when the containers are created again, and the README's backup includes them. The README also says how to restore.

**Before this update, save the files you have.** Until now they were kept inside the container, and the update deletes them. In the directory of HotERP:

1. While the old version still runs: `docker compose exec -T app tar -cC .objectstack/data uploads > backup-files.tar`. If it finds no `uploads`, nothing was attached, and you can skip step 3.
2. Update: `git pull`, then `docker compose up -d --build`.
3. `docker compose exec -T app tar -xC .objectstack/data < backup-files.tar`
