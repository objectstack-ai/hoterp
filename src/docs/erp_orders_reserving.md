---
title: Reserved Stock
description: Who gets the stock that is there, and who gets what comes in.
order: 7
---

# Reserved Stock

Stock that is **reserved** is held for a line of a sales order. It is still in the warehouse, but it is not free for other orders.

**Free** is what can be used of an item in a warehouse, less everything that is reserved there. Batches that have expired cannot be used.
Stock is reserved per item and warehouse, not per batch: which batch goes out is chosen at delivery.

## When Stock Is Reserved

The field **Reserve Stock** on the order decides it:

- **When Confirmed**: Confirm takes for each line what is free, from the first line to the last. If there is less than the line needs, it takes that,
  and the rest waits.
- **By Hand**: Confirm takes nothing. Use it for an order that is not to hold stock yet, for example one for next season.

Example: 8 desks are free, and an order for 10 is confirmed. 8 are reserved and 2 wait. The next order for desks gets none.

Whoever confirms first gets the stock. When two people confirm at the same moment, no piece is promised twice.

## Reserving and Releasing by Hand

Sales and stock managers can do both.

- **Reserve**, on a confirmed order, takes what is free now, and sets the order to *When Confirmed*.
- **Release**, on the order, gives back everything it holds and sets it to *By Hand*, so that it does not take the stock again by itself.
- To release only some lines, tick them under **To Deliver** or **Reserved** and press **Release**. The order is set to *By Hand* then too. Its
  other lines keep what they have.

To give the stock of one order to another: **Release** the first, then **Reserve** the second.

## What Else Changes a Reservation

- A reopened order keeps its reservations. When it is confirmed with a lower quantity, what is too much is given back first, and then its lines
  take what is free. With a higher quantity it takes more, if there is any.
- **Close** and **Cancel Order** give everything back. After **Reopen** the order holds nothing until it is confirmed.
- Deleting a line gives back what it held.

## Who Holds What

**Reserved** in the menu lists the lines that hold stock, with the order, the customer and the date promised. Filter it by item to see who has the
desks.
