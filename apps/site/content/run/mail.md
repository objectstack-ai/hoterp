---
title: Mail
description: Let HotERP send links for forgotten passwords, invitations and notices.
---

HotERP works without mail. Notices are then only in HotERP itself, and an administrator sets forgotten passwords. With mail, people reset their
password themselves, and you can invite a colleague instead of handing over a password.

You need a mailbox to send from and its SMTP server, user name and password, from whoever runs your mail.

1. Open **Setup**, and there **Notifications › Email Channel**.
2. Choose **SMTP** as **Provider**.
3. Enter **Host**, **Port**, **Username** and **Password**. Leave **Use TLS** on. Without it the password crosses the network unencrypted.
4. Enter the address to send from in **From email**, and your company in **From name**. Otherwise the mail comes from *ObjectStack*, and people take
   it for spam.
5. Press **Save changes**, then **Send test email**. The page says whether the mail server took it.

The links in the mails start with the address that HotERP knows. When they lead nowhere, set the [address](/docs/run/address).
