---
title: Sending Pieces and Materials
description: What goes to the supplier, and what is there now.
order: 10
---

# Sending Pieces and Materials

The supplier needs your pieces, and often materials too, such as hangers for the coating. Both leave with one issue. **Send** makes it.

## Send

Production, stock clerks, stock managers and whoever holds *Fetches Materials* can do this.

1. Open **Outside Work** and choose **Outside: To Send**. It shows every operation of a released order that has pieces or materials to send. Open the operation and press **Send**.
2. HotERP makes a draft with the pieces that are ready, and with what is still needed of the materials of this operation, as far as it is there. When the materials lie in several
   warehouses there is one draft for each, and the pieces are on the first.
3. Press **Fill in Batches** if a material has batches. If you take fewer pieces or other quantities, press **Edit** and correct the draft.
4. Press **Post** when the goods leave. Production makes drafts, and somebody who holds one of the other three positions posts them.
5. Press **Print Shipping Note**. The paper goes with the goods. It names the supplier, the address, the confirmed purchase orders, the pieces, what is to be done to them, and the
   materials with their batches. It never shows a price.

**Pieces** are pieces of the product of the work order, as far as the operations before have brought them. They are not in stock, so an issue with 12 pieces changes no stock. Only its
materials leave the stock.

You can press **Send** again whenever more is ready. What is on a draft already is not offered a second time. To send pieces alone, or fewer than are ready, you can also write an issue by hand:
choose the work order, the **Warehouse**, the operation under **For Operation**, and the number of **Pieces**. It needs no lines.

When the first operation of an order that is reported is done outside, there are no pieces yet. Then only materials go.

The address is the supplier's **Delivery Address**, or its **Billing Address** if there is no other. HotERP writes it on the issue when that is saved, and again when it is posted. If it is wrong, have the supplier
corrected before you post. A posted issue keeps what it says.

## Which Materials Go Along

The materials that name the outside operation. One that names no operation belongs to the first operation that is reported, and goes along when that one is done outside.

When you give an operation a **Service**, HotERP sets its materials to *By Hand*, so that they are sent and not taken from the stock only when the work comes back. If a material should stay
*When Reported*, set it back after that.

**Issue** on the work order leaves these materials out, and says for which operation to use **Send**.

**Send** also leaves out what [**Rework**](./erp_quality_held_goods.md#reworking-goods) has put on a draft for them. Choose the operation under **For Operation** on that draft, and you can print a shipping note for it once it is posted.

## What Is There Now

The page of the operation shows:

| | What it counts |
|---|---|
| **Ready** | The operation before has passed them on, and the supplier has not done them yet. |
| **Sent** | Pieces that went to the supplier, without those that came back as they were. |
| **At the Supplier** | What was sent, less what came back done or scrapped. |
| **At the Supplier Since** | The date of the oldest issue of which something is still there. |
| **To Send** | What is ready and not there yet. |

**Outside: At the Supplier** lists every operation with pieces there. **Materials Out** names what was handed out for it, less what was brought back: the
materials that the work order gives to this operation. What somebody added on the issue itself counts for the first operation that is reported. On the page of an operation, the tab **Issues and Returns** lists its documents.

**Nobody posted an issue, and the pieces came back?** You can enter what came back all the same. HotERP counts these pieces as sent. Do not post the pieces later: they would
count as sent once more, or be refused. If materials went along, empty **Pieces** on the draft and post it, so that they leave the stock. Otherwise delete the draft.

## Something Comes Back As It Was

Pieces that the supplier did not do, and materials that were not used:

1. Open the work order and press **Return**. If no materials are out, write a return by hand: open **Issues and Returns**, press **New**, and choose **Return**, the work order and the **Warehouse**.
2. The draft lists what is out for the whole order. Press **Edit**, choose the operation under **For Operation**, and enter the **Pieces** that came back. Lower the lines to what really came
   back, and delete the lines of what did not.
3. Press **Post**. The materials are in stock again. The pieces are ready for the operation once more, and **To Send** shows them.

Pieces that are done do not come back this way: see [Receiving Outside Work](./erp_making_outside_receiving.md).

## A Mistake

A stock manager opens a posted issue or return and presses **Reverse**. This is for a document that should never have been posted. An issue can be reversed only as long as at least as
many pieces are at the supplier as it took along, and nothing of its materials has come back. If there are fewer, first reverse what brought them back.

## Materials That Always Lie at the Supplier

If a supplier keeps a stock of your material for a long time, make a [warehouse](./erp_setup_master_data.md) for it. Bring the goods there with a transfer. On the bill of materials, set the material to *When Reported*
and choose this warehouse. It then leaves that warehouse when the work comes back, **Send** does not offer it, and you can count what lies there like any other stock.

This is not possible for a material with batches: it is always *By Hand*, because somebody has to say which batch was used.

## On a Phone

Open **Outside Work**, choose the operation and press **Send**. The draft opens by itself. **Post** and **Print Shipping Note** are on its page, or behind the three dots.

## What the Messages Mean

| Message | What to do |
|---|---|
| **No pieces are ready for …** | The operation before has passed on nothing that is not sent yet. Report that operation first. Pieces that wait for inspection or are held are not passed on either. |
| **… needs no more materials** | Everything went already, or no material of this operation is *By Hand*. |
| **These drafts already hold what can go** | Post those drafts, or delete them if nobody needs them. |
| **These materials are not in the stock, or are reserved** | Receive them, or bring them to the warehouse that the order takes them from. |
| **These materials wait for inspection**, **… are held**, **… are of a blocked batch** | Nobody can use them yet. Ask whoever inspects or decides about them. |
| **… pieces are too many for …** | The operation before has not passed on that many, or some of them went already. Correct the pieces, or report the operation before. |
| **… pieces cannot come back** | There are fewer at the supplier. Correct the pieces. |
| **… names no service, so nothing is sent for it** | Choose the operation that the supplier does. |
| **… cannot be reversed: its pieces would be sent again, and … names no service any more** | You are reversing a return, and the operation is done in the house by now. Press **Reopen** on the work order, name the service again, press **Release**, and then reverse the return. |
| **… is the first operation … that is reported** | There are no pieces yet. Leave **Pieces** empty. |
| **… cannot be reversed: … have been sent for …. Bring them back first.** | You are reversing a report whose pieces are at the supplier. Post a return with these pieces, or reverse the issue, and then reverse the report. |
