---
title: Work Orders
description: Releasing, changing, finishing and cancelling a work order.
order: 3
---

# Work Orders

A **work order** says how much of a product to make, what for it is needed, and how far the work is. Production keeps them.

| Status | What it means | What you can do |
|---|---|---|
| Draft | It is being planned. Nothing can be issued or reported for it. | Change it, **Release Order**, **Load Bill of Materials**, **Cancel Order**. Delete it if it was never released, or **Finish** it if it was |
| Released | The workshop is at it. Materials are issued and pieces reported. | **Change Dates**, **Reopen**, **Finish**, **Cancel Order** if nothing is posted for it |
| Finished | What is still open will not be made. | **Reopen** |
| Cancelled | It will never be made. This is for good. | Copy it |

**Copy** works in every status.

## Entering a Work Order

1. Open **Work Orders** and press **New**, on a phone the round **+** at the bottom right.
2. Choose the **Product** and enter the **Quantity**.
3. Leave the **Bill of Materials** empty to take the one that is active. To make the product by an older version, choose that one.
4. Choose the **Warehouse for Materials** that they come from, and the **Warehouse for the Product** that the pieces go to. **Start On** and **Due On** may
   stay empty. **May Make More By** left empty is that of the bill of materials; 0 is nothing more.
   **Start On** also decides who comes first when materials come in: see [Reserved Stock](./erp_sales_reserving.md#when-something-becomes-free).
5. Press **Create**. The draft gets its number, and the materials and operations of the bill of materials.

Now change what is different for this job: press **Edit** to add, change or delete materials and operations. The bill of materials stays as it is, and a bill
that changes later changes no order that exists.

- **Per product.** The quantity of a material is for as many pieces as **The Bill Makes**. **Planned** is what the whole order needs, with waste, and it is
  rounded up: 7 desks with 16 screws each and 5 percent waste need 118 screws, not 117.6.
- **How it is taken.** *When reported* means that the stock goes down by itself when somebody reports the pieces. *By hand* means that somebody issues it. An
  item with batches is always issued by hand, because only you know which batch it was.
- **Another warehouse.** A material keeps the warehouse that it got when it was added. Changing the one of the order counts for the materials that you
  add afterwards.
- **A single job.** For a product that has no active bill of materials the order starts empty, and you enter what it needs. The quantities are then
  for one piece. For a product that has one, save the order, then empty **Bill of Materials** and delete the materials and operations that this job does not
  need.
- **Repairs and repainting.** A material may be the product itself, issued by hand: two desks go out, are painted and come in again.

**Load Bill of Materials** starts again: it replaces all materials and operations by those of the bill of materials that the order names. Use it when you have
chosen another version. It works until the order is released for the first time.

## Making for a Customer or for Another Order

**For Sales Order Line** names the line of a sales order that you make the product for. What is reported comes into the stock and is reserved for that line at once, up to
what the customer still waits for, and nobody else gets it. This works when the line asks for this product from the warehouse that the pieces go to, and the sales order is confirmed.
To find the line, type a part of the number of the order, or of the code or the name of the item.

**For Work Order Material** does the same for a part that you make for another work order: the table tops of one order are reserved for the desks of the other. Fill in one of the two, or
leave both empty to make for the stock.

You can change both on a draft or a reopened order. An order cannot be made for its own material, and neither can two orders be made for each other's, also not over others in between: each would wait
for the other. HotERP says which orders wait in the circle.

The product of an order does not change once it is saved. Delete the draft and make a new order for the other product.

## Releasing

Open the draft and press **Release Order**. Either the whole order is released or nothing changes, and the message says all that is to be put right. Every
release raises the **Revision** by one, so that you can see whether the job sheet on the workbench is the latest. The last operation, and every operation with an
**Inspection Plan**, becomes one that is **Reported**.

**Release reserves the materials.** It takes what is free of each material that is still needed, in the material's warehouse. **Reserved** on the material shows how much. What is reserved for this order
nobody else can sell or use, and what comes in later is reserved too, when it is the turn of this order: see [Reserved Stock](./erp_sales_reserving.md). For an order that is to hold nothing yet, set
**Reserve Materials** to *By Hand* before you release it.

**What is missing does not stop a release.** The message says which of two it is. What is **not in the stock** you buy or make:
[Making or Buying What Is Missing](#making-or-buying-what-is-missing). What is **in the stock, but reserved for other orders** you
settle with whoever holds it.

An order without operations gets one, called *Make* in the language of your company. The last operation is always one that is reported, because it brings the pieces into the stock.

| Message | What to do |
|---|---|
| **The quantity … must be above zero**, **… has more decimals** | Correct the quantity of the order. |
| **… is inactive** | The product, a material, a warehouse or a work center is no longer used. Choose another one, or ask who keeps the master data. |
| **… is not reported** | A material is used at an operation that nobody reports. Mark the operation as reported, or choose another one for the material. |
| **… the inspection plan … is inactive** | Choose another plan on the operation, or ask a quality manager to make it active again. |
| **… so it is issued by hand** | Set the material to *by hand*. |
| **It is due before it starts** | Correct one of the two dates. |
| **… operations with number …** | Give each operation a number of its own. |
| **At most 200 materials** | Make parts of the product on an order of their own. |
| **It makes …, but line … of …, which it is made for, asks for …** | The line or material that the order is made for has another item now. Choose another one, or leave it empty. |
| **It is made for a material of an order that in the end waits for this one** | The order is made for a material of an order that itself waits for this one. Choose another one, or leave it empty. |

## Making or Buying What Is Missing

Two buttons on a released work order take care of the materials that are not there:

- **Make What Is Missing** makes a draft work order for each material that has an active bill of materials.
- **Request What Is Missing** makes one draft [purchase request](./erp_purchasing_requests.md) for all the rest. ⚠️ It asks for everything that is missing, also for what you could make yourself, so
  press **Make What Is Missing** first. If you did not, the message names what you could make.

Both count what this order still needs, less what is reserved for it or free, and less what is already being made, requested or ordered for it. So pressed twice, neither
asks for the same twice. Each draft names the material it is for, and what comes in is reserved for that material at once.

A draft counts with the quantity on it, also when it cannot be submitted or confirmed like that. If 10 desks are missing and a draft asks for 2.5, the new draft is for 8, and the answer names the
first one. Put that one right, or delete it. If drafts cover everything, the message also names those that have to be put right first.
What has no bill of materials is not made. If drafts already ask for a part of it, **Make What Is Missing** names them too.

Example: an order for 10 desks needs 10 tops, 40 legs and 10 lamps. 3 tops are free, and there are no legs. **Make What Is Missing** makes an order for 7 tops and names the legs and the
lamps, which have no bill of materials. **Request What Is Missing** then asks for 40 legs and 10 lamps.

Look through the drafts and release them. A draft is due on the day this order starts, and takes its materials from the warehouse that its product goes to. Once it is released, press
**Make What Is Missing** on it if its own materials have to be made too.

For a customer, Production presses **Make What Is Missing** on the confirmed sales order. It makes one draft for each line whose item has an active bill of materials, due on the day promised.
For what is low in the stock there is **Make** in **Running Low**, a view of the **Reorder Levels**: see [Ordering What Runs Low](./erp_purchasing_running_low.md#making-it-yourself).

| Message | What it means |
|---|---|
| **These drafts already cover …** | Somebody has already made or asked for it. Release, submit or confirm these drafts, or delete them and press the button again. |
| **Put the quantity right first …** | The draft asks for a quantity that the item cannot have, such as 2.5 desks. Nobody can release, submit or confirm it, so nothing comes until somebody corrects the quantity. |
| **No bill of materials is active for …** | It is bought. Press **Request What Is Missing**, or activate a bill of materials for it. |
| **Planned by need …** | The plan says when to make or order it: see [How an Item Is Planned](./erp_planning_items.md). To make it for this order all the same, enter a work order by hand and name the order on it. |

## Changing a Released Order

**Dates and note.** Press **Change Dates**. The order stays released.

**Everything else.** Press **Reopen**. The order is a draft again, but it keeps its number and everything that is issued and reported. Change it, then
press **Release Order** once more. ⚠️ Until then nothing can be issued, brought back or reported for it, so do not leave it open. **Being Changed** lists the orders that wait for
that, with who reopened them and when.

Two more desks: reopen, enter 12 instead of 10, release. Each material is then required for 12, and the next report also takes what the pieces that
are already done need more.

A reopened order keeps what is reserved for it. When it is released, what is too much is given back, and it takes what is free for the rest.

What a reopened order does not let you change:

- **The product and the bill of materials.** Change the materials and operations on the order.
- **Item and warehouse of a material that was released.** Set its quantity to zero and add a line for the other one.
- **Deleting a material that was issued, brought back or taken**, or that a draft of an issue names. From then on it also stays *when reported* or *by hand*, as it is.
- **Deleting an operation that has reports**, or no longer reporting it.
- **The last operation, once pieces are reported.** Nothing comes after it.
- **An inspection plan on an operation that is not a reported one**, once a later one has processed pieces. They went past it without an inspection.
- **A quantity that is smaller than what is done.** If 6 desks are assembled, an order for 5 is not released.

A material that is not needed any more can always be set to zero.

## Finishing

An order that is made in full is listed under **Ready to Finish**. It is not finished by itself, because materials may still come back. Bring back what is
left over, then press **Finish**. You can also finish an order of which only a part was made: what is still open is not made then.

Finish asks you to look again in two cases:

- **… have been used but not yet taken from the stock.** Pieces were reported while a material was not there. Once it is, make a report for that operation without
  pieces: it takes the material.
- **… but no … was issued.** Pieces were made without a material that is issued by hand. Usually somebody forgot to issue it.

If it is right as it is, tick **Finish Anyway**.

The message then names what is left behind: pieces that wait before an operation, materials of which more was taken than the pieces needed, and drafts
that cannot be posted any more. Work that somebody has started and not reported is taken off the list. What was still reserved for the order is free again.

What the pieces in stock are worth is put right when the order is finished: see [What a Work Order Costs](./erp_making_costs.md).

If something turns up afterwards, press **Reopen** and then **Release Order**.

## Cancelling

**Cancel Order** is for an order for which nothing is posted. Reverse its issues and reports first, or finish it. A cancelled order stays in the list, so that its
number is explained. A draft that was never released can also be deleted.

## Copying

**Copy** makes a new draft from any order: the same product, bill of materials, quantity, warehouses, materials and operations. Dates, the note and materials
at zero are left out. The materials are those of the copied order, also when there is a new version of the bill of materials. To take that one, choose it
and press **Load Bill of Materials**.

## Reading the Numbers

| On the order | |
|---|---|
| **To Make** | The quantity when it was last released |
| **Made** | Good pieces of the last operation that came into stock. Those that wait for their inspection or are held are not counted yet |
| **Open** | What is still to be made. Zero once the order is finished or cancelled |

| Of an operation | |
|---|---|
| **Ready** | Pieces that lie in front of it and can be worked on now |
| **Left to Do** | What it still has to pass on. Scrap of later operations is made again and counts here |
| **To Inspect** | Pieces it has made that wait for [their inspection](./erp_quality_inspections.md#what-the-workshop-made). The next operation does not have them yet |
| **Held** | Pieces that were rejected, until a quality manager has [decided about them](./erp_quality_held_goods.md#pieces-at-an-operation) |

The tabs **Inspections** and **Held Goods** of the order lead to them. The page of an operation has the same two tabs, for its own pieces.

| Of a material | |
|---|---|
| **Planned** | What the whole order needs |
| **Used** | What was issued and taken, less what came back |
| **Still Needed** | What the rest of the order needs. Pieces that were scrapped need it a second time |
| **Reserved** | How much of that is held for this order in the stock |
| **Owed** | Used by pieces that are reported, and not taken from the stock yet, because it was not there |
| **More Than Planned** | Used beyond what the order needs |

An AI assistant that is connected to HotERP can release and finish orders for you, and make drafts of what is missing: see [Working With an AI Assistant](./erp_basics_agents.md). It asks you first.
