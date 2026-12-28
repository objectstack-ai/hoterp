---
title: Back Up and Restore
description: One folder that holds everything, how it is made every night, and how to come back from it.
---

⚠️ HotERP is a preview version until its final acceptance. The steps on this page were tried with version 0.3.0, installed as under [Install](/docs/install).

A backup is one folder with four files:

| File | Holds |
|---|---|
| `database.dump` | the database: everything you entered |
| `files.tar.gz` | attached files and pictures |
| `env` | the settings and secrets of HotERP. Without them nobody can use the backup fully |
| `version.txt` | the version of HotERP that made it |

## Back Up

Do this once, after the installation. The first command writes a small program that makes a backup, while HotERP keeps running, and then deletes those that
are older than 14 days:

```bash
sudo tee /usr/local/bin/hoterp-backup > /dev/null <<'END'
#!/bin/bash
set -euo pipefail   # what cannot be written ends this with an error, and no older backup is deleted
umask 077           # the files hold your data and secrets: only the user hoterp may read them
cd /opt/hoterp/app
to=/opt/hoterp/backup/$(date +%F-%H%M%S)
rm -rf /opt/hoterp/backup/*.part   # what an unfinished backup left
mkdir -p "$to.part" .objectstack/data/uploads
git rev-parse HEAD > "$to.part/version.txt"
cp .env "$to.part/env"
pg_dump --format=custom --file="$to.part/database.dump" hoterp
tar -czf "$to.part/files.tar.gz" -C .objectstack/data uploads || [ $? -eq 1 ]   # 1: a file came or went meanwhile, which does no harm
mv "$to.part" "$to"
find /opt/hoterp/backup -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -rf {} +
echo "Backup written: $to"
END
sudo chmod 755 /usr/local/bin/hoterp-backup
```

The next one starts it every night at half past three, by the clock of the server:

```bash
sudo tee /etc/systemd/system/hoterp-backup.service > /dev/null <<'END'
[Unit]
Description=Backup of HotERP

[Service]
Type=oneshot
User=hoterp
ExecStart=/usr/local/bin/hoterp-backup
END
sudo tee /etc/systemd/system/hoterp-backup.timer > /dev/null <<'END'
[Unit]
Description=Backup of HotERP every night

[Timer]
OnCalendar=*-*-* 03:30
Persistent=true

[Install]
WantedBy=timers.target
END
sudo systemctl daemon-reload
sudo systemctl enable --now hoterp-backup.timer
```

Make the first backup now, and look at it:

```bash
sudo systemctl start hoterp-backup
sudo journalctl -u hoterp-backup -n 5 --no-pager   # Backup written: /opt/hoterp/backup/…
sudo ls -lR /opt/hoterp/backup
```

- **Copy the folders to another machine**, every day. A backup on the same disk is lost with it. Keep the copy where only you can read it: it holds your
  data and the secrets. Keep one of each month there for longer: a loss that nobody notices for 14 days is in every backup of this server. Only `hoterp` and
  the administrator can read the folders, so this sends one, into your home on the other machine:

  ```bash
  sudo tar -C /opt/hoterp/backup -cf - 2026-12-28-033000 | ssh you@other-machine 'umask 077; tar -xf -'   # your folder, your machine
  ```

- **Look now and then whether last night's is there.** A name that ends in `.part` is a backup that was not finished; `sudo journalctl -u hoterp-backup` says why.
- **Try a restore once**, on another machine, before you rely on it.

## Restore

On a new machine, do steps 1 and 2 of [Install](/docs/install): PostgreSQL, Node.js, the user and the empty database. Its PostgreSQL has to be of the same version as the old one, or newer. Do not create new secrets. Then copy the folder
of the backup to the new machine, into the home of your own user for example, and hand it to HotERP as `/opt/hoterp/restore`:

```bash
sudo mv ~/2026-12-28-033000 /opt/hoterp/restore   # the name of your folder
sudo chown -R hoterp: /opt/hoterp/restore
sudo -iu hoterp
```

Get HotERP in the version that made the backup. Update afterwards, not now:

```bash
git clone https://github.com/objectstack-ai/hoterp.git app
cd app
git checkout "$(cat ~/restore/version.txt)"
```

Bring back the settings, the data and the files, and build:

```bash
(umask 077; cp ~/restore/env .env)
pg_restore --no-owner --exit-on-error --single-transaction --dbname=hoterp ~/restore/database.dump
mkdir -p .objectstack/data
tar -xzf ~/restore/files.tar.gz -C .objectstack/data
pnpm install --frozen-lockfile
pnpm build
```

```bash
exit
```

If the new machine has another address, [change it](/docs/run/address#the-address) in `.env`. Then do step 4 of [Install](/docs/install), sign in with your old
password, and look at **On Hand**, at one or two documents and at a picture. Set up the backup of the new machine too, and delete `/opt/hoterp/restore`.

⚠️ **When you only try a restore**, the copy works like the original: it runs its jobs, and sends mail if yours does. Stop it when you have seen enough, with
`sudo systemctl disable --now hoterp`.

### Go Back on the Same Machine

This throws away everything that was entered since the backup. When an update went wrong, for example:

```bash
sudo systemctl stop hoterp
sudo ls /opt/hoterp/backup   # choose one
```

```bash
sudo rm -rf /opt/hoterp/restore
sudo cp -a /opt/hoterp/backup/2026-12-28-033000 /opt/hoterp/restore &&   # the name of your folder
sudo -u hoterp pg_restore --file=/dev/null /opt/hoterp/restore/database.dump &&   # can it be read?
sudo -u postgres dropdb hoterp &&   # ⚠️ deletes the database of HotERP
sudo -u postgres createdb --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp &&
sudo -iu hoterp
```

When one of these lines ends with an error, the ones after it do not run. Repair the cause, such as a wrong name, before you go on. Your prompt begins with
`hoterp@` when all went well:

```bash
cd app
mv .objectstack/data/uploads ".objectstack/data/uploads-$(date +%F-%H%M%S)"
git checkout "$(cat ~/restore/version.txt)"
```

Go on above with *Bring back the settings, the data and the files, and build*, and after `exit` start HotERP: `sudo systemctl start hoterp`. When everything is there again, delete `/opt/hoterp/restore` and the
folder `uploads-…` in `/opt/hoterp/app/.objectstack/data`.
