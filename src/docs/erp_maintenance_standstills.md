---
title: Standstills
description: How long a machine could not be used, and why.
order: 5
---

# Standstills

A **standstill** is a time during which a machine could not be used, from one moment to another. HotERP keeps them for every machine, so
that you see which one costs you the most time.

A machine that stands still shows **Standing Still Since** on its page, and its jobs come first in the lists of unfinished jobs. All
standstills are under **Standstills** in the menu, and those of one machine on its page.

## When a Machine Stops

- **It is broken.** Press **Report a Fault** on the page of the machine and say that it stands still, and since when. That makes a repair
  job and begins the standstill, with the cause *Breakdown*. See [Maintenance Jobs and Repairs](./erp_maintenance_jobs.md).
- **It has to stop for maintenance.** Say so when you press **Start** on the job. The cause is then *Maintenance*.
- **For another reason, or without a job.** Press **Stands Still** on the page of the machine. Choose the **Cause**, and enter **Since** when it
  did not stop just now. Technicians and maintenance managers see this button.

A machine has one standstill at a time. When two people report the same machine, there are two repair jobs and one standstill, and it
keeps the time and the cause of the first.

## When It Runs Again

- **With a job:** say so when you press **Finish** or **Cancel** on the job, and since when. If you do not say it, the machine goes on
  standing still.
- **Without a job:** press **Runs Again** on the page of the machine. Leave **Since** empty for now.

A machine that is made inactive no longer stands still from that moment on.

Times are kept to the minute. A standstill that ends in the minute it began is not kept, so a **Stands Still** that you pressed by mistake
is gone when you press **Runs Again** at once.

## Past Standstills and Corrections

A maintenance manager can enter what nobody noted at the time, and correct what is wrong.

- **To enter one**, open **Standstills** and press **New Standstill**, on a phone the round **+** at the bottom right. Choose the machine and
  the cause, and enter **From** and **To**. With **To** left empty, the machine stands still from then on.
- **To correct one**, open it and press **Edit**. If you empty **To**, the machine stands still again.
- **To remove one**, open it and choose **Delete** in the menu with the three dots.

Two standstills of a machine cannot overlap. One may begin in the minute in which another ended.

⚠️ **Enter times on a computer or phone that is set to the time zone of your company.** HotERP reads the time you type in the time zone of the
device, and shows it in that of the company. When the page shows another time than you typed, set the device to the company's time
zone, reload the page and correct the time.

## Hours

**Hours** is the time that passed, nights and weekends included, with two decimals: 200 minutes are 3.33 hours. From 20:00 to 08:00 is 12
hours, but 11 in the night the clocks go forward and 13 in the night they go back.

While a machine still stands still, the hourly check brings its hours up to date. They are empty until the first check.

## Standstills by Month

The report **Standstills by Month** shows for each month and machine:

- **Hours**, added up,
- **Breakdowns**, how many standstills had the cause *Breakdown*,
- **Standstills**, how many there were with any cause.

A standstill counts in the month in which it began, with all its hours, also when it lasted into the next month. The months are those of
your company's time zone. A machine that did not stand still in a month can be listed with zeros. **Export** saves the report as an Excel
or CSV file.

## Messages

| Message | What to do |
|---|---|
| **… has been standing still since …** | Somebody was quicker, and the standstill is already kept. If the time is wrong, ask a maintenance manager to correct it. |
| **… is not standing still** | It has been ended already. Reload the page. |
| **… already stood still from … to …** | The times overlap another standstill of the machine. Enter other times, or have the other one corrected. |
| **… is later than now** | Correct the time. If it is right, the device is set to another time zone than the company. |
| **The standstill of … cannot end at …** | The end has to be later than the beginning. Check both times. |
| **… is inactive** | An inactive machine does not begin to stand still. A past standstill needs both its times. |
| **Many people are changing … right now** | Try again. |
