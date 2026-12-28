---
title: Back Up and Restore
description: Three files that hold everything, how to make them, and how to come back from them.
---

⚠️ **Not for the preview version.** It is for trying only, and is started with `pnpm dev`, as under [Try the Demo Company](/docs/try). The steps on this page belong
to an installation with Docker, which comes in a later version.

A backup is three files, and a copy of `.env`. Its secrets belong to them: without it nobody can use the backup fully.

## Back Up

In the directory of HotERP. HotERP keeps running. A file that cannot be written leaves the one before it as it was; when that happens, do both
again, so that all three are from the same day.

```bash
(
  umask 077 # the files hold your data and the hashes of passwords: only you may read them
  set -e    # a file that cannot be written ends this with an error
  docker compose exec -T db pg_dump -U objectstack hoterp > backup.new
  mv backup.new backup.sql
  git rev-parse HEAD > backup-version.txt
  docker compose exec -T app sh -c 'mkdir -p .objectstack/data/uploads && tar -cC .objectstack/data uploads' > backup.new
  mv backup.new backup-files.tar
)
```

| File | Holds |
|---|---|
| `backup.sql` | the database: everything you entered |
| `backup-files.tar` | attached files and pictures |
| `backup-version.txt` | the version of HotERP that made them |

- **Copy the files and `.env` to another machine.** A backup on the same disk is lost with it.
- **Do it every day**, by itself if you can, and keep more than the last one: each run replaces the files. A program that runs it at night sees
  from the exit code whether all three were written, so let it tell you when they were not.
- **Try a restore once**, on another machine, before you rely on it.

## Restore

Clone HotERP on the new machine and put the old `.env` and the three files into the directory. Do not create new secrets. The database must be
empty. ⚠️ Where HotERP has run already, `docker compose down -v` comes first, and deletes what is there.

Restore with the version that made the backup, and update afterwards. Without a `backup-files.tar`, leave out its line.

```bash
git checkout "$(cat backup-version.txt)"
docker compose up -d --wait db
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U objectstack hoterp < backup.sql
docker compose up -d --build
docker compose exec -T app sh -c 'mkdir -p .objectstack/data && tar -xC .objectstack/data' < backup-files.tar
```
