---
title: Correcting a Posted Movement
description: Reversing a movement and copying one into a new draft.
order: 3
---

# Correcting a Posted Movement

A posted movement is never edited or deleted, so that everybody can see later what happened. To put a mistake right, a stock manager
**corrects** the movement, which takes it back and makes a draft with the same content, or **reverses** it, which only takes it back.

A movement that is still a draft needs none of this: change it, or delete it.

## Correcting One Wrong Line

You received 50 desks and entered 500, on a receipt of thirty lines:

1. Open the receipt and press **Correct**. Leave the date empty and confirm. The receipt is reversed, and a draft with the same thirty
   lines and the same date opens.
2. Correct the line and press **Post**.

What *Correct* does on every kind of document is on the page [Correcting a Posted Document](./erp_basics_correcting.md).

If so many of the goods have left already that fewer are there than the receipt brought in, *Correct* is refused. Enter the difference as an
issue or a receipt of its own. Or press **Copy**, post the corrected copy first, and reverse the wrong receipt after it.

## Reversing

Only stock managers see **Reverse**, on a posted movement. It posts a new movement with the same lines and the opposite effect: the
reversal of a receipt takes the goods out again, the reversal of an issue brings them back, and the reversal of a transfer moves them
back. The original keeps its lines and becomes **Reversed**, and the new one is a **Reversal**. So the movements that are **Posted** are the
ones that really happened. Each of the two shows the other: the original under **Reversed By**, the
new one under **Reverses**, which is also a column of the list of movements.

- **Date.** Leave it empty for today, or enter an earlier day. It cannot be earlier than the movement itself. A movement in a closed
  period can be reversed, as long as the date of the reversal is in an open one.
- **Quantities** are taken back exactly as they were posted, in the item's base unit. If a box held 200 screws then and holds 100 today,
  the reversal of two boxes takes back 400.
- **Supplier, customer, their document number and the note** are the same as on the original, so both are found by the same delivery
  note. The reversal shows no unit costs.
- **All or nothing.** A movement is reversed as a whole, not line by line.
- **After a count.** When goods of the movement were counted since it was posted, the message asks you to count them again: see
  [To Be Counted Again](./erp_stock_counting.md#to-be-counted-again).
- **The day of the right receipt.** When you reverse a receipt after some of its goods have left, the message may name a day and the items: there was nothing else of them on that day. Give the right receipt
  that date. With a later one, what left in between has no right cost.

What Reverse may say:

| Message | What to do |
|---|---|
| **Not enough … in …** | Some of the goods have already gone out or to another warehouse. Post the corrected movement first, or reverse what took them out. |
| **… that day would end with −3** | The date you entered is in the past, and the goods were used on a day since. Leave the date empty. |
| **… has already been reversed** | Someone else was faster. Nothing more is needed. |
| **… reverses another movement and cannot be reversed itself** | Enter the movement again: open the original and press **Copy**. |
| **… Its reversal cannot be dated earlier** | Use the movement's date or a later one. |
| **The date … is later than today** | Leave the date empty, or enter today or an earlier day. |
| **… is still a draft** | A draft has changed nothing yet. Change it or delete it. |
| **Only a stock manager reverses …** | Opening stock, found, scrap and other correct what the system holds. Ask a stock manager. |
| **Stock is closed through …** | Leave the date empty, or enter a day after the closed period. |
| **… is inactive** | The warehouse takes part in nothing while it is inactive. Whoever keeps the master data can make it active again. |

A posted count is not reversed. Count again instead.

## Copying

**Copy** is on every movement: a draft, a posted one, a reversed one or a reversal. Everyone who enters movements may use it. The new draft
opens at once. It has

- the same type, reason, warehouses, supplier or customer, their document number, the machine and its maintenance job, and the note;
- the same lines, numbered from 1;
- today's date, whatever date the original has.

Attachments stay with the original. Unit costs are copied for those who may see them. The copy is an ordinary draft: change it, add
and delete lines, post it or delete it. It is also a quick way to enter a delivery that comes every week.

A copy of the reversal of a receipt is an ordinary receipt: posted, it brings goods in. To enter a movement again, copy the original, which
has the units and costs as they were entered.

An item, batch or warehouse that is no longer in use is copied too. Posting then says what to change.
