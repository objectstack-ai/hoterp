---
title: Held Goods
description: What happens to goods that are not OK.
order: 3
---

# Held Goods

Goods that are not OK are **held**: they are still on hand, but nobody can issue, deliver, transfer or reserve them until a quality manager has decided
what becomes of them. **Quality › Held Goods** lists what is not decided yet, the oldest first.

Goods are held in two ways:

- An inspection is finished with a rejected quantity: see [inspecting goods](./erp_quality_inspections.md).
- Somebody finds broken goods on the shelf and puts them aside.

Pieces that were rejected at an operation of a work order are listed here too, with their **Work Order** and **Operation**: see
[Pieces at an Operation](#pieces-at-an-operation).

Nobody can delete held goods, not even the owner of the installation: the goods would stay blocked with nothing to decide about. If they are right after all, a
quality manager presses **Good after All**.

## Putting Goods Aside

Stock clerks, stock managers, inspectors, quality managers and whoever fetches materials can do this, also on a phone in the warehouse.

1. Open **On Hand** and the row of the item, in the right warehouse and batch.
2. Press **Hold Goods**. Enter the quantity and the reason, and say what is wrong. Pictures help whoever decides.
3. Press **Hold**. Then press **Print Label** on the held goods and put the label on them, so that everybody sees it.

You can hold no more than what is **Usable Here**. Goods that are reserved for an order can be held all the same: they are broken, whoever wants them. The
answer says when more is reserved in this warehouse now than can be used. No order loses its reservation by itself, so look at **Reserved beyond Stock**
and decide which order waits.

To put held goods on another [shelf](./erp_stock_shelves.md#goods-that-wait-or-are-held), press **Move** on them. They stay held.

## Deciding

Only a quality manager decides. Open the held goods and press the button for what becomes of them:

| Button | What happens to the goods |
|---|---|
| **Good after All** | They were right. They can be used at once, and no longer count as not OK. |
| **Use as Is** | They are not right, but good enough. They can be used at once. Say why. |
| **Inspect Again** | They were repaired or sorted. They wait for a new inspection, by the plan of the first one or another that you choose. |
| **Scrap** | They leave the stock at once. HotERP posts an issue with the reason **Scrap**, dated today. |
| **Return to Supplier** | You get the draft of a return. They stay held until it is posted. |
| **Rework** | You choose a released work order and get the draft of an issue for it. They stay held until it is posted. |

Leave **Quantity** empty to decide about all that is left, or enter a part. Of 20 panels you can use 4 as they are, scrap 3 and return 13. **Left** says
what is still to be decided, and the tab **Decisions** who decided what. When nothing is left, the status becomes **Decided**.

- **Goods bought for a sales order or a work order** are reserved for it as soon as they are **Good after All** or used **as is**, as far as the order still needs them.
- **Not OK in the End** is what was held less what was good after all. It is what counts against the supplier.
- **Cause** and **What We Change** can be written at any time with **Edit**, also when everything is decided.
- Nothing is decided by itself, however long the goods are held.

## Pieces at an Operation

Pieces that the workshop made and an inspector rejected are in no stock yet. They stay at their operation, and most of the buttons do the same there:

| Button | What happens to the pieces |
|---|---|
| **Good after All**, **Use as Is** | They go on to the next operation. After the last one they come into stock at once, dated today, and are reserved for the order they were made for. |
| **Inspect Again** | They were repaired at the operation. They wait for a new inspection, and go on when it is finished. |
| **Scrap** | They count as **Scrapped** at the operation, which can make as many again and needs materials for them. No document is posted. |

The work order has to be released. While it is changed, release it first. It cannot be finished before everything that is held is decided.

**Were pieces scrapped by mistake?** Open the tab **Decisions**, then the decision, and press **Take Back**. The pieces are held again. When others have been made
in their place already, the order has no room for them: ask Production to raise its quantity, or leave them scrapped.

**A supplier has worked on them.** Pieces that came in with a receipt for outside work are open on the purchase order again after **Scrap**, unless **Scrapped Pieces Are Paid** is ticked there, and
**Take Back** undoes that. The purchase order has to be confirmed or closed for both. See [When the Pieces Are Inspected](./erp_making_outside_receiving.md#when-the-pieces-are-inspected).

## Returning Goods to the Supplier

**Return to Supplier** makes a draft and opens it:

- **The goods came for a purchase order.** The draft is a return of their receipt. Tick **A Replacement Is Wanted** if others are to follow: the goods are
  then open on the order again when the return is posted. If the order is closed, HotERP makes the draft without a replacement and says so.
- **Any other goods.** The draft is a stock movement with the reason **Returned to Supplier**. Leave **Supplier** empty for the one they came from. Choose
  one if none is known.

**Print Complaint** on the held goods makes the letter that goes with them.

A stock clerk or a stock manager posts the draft when the goods are on the van. Until then they are held. A stock manager can delete the draft, and
a stock clerk a line of it.

Do only five of eight fit in? Lower the quantity on the line and post. The other three stay held, and **Return to Supplier** makes a draft for them when you
press it again.

**Good goods and held goods go back separately.** **Return** on the receipt offers only what is good or was never inspected. What waits for inspection or is
held of that receipt goes back from the held goods alone. Of 100 panels with 8 held, **Return** offers 92.

**More is held than the receipt has left.** This happens when a scrapping was reversed after everything else had gone back. **Return to Supplier** then offers
what is left of the receipt line. If nothing is left, HotERP names the returns of that line. You have these ways on:

- Other goods went back than the return says: a stock manager reverses that return, and you enter what really went.
- The goods stay with you: press **Use as Is** and say why, or **Scrap**.

The line on the draft belongs to the held goods. So its item and batch stay, its quantity can only be lowered, and the document keeps its type, its reason
and its warehouse. The date and the note can be changed as usual.

**Can other goods go on the same draft?** That depends on what the draft is:

- **A return of a receipt** takes no other lines. What else goes back of that receipt goes on a return of its own: press **Return** on the receipt.
- **A stock movement** does. Add a line for the other goods. It takes them from what is usable, not from what is held.

## Reworking Goods

**Rework** is for goods in stock that are taken apart, repaired or made again in the workshop. Their work and what they cost are then those of a work order.

1. Production enters a [work order](./erp_making_work_orders.md) for what is to come out of it, and releases it. To repair 3 desks, make an order for 3 desks without a bill of
   materials, with **1** desk as its material, issued by hand.
2. Press **Rework** on the held goods and choose this order. HotERP makes the draft of an [issue](./erp_making_materials.md) and opens it.
3. Whoever fetches the goods posts the draft: somebody who fetches materials, a stock clerk or a stock manager. Until then they are held, and no issue written by hand takes them.
4. Report the order as any other. If the item has an inspection plan, what was made waits for a new inspection.

If the goods are not among the materials of the order, posting adds them, with nothing planned. The other materials, such as glue and new screws, are issued with **Issue** on the order.
What is reserved for the order stays reserved, as far as it still needs it.

As with a return, the line belongs to the held goods. Its item and batch stay, its quantity can only be lowered, and the issue keeps its order and its warehouse.

**The workshop brings some of it back?** Nobody has said that it is good, so it is held again. Press **Return** on the work order: what came from held goods has a line of its own
there, on which **Held Goods** is filled in. Lower it to what is really there and post the draft. The goods are on the same held goods as before, also when everything on them was decided already.
**Left** goes up, and the decision **Rework** goes down. When all of it is back, that decision is marked **Taken Back**. Then decide again. See
[Bringing Something Back](./erp_making_materials.md#bringing-something-back).

What does not need a work order, such as sorting the goods or tightening a screw, needs no **Rework** either: do it, then press **Inspect Again**.

## When Something Was Wrong

- **A return, a scrapping or a rework that did not happen.** A stock manager presses **Reverse** on the document that the tab **Decisions** names. The goods are held
  again, and the decision is marked **Taken Back**.
- **Goods of a rework came back, and that was wrong.** A stock manager presses **Reverse** on the return. The goods leave the held goods again, and the decision is what it was before. HotERP
  refuses it when less is left there than the return brought back, because you have decided about the rest. The issue of a rework is reversed only after the returns that brought its goods back.
- **Pieces at an operation that were scrapped by mistake.** A quality manager presses **Take Back** on the decision: see [Pieces at an Operation](#pieces-at-an-operation).
- **The whole receipt was wrong.** Reverse the receipt. Its inspections and held goods are cancelled with it. If some of the held goods were scrapped,
  returned or issued already, HotERP names that document: reverse it first.
- **Good after All** and **Use as Is** are not taken back. If the goods turn out to be bad after all, press **Hold Goods** on them again.

## Messages

| Message | What to do |
|---|---|
| **Only … are left on …** | Somebody else has decided meanwhile, or the quantity is too high. Enter less. |
| **… are on these drafts already** | Drafts of a return or a rework have these goods. Post or delete the drafts that are named, or enter less. |
| **Nothing on … can go back** or **Only … on … can go back** | The receipt line has less left than is held. See [Returning Goods to the Supplier](#returning-goods-to-the-supplier). |
| **Nothing is left on …** | Everything is decided. The tab **Decisions** says how. |
| **… is cancelled, because the document its goods came with was reversed** | There is nothing to decide any more. Delete a draft that still names these goods. |
| **… was made by hand. Choose the plan …** | Goods that somebody put aside have no plan yet. Choose one under **Inspect Again**. |
| **Choose the supplier who gets the goods back** | HotERP does not know where the goods came from. Choose a supplier. |
| **… so it can only be less** | The quantity of a line for held goods cannot go up again. Delete the line and press the button that the message names on the held goods once more. |
| **… has not been released yet. Release it first.**, **… is being changed** | A rework is for a released work order. Have production release it, or choose another one. |
| **… good at … are too many** | After **Take Back** the operation would have more good pieces than the order wants, because others were made in their place. Ask Production to raise the quantity of the order. |
| **The pieces were received for …, which is being changed** | Ask Purchasing to confirm the purchase order again. Then press **Scrap** or **Take Back** once more. |
| **With these pieces … would have … received** | The purchase order is for less since the pieces were scrapped. Ask Purchasing to raise its quantity, or leave them scrapped. |
| **Only a decision to scrap pieces … is taken back** | Goods in stock that were scrapped come back when a stock manager reverses the document that the decision names. |
| **Not enough … of them are held** | The goods are there, but held. Ask the person the message names. |
| **… has taken goods from … Reverse it first** | Reverse the document that is named, then the receipt. If some goods of a rework came back, reverse that return before the issue. |
| **… can no longer be reversed: goods that … took from … came back, and somebody has decided about them since** | The receipt stays as it is. To send the goods back to the supplier, press **Return** on the receipt. Goods that came in with a stock movement are issued with the reason **Returned to Supplier**. What a customer brought back goes out to the customer again: see [Reversing a Return](./erp_sales_returns.md#reversing-a-return). |
| **… brought … back to …, so it cannot be reversed** | You have decided about these goods since they came back. The return stays. If you scrapped them, reverse the scrapping first. |
