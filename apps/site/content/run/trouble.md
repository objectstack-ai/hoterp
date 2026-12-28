---
title: When Something Is Wrong
description: What to look at first when HotERP does not start, nobody can sign in, or nothing is checked.
---

Start with these commands, on the server:

```bash
systemctl status hoterp postgresql --no-pager    # are both active?
sudo journalctl -u hoterp -n 100 --no-pager      # what did HotERP say last?
curl http://localhost:4002/api/v1/ready
```

The last command answers `"status":"ready"` when HotERP and its database work. After a start this takes about half a minute.

| What you see | What to do |
|---|---|
| The page opens, and signing in fails for everyone | People use another address than HotERP knows. See [Address and HTTPS](/docs/run/address). |
| Signing in fails for one person | Under **Users** in **Setup**, look whether they are banned. If not, set a new password. |
| Someone signs in and cannot do their work | They hold no position. See [Who May Do What](/docs/setup/roles). |
| Nothing answers at port 4002, and the log says `Port 4002 is in use, using port 4003 instead` | Another program holds the port, or HotERP was started a second time by hand. Stop that one, then run `sudo systemctl restart hoterp`. |
| HotERP is away for half a minute and comes back | It ended, and the server started it again. See in the log what stands before the start, and tell us. |
| *Post* on a document with hundreds of lines ends with *timed out* | Nothing of it is posted. Add the line `OS_SANDBOX_WALL_CEILING_MS=120000` to `/opt/hoterp/app/.env`, run `sudo systemctl restart hoterp`, and post again. |
| Nothing runs low although it should | See [If Nothing Is Checked](/docs/stock/low#if-nothing-is-checked). |
| Movements land on the wrong day, or no count can be posted | The time zone is wrong. Choose it in **Setup**, under **Company Settings › Language & Region**. If that page does not let you choose, the server sets `OS_LOCALIZATION_TIMEZONE`: correct or remove the line in `/opt/hoterp/app/.env`, then run `sudo systemctl restart hoterp`. |
| Pictures and files are gone | They lie in `/opt/hoterp/app/.objectstack/data/uploads`, and that folder was deleted or HotERP was installed anew. Bring them back from the [backup](/docs/run/backup). |

## Start Afresh

With an empty database, for example because the currency was chosen wrong. ⚠️ This deletes everything that was entered, for good:

```bash
sudo systemctl stop hoterp
sudo -u postgres dropdb hoterp
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp
sudo rm -rf /opt/hoterp/app/.objectstack/data/uploads
sudo systemctl start hoterp
```

## Ask Us

If this does not help, open an [issue](https://github.com/objectstack-ai/hoterp/issues) with the lines from the log. Take out names, addresses and
passwords first.
