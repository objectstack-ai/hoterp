---
title: Shelves
description: Where goods lie in a warehouse, putting them away, picking, moving and counting one shelf, and labels.
order: 7
---

# Shelves

A warehouse can have **shelves**: rooms, rows, racks or bins, whatever you call them. HotERP then says not only that 40 panels are in the main warehouse, but on which shelf
they lie, and in which order to walk past the shelves.

Nobody has to use them. A warehouse without shelves works as before, and one warehouse can have shelves while another has none. What is in the warehouse and on no shelf
is **not on a shelf**. That is never a mistake: goods can be received first and put away later.

## Entering the Shelves

Stock managers and master data keepers do this, under **Shelves** in the menu *Stock*. Everyone sees them.

1. Press **New Shelf**. Choose the **Warehouse** and enter the **Code**, as it stands on the label, such as `A-01`. A code has no spaces and at most 20 characters.
2. If the shelf stands in a row or a room, enter that one first and choose it under **Stands In**. There can be five levels.
3. Press **Create**.

Only a shelf without others in it holds goods. The row `A` holds none itself when `A-01` stands in it.

**The walking order.** HotERP lists the shelves in the order in which somebody walks past them, and prints the picking slip that way. Shelves in the same row follow each other by code,
and codes sort as text: `10` comes before `2`. So write `01`, `02` … `10`. If you walk another way, give them a **Walk Number**: those with a number come first, by number.

- **A shelf stays in its warehouse.** Its code, its name, its walk number and what it stands in can change at any time, and its goods go along.
- **A shelf on which goods have ever been** is **Used**. It gets no others in it and is never deleted. To divide it, make new shelves beside it.
- **Inactive**: nothing can be put on it any more. A shelf that holds goods stays active, and so does one with an active shelf in it.
- **To see what lies there**, open the shelf, or press **What Lies Here**: it shows the shelf with everything in it. The view **Tree** shows which shelf stands in which.
- **To load many**, import them: see [Shelves in a file](./erp_setup_import.md#shelves).

## Labels

Open a shelf and press **Print Label**. The sheet has the code in large letters, as a barcode, and where the shelf stands. It is of size A5; choose more pages on one sheet in the print window for smaller
labels. A scanner that types enters the code into the field **Shelf** of a line: open the field, scan, and press Enter once more if the list of shelves is still open. A code with letters such as `Ü` has no barcode, only the text.

## Starting With Shelves

When the shelves are entered, all goods are still *not on a shelf*, and nothing else has changed. Bring them to their shelves in one of two ways:

- **With a count.** Start a count of the warehouse. Count each item where it lies, on a line with its shelf, and enter 0 on the line that is not on a shelf. Post it before anything of these
  items leaves. The ledger then shows the whole stock once as out and once as in.
- **With transfers**, one part of the warehouse after the other: see below. The ledger shows them as *Moved Within*, and no report counts them as in or out. The lines of a transfer can be [imported](./erp_setup_import.md#opening-stock) too.

What waits for inspection or is held is put on its shelf with [Move](#goods-that-wait-or-are-held), before the count.

## Putting Away

Enter the shelf on the line of the receipt, or on the line of a conversion for what comes in, or receive first and put away later:

1. Open **On Hand** and the view **Not on a Shelf**. It lists the goods of warehouses that have shelves.
2. Tick what you put away and press **Put Away**. HotERP makes a draft transfer inside the warehouse, with a line for each, to the item's usual shelf.
3. Open the draft. Enter **To Shelf** where an item has no usual shelf, or where you put it somewhere else.
4. Press **Post**.

What waits or is held is left out. The message names the items of which nothing could be put away.

**The usual shelf** of an item is where you put it as a rule. Enter it on the page of the item under **Usual Shelves**, or on the page of the shelf under **Usually Here**, one for each warehouse. A new line that brings the item into the
warehouse proposes it, and what the workshop reports as made comes there. It is a proposal: goods can lie anywhere, and on several shelves.

## Moving Goods From Shelf to Shelf

Enter a transfer with the same warehouse on both sides. On each line **Shelf** is where you take the goods, and **To Shelf** where you put them. Leave one of them empty for what is not on a shelf.
Reservations, reorder levels and what is free stay as they are, because the goods have not left the warehouse.

## Picking

On a draft delivery, issue, transfer, [conversion](./erp_stock_converting.md) or return to a supplier press **Fill In**. In a warehouse with shelves it takes the place of *Fill in Batches* and fills in both:

1. the batch, the one that expires first coming first: see [Filling in Batches](./erp_stock_batches.md#filling-in-batches);
2. of each batch, or of an item without batches, first what is not on a shelf, then shelf by shelf in walking order.

A line is split when one place has not enough. What a line names already stays, and a transfer within the warehouse takes nothing from the shelf it puts the goods on. Then press **Print Picking Slip**: it starts with the shelf and is in walking order, with what is not on a shelf at the top. The
picking list of a work order has the lines of its drafts in the same way. If you took the goods from another shelf, correct the line before you post.

A line without a shelf takes what is *not on a shelf*, and nothing else. When that is not enough, the message says on which shelves the item lies.

Materials that are [taken when reported](./erp_making_materials.md) come from the shelves in the same order by themselves.

## Counting One Shelf

Start a count and choose the **Shelf** as well. **Load Stock** then lists only what lies there, and in the shelves in it. Others can go on working at the other shelves. In a
count of the whole warehouse each item has a line for each shelf, in walking order.

Goods that lie on the wrong shelf are missing on one and found on the other. Count both, on one day.

A paper that is entered late, or a reversal, can ask you to count an item again on several shelves: HotERP cannot know on which one the goods lay that day.

## Goods That Wait or Are Held

They do so on their shelf, and a transfer does not take them. Open the inspection or the held goods and press **Move**: all that waits on it, or is left on it, goes to the other shelf and stays as it was. Stock clerks, stock
managers, inspectors and quality managers can do this. To move a part, **Split** the inspection first.

Lines that take held goods, such as a scrap or a return of them, name no shelf. HotERP takes the goods from where the hold says they are.

## When You Reverse

A reversal works on the shelves of its original. If you received goods and have put them away since, they are not where the receipt left them. The message says where they are. Reverse the transfer that put them away
first, or bring them back with another.

| Message | What to do |
|---|---|
| **Not enough … on …** or **… not on a shelf** | The line takes more than lies there. The message says where the item lies. Press **Fill In**, or correct the shelf. |
| **Other shelves stand in …** | Goods lie only on a shelf without others in it. Choose one of those. |
| **… is inactive** | Nothing can be put there. Choose another shelf, or make it active again. |
| **Goods have been on …** | It gets no others in it. Make a new shelf beside it. |
| **… still holds stock** | Move its goods first, then make it inactive. |
| **A transfer within …** | Both sides of a line are the same place. Enter another **To Shelf**. |

## To Stop Using Shelves

Move everything off the shelves, with transfers whose **To Shelf** is empty, and make the shelves inactive. The warehouse then works as one without shelves.
