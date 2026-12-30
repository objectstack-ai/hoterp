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
| HotERP does not open, and the log says again and again `Port 4002 is already in use` | Another program holds the port, or HotERP was started a second time by hand. `sudo ss -ltnp` shows which. Stop it: HotERP then starts by itself. |
| HotERP does not open, and the log says `Refusing to start: the home currency` | `OS_LOCALIZATION_CURRENCY` in `/opt/hoterp/app/.env` was changed. Put the old currency back: the log names it. |
| The last command answers *Data driver unavailable* | PostgreSQL has stopped: `sudo systemctl restart postgresql`. HotERP finds it again by itself. |
| HotERP is away for half a minute and comes back | It ended, and the server started it again. See in the log what stands before the start, and tell us. |
| Nothing runs low although it should | See [If Nothing Is Checked](/docs/stock/low#if-nothing-is-checked). |
| Movements land on the wrong day, or no count can be posted | The time zone is wrong. Choose it in **Setup**, under **Company Settings › Language & Region**. If that page does not let you choose, the server sets `OS_LOCALIZATION_TIMEZONE`: correct or remove the line in `/opt/hoterp/app/.env`, then run `sudo systemctl restart hoterp`. |
| Pictures and files are gone | They lie in `/opt/hoterp/app/.objectstack/data/uploads`, and that folder was deleted or HotERP was installed anew. Bring them back from the [backup](/docs/run/backup). |
| **Post** on hundreds of lines ends with *… took too long and was stopped* | The server was busy for longer than the 30 seconds that a button has. Nothing was posted, and pressing again helps: see [Posting](/docs/stock/movements#posting). If it happens often, put `OS_SANDBOX_WALL_CEILING_MS=120000` into `/opt/hoterp/app/.env` and run `sudo systemctl restart hoterp`: a button then has two minutes. Whoever waits for a record that somebody else is working on may also wait that long for an answer. |

## Start Afresh

With an empty database, for example because the currency is the wrong one. Then first put the right one into `/opt/hoterp/app/.env`, in the line
`OS_LOCALIZATION_CURRENCY`. ⚠️ This deletes everything that was entered, for good:

```bash
sudo systemctl stop hoterp
sudo -u postgres dropdb hoterp
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp
sudo rm -rf /opt/hoterp/app/.objectstack/data/uploads
sudo systemctl start hoterp
```

Register again at once, as under [Install](/docs/install): whoever registers first owns the installation.

## Ask Us

If this does not help, open an [issue](https://github.com/objectstack-ai/hoterp/issues) with the lines from the log. Take out names, addresses and
passwords first.
