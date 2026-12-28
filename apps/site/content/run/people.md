---
title: When Someone Joins or Leaves
description: Accounts and positions, a new password, and closing an account.
---

All of this is in **Setup**, which an administrator opens from **All apps** on the start page.

## Someone Joins

Create the account, then give it a position. [Who May Do What](/docs/setup/roles) has the steps and says what each position allows. An account without
a position shows items and what is on hand, and can write a purchase request or report a fault. Nothing else can be done with it.

Give each person an account of their own. HotERP records who posted what, and that is worth nothing when three people share one name.

## Someone Forgot the Password

When HotERP [sends mail](/docs/run/mail), people help themselves on the sign-in page. Otherwise open **Users & Organization › Users**, the person, and press
**Set Password**. Leave the field empty to have one made. It is shown once, and the person chooses their own at the next sign-in.

By default this also signs the person out everywhere and revokes their API keys, those of an AI assistant too. For a password that was only forgotten,
turn **Sign Out Everywhere and Revoke API Keys** off.

## Someone Leaves

Open the person under **Users** and press **Ban User**. They are signed out, can no longer sign in, and their keys are refused.

- **Do not delete the account.** What they posted keeps their name.
- **They were the keeper of a warehouse?** Choose another **Keeper** in **Warehouses**. Until then the notices about what runs low go to the
  administrators.
- **They come back?** Press **Unban User**.

## You Locked Yourself Out

On the server, become the user of HotERP and set a new password, with your own address in place of `you@example.com`:

```bash
sudo -iu hoterp
```

```bash
cd app
pnpm exec objectstack user set-password you@example.com
```

It writes many lines first, and then asks for the new password twice. Leave with `exit`, and start HotERP again: `sudo systemctl restart
hoterp`. ⚠️ Until then, whoever is already signed in with this account stays signed in. After it, its sessions and API keys have ended.
