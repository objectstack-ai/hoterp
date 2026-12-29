---
title: Suppliers' Bills
description: Entering the paper of a supplier, comparing it with what was ordered and received, and paying it.
order: 6
---

# Suppliers' Bills

A supplier sends a bill, and somebody has to see whether it is right: is this what we ordered, did it come, and is that the price? **Bill** writes a draft of what came and is not billed yet, at the prices
of your orders. You set it against the paper. HotERP posts it only when both come to the same total.

Accounts can press **Bill**, **Credit**, **Post** and **Pay**. What goes beyond the order is accepted by Purchasing or an accounts manager. Only an accounts manager can press **Reverse**.

Whoever enters suppliers' bills and credits sees what goods cost. Both positions of Accounts do. A [permission set of your own](./erp_setup_roles.md#permission-sets-of-your-own) needs the capability for it.

## From the Paper to a Posted Bill

1. Find what the paper is for: open the purchase order or the receipt and press **Bill**. For several orders or receipts on one paper, tick them in their list and press **Bill** there. All that came and is
   not billed yet stands under **Money › Received, Not Billed**.
2. The new draft opens by itself. If you pressed **Bill** on the page of an order or a receipt, a window stands above it: press **Close**. When there are several drafts, or HotERP has something to tell you
   about them, only the window comes: open each draft under **Suppliers' Bills**. Enter **Their Bill Number**, the **Bill Date** and the **Total on the Paper**, with tax.
3. Compare the lines with the paper and change what is different.
4. Press **Post**. From then on you owe the total.

**When the month of the paper is closed already**, enter a **Bill Date** in a month that is still open, and after it the **Due Date** from the paper. HotERP counts the due date from the **Bill Date**, so without
this it would be too late. The due date cannot be before the bill date: for a paper that was due earlier, enter the bill date itself.

From a receipt, the draft has what that receipt brought and what is still here. From an order, it has everything that came for it. What another draft holds already is left out.

Goods that still wait for inspection, or are held because their inspection found them not OK, are on the draft too, because the supplier bills what they sent. The answer of **Bill** names those lines, with the inspection or the
hold of each, and you decide whether to pay before that is settled. More about them: [Held Goods](./erp_quality_held_goods.md).

The same number is posted only once for a supplier, so a paper that arrives twice, by mail and by e-mail, is not paid twice. A credit may have the number of a bill.

A number that differs only in spaces, hyphens or other signs, such as *INV 1001* beside *INV-1001*, is asked about too: **Post** names the bill that has the other one, with its date and its total. If it is the same
paper, delete the draft. If it is not, tick **Another Paper** on the draft and post it. When you change the number or the supplier afterwards, HotERP asks again.

## Taking a Photo of the Paper

Open the draft on your phone and go to **Attachments**, which is under **More**. Press **Upload**: the phone offers its camera. The photo stays with the bill, also after it is posted. A PDF from an e-mail goes to
the same place. More about it: [Pictures and Attachments](./erp_basics_files.md).

## When the Paper Says Something Else

| On the paper | What to do |
|---|---|
| **Freight and other charges** | Add a line, choose a category and enter the price. |
| **A lower price or quantity** | Enter it. Nobody has to agree. |
| **A higher price, or more than came and is still to come** | Goods of an order that was closed without them count as more, and so do goods that you sent back. Enter it, then ask Purchasing or an accounts manager to press **Accept Difference** on the draft. |
| **Goods that have not come yet** | Enter the quantity on the paper. For goods that are not on the draft, add a line and choose the **Order Line**. When nothing of the order has come yet, **Bill** makes no draft: enter a new bill and do the same there. See *Billed, Not Here* below. |
| **A cent more or less** | Type the amount of the line, or the tax under **Tax by Rate**, as it stands on the paper. An amount may be off by five of the smallest unit of the currency, such as five cents or five yen, a tax by 1 percent if that is more. Beyond that, somebody has to accept it. |
| **Another tax rate** | Choose it on the line. |

**Accept Difference** counts for the bill as it stands. When it is changed afterwards, it has to be accepted again. The same holds when something new
has come up before it is posted: another bill has taken the quantity meanwhile, for example.

## Large Bills for Something Else Than Goods

What goods may cost is compared with the order. For rent, repairs or freight there is no order, so your company can say that an accounts manager looks at such bills when they are large. An accounts manager opens
**Master Data › HotERP Settings** and enters **Approve Bills Without Goods Above**, in your own currency. While it is empty, nobody has to approve a bill.

