---
title: When Something Is Wrong
description: What to look at first when HotERP does not start, nobody can sign in, or nothing is checked.
---

⚠️ **Not for the preview version.** It is for trying only, and is started with `pnpm dev`, as under [Try the Demo Company](/docs/try). The steps on this page belong
to an installation with Docker, which comes in a later version.

Start with these commands, in the directory of HotERP:

```bash
docker compose ps                  # are app and db running?
docker compose logs --tail 100 app # what did HotERP say last?
curl http://localhost:8080/api/v1/ready
```

The last command answers `"status":"ready"` when HotERP and its database work.

| What you see | What to do |
|---|---|
| The page opens, and signing in fails for everyone | People use another address than HotERP knows. See [Address and HTTPS](/docs/run/address). |
| Signing in fails for one person | Under **Users** in **Setup**, look whether they are banned. If not, set a new password. |
| Someone signs in and cannot do their work | They hold no position. See [Who May Do What](/docs/setup/roles). |
| The database refuses the password after a new installation | `.env` was made again, and its secrets no longer fit the database. Put the old `.env` back. |
| Nothing runs low although it should | See [If Nothing Is Checked](/docs/stock/low#if-nothing-is-checked). |
| Movements land on the wrong day, or no count can be posted | The time zone is wrong. Choose it in **Setup**, under **Company Settings › Language & Region**. If that page does not let you choose, the server sets `OS_LOCALIZATION_TIMEZONE`: correct or remove it there, then run `docker compose up -d`. |
| Pictures and files are gone after an update | They were inside the container. Bring them back from the [backup](/docs/run/backup). |
| **Post** on hundreds of lines ends with *timed out* | The server was busy for longer than the 30 seconds that a button has. Nothing was posted, and pressing again helps: see [Posting](/docs/stock/movements#posting). If it happens often, put `OS_SANDBOX_WALL_CEILING_MS=120000` into `.env` and run `docker compose up -d`: a button then has two minutes. Whoever waits for a record that somebody else is working on may also wait that long for an answer. |

⚠️ Do not run `docker compose down -v` to start afresh: it deletes all data.

If this does not help, open an [issue](https://github.com/objectstack-ai/hoterp/issues) with the lines from the log. Take out names, addresses and
passwords first.
