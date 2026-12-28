---
title: Machines and Groups
description: The register of machines, vehicles, tools and measuring devices.
order: 2
---

# Machines and Groups

**Equipment** is the register of everything that has to be kept in order: machines, vehicles, tools and measuring devices. HotERP calls
each of them a machine. A maintenance manager keeps the register, and everyone can read it.

## Entering a Machine

1. Open **Equipment** and press **New Machine**.
2. Enter a **Code** and a **Name**. The code is short and stays on the machine, such as `SAW-1`. Two machines never have the same code,
   and HotERP writes it in capitals.
3. Choose who the machine is **Maintained By**. They get the faults that are reported on it, and the jobs of every plan that names no
   technician of its own.
4. Fill in what you know and press **Create**.

| Field | What it is for |
|---|---|
| Group | Puts machines together in lists and reports, such as *Vehicles*. Enter the groups first, under **Equipment Groups**. |
| Place | Where it stands, such as *Hall 2*. |
| Maker, Model, Serial Number | What the maker asks for when you order a part. |
| Bought On, Supplier | Where it came from. The supplier is there for whoever may see suppliers. |
| Under Warranty Until | The last day of the warranty. Look at it before you pay for a repair. |
| Unit of the Meter | For a machine whose hours, pieces or kilometres are read: see [Meters and Plans by Run](./erp_maintenance_meters.md). |
| Picture | So that everybody means the same machine. |

Put manuals, circuit diagrams and certificates under **Attachments** on the machine's page.

On a phone, open the machine with **Search**: its code, name or serial number will find it. Its page shows its jobs, plans, standstills,
readings and the parts that were taken for it.

## A Machine That Is Out of Use

Untick **Active** when a machine is sold, scrapped or put away. From then on

- it gets no jobs, no fault can be reported on it, and its meter is not read;
- its plans rest, and nothing on them changes;
- it is no longer in the list **Active Equipment**, but in **All Equipment**, with everything that was ever done on it.

A machine with an unfinished job cannot be made inactive. The message names the jobs: finish or cancel them first.

Tick **Active** again to bring it back. The next check then makes the jobs that have become due meanwhile, one for each plan, however long
it has rested.

## Deleting a Machine

A machine can be deleted only while nothing names it: no plan, no job, no standstill, no reading and no stock movement. That is meant for one that
was entered by mistake. For any other, untick **Active**.

## Many Machines at Once

To load machines from a spreadsheet, see [The First Machines](./erp_maintenance_start.md).