What counts is what the lines without goods come to with tax. Lines below zero are taken off, and goods do not count. A credit or an opening bill needs no approval.

The draft says under **Approval** whether one is needed, and the view **To Approve** lists those that wait. An accounts manager presses **Approve**, and then the bill can be posted. The approval holds as long as those lines come to
no more than they did, and the supplier, the currency and the kind stay as they are. A cent of tax counts too: it can move between the lines of one tax rate when a line for goods is added or deleted. It works as for [large payments](./erp_money_payments.md#large-payments-wait-for-an-approval). **Accept Difference** is something else: it is about
goods, and a bill may need both.

## Billed, Not Here

Some suppliers bill before they deliver. That is no difference as long as the goods are still to come: post the bill. **Billed, Not Here**, a view of **Money › Received, Not Billed**, lists what you were billed for and have not received, with what is
still to come and when. Look there before you pay. Purchasing finds the same view above **To Receive**. What was bought without an order is listed apart, in the view of the same name of **Money › Goods Without an Order**.

A purchase order says under **Billed** whether **Nothing**, a part (**Partly**) or **All** of it is billed: see [How Far an Order Is Billed](./erp_money_billing.md#how-far-an-order-is-billed).

## Goods Bought Without an Order

A receipt with the reason **Purchase** that names a supplier is to bill too. You find it under **Money › Goods Without an Order**, in the view **Bought Without an Order**, or press **Enter Supplier's Bill** on the receipt. The price on the draft is the
cost that was entered with the goods, or the price that you have from this supplier. A receipt that names no supplier counts as paid.

## A Credit From a Supplier

When goods went back, or will not come any more, the supplier sends a credit.

1. Send the goods back with **Return** on the receipt, or press **Close** on an order of which nothing more will come.
2. Press **Credit** on the order, or tick lines under **Money › Received, Not Billed** in the view **To Credit**. The draft has what was billed and is neither here nor still to come.
3. Enter their number, the date and the total on the paper, and press **Post**. You owe less by that.

- **The supplier gives back less than was billed**, because the goods were used, for example: type the amount that stands on the paper.
- **Only the price was too high**, and the goods stay: press **Credit** on the posted bill and choose **Price Only**. Enter the amount on the line it is for, and delete the other lines.
- **The goods were sent back with an issue**, not with **Return** on their receipt, as goods bought without an order always are: use **Price Only** as well and tick **For Goods Sent Back**. Only a line that credits a line for goods keeps the tick: saving takes it off one for a service or with a category.
- **You sent goods back whose bill is not in HotERP**, because you bought them before you changed over: enter a new bill of the kind **Credit** with one line and a category. It does not count as credited for goods.
- **A credit for nothing in particular**, such as a yearly bonus: enter a new bill of the kind **Credit** with one line and a category.

Goods that the supplier will replace are not credited.

## Paying

1. Open **Money › Payables**. **Overdue** has what should have been paid already.
2. Tick what you want to pay and press **Pay**. Choose the account that the money leaves from.
3. The new draft payments are listed, one for each supplier and currency. When there is only one and HotERP has nothing to tell you about it, it opens by itself. Check them and post them. More about it: [Payments](./erp_money_payments.md).

- **A credit** can be ticked together with bills. It is used in the payment, and you pay that much less.
- **Billed, Not Here** in the answer names the goods on these bills that you have not received, or that went back. The drafts are made all the same. Post one only if you want to pay for them now.
- **Left Out: Payments on Hold** names the suppliers that an accounts manager does not want to be paid for now, with the reason. Nothing is made for them: see [Hold Payments to a Supplier](./erp_money_payments.md#hold-payments-to-a-supplier).
- **When the credits cover the bills**, there is nothing to pay and no draft is made. The message asks you to press **Match**, which sets the credits off against the bills.

What was paid in advance for an order is taken off its bill when the bill is posted. If you do not want that, turn off **Use Deposits** on the draft. What was paid in advance then stays open. While [large payments wait for an approval](./erp_money_payments.md#large-payments-wait-for-an-approval), only an
accounts manager can write it off.

**One bill** can also be paid from its own page: press **Pay** there. The draft payment opens, for what is still open on the bill.

## Is It Paid?

The list **Suppliers' Bills** says it in the column **Payment**, beside the status: a bill that is paid stays *Posted*. The column is empty on a draft, on a credit and on what nobody owes. On a phone, it stands on
the card. The list of bills to customers has the same column.

For more, open the bill. Below its head, **What Is Open** says how much is still open and whether the bill is *Open*, *Partly Paid* or *Paid*. What a credit took off is under **Credited**, not under **Paid**, and a bill
that only credits settled says *Credited*. The table below names each payment, credit and deposit that was set against the bill, with its date and amount. A bill to a customer says the same.

## After Posting

A posted bill does not change any more. You can still press **Change Due Date**, when the supplier gives you more time. **Correct** is for a bill with a mistake on it: it
reverses the bill and opens a draft with the same content, see [Correcting a Posted Document](./erp_basics_correcting.md). **Reverse** is for a bill that should never have been entered: it writes a second document with
the opposite amounts, and the goods are to bill again. A bill that has a credit is reversed after its credit.

A receipt can be reversed also when its goods are billed. They are then listed under **Billed, Not Here**, until they come or the supplier credits them.

## Goods You Do Not Expect a Bill For

Some goods were billed in your old system, or are a gift. An accounts manager ticks them under **Received, Not Billed**, presses **Settled Outside** and writes in the note why. The draft that comes out is
posted like a bill, but you owe nothing for it. Enter the price at which it was billed there, or zero for a gift.

## What You Owed on the First Day

Enter each open bill of your old system as a new bill of the kind **Opening**: the supplier, the day you start with HotERP as the bill date, the supplier's number, when it is due, and what is still open. When the
supplier owes you, enter an amount below zero. An accounts manager posts it.

For many of them, open **Money › Bills from Suppliers**, press **Import** and choose a file with one row for each. Name the columns exactly as here:

```csv
Supplier,Their Bill Number,Kind,Bill Date,Due Date,Currency,Opening Amount,Note
S-1,OA-87204,Opening,2026-12-01,2026-11-20,USD,318.40,
S-1,OA-87311,Opening,2026-12-01,2026-12-15,USD,1250.50,Half of it is paid
S-1,OA-C-12,Opening,2026-12-01,,USD,-75,They owe us this
```

- **Supplier** is the code, in capitals. **Their Bill Number** is the number on the paper, in capital or small letters. A row without a number is refused.
- **Bill Date** is the day you start with HotERP, in every row. A row without one is refused.
- The same file can be imported again after a correction: an opening bill with the same supplier and number is changed while it is a draft. A posted one is not. Two rows with the same supplier and number are both refused: keep the
  right one.
- **An opening bill that was wrong** and is posted already: reverse it and enter the right one by hand, with the same number. The import would find the reversed one, and refuses the row.
- **Kind** is Opening in every row. A row of another kind is refused.

How an import works, and why decimals need a point: [Importing From a Spreadsheet](./erp_setup_import.md). Then tick the drafts in the list and press **Post**. Compare the total of what is open with your old system.

## When a Bill Is Not Posted

The message names the line and what to do. The most frequent ones:

| Message | What to do |
|---|---|
| **The total on the paper is …, and here it is …** | Look for the line that differs, or for freight that is missing. |
| **… already has …** | This paper has been posted before. Delete the draft. |
| **… Only spaces, hyphens or other signs differ** | A bill with almost the same number is posted. If it is this paper, delete the draft. If not, tick **Another Paper** and post it. |
| **… on a draft that is not an opening bill** | Comes from an import. Somebody has entered this paper by hand, as a bill or a credit. Keep one of the two: delete that draft, or leave the row out. |
| **… can press Accept Difference** | The bill asks for a higher price than the order, or for more than came and is still to come. Purchasing or an accounts manager looks at it and accepts it. |
| **… needs the permission See and enter costs** | You may enter bills, but not see what goods cost. Ask an administrator for the position **Sees Costs**. |
| **… The accounts manager can press Approve on it** | The lines without goods come to more than your company lets through without an approval. Ask an accounts manager. |
| **… is being changed** | Somebody has reopened the order. Ask Purchasing to confirm it. |
| **the unit of … held … when the line was saved and holds … now** | Somebody corrected how much the unit holds. Look at the quantity and the price on the line, and save it again. |
| **At most … can be credited** | The others are here, and have to go back first: with **Return** on the receipt of an order. Goods bought without an order have no **Return**: they go back with a stock movement, and are credited with **Price Only**. |
| **No exchange rate** | Ask an accounts manager to enter the rate of the currency for the day of the bill. |
