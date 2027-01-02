---
title: Payments, Matching and Writing Off
description: Money that comes in and goes out, which bill it is for, and what is not paid.
order: 5
---

# Payments, Matching and Writing Off

Enter a payment when the money is on your account or in the till, and say on its lines which bills it is for. Posted, it makes the bills smaller, or closes them. What nobody has named stays open for the
customer, so nothing gets lost.

Payments of customers are under **Money › Payments Received**, payments to suppliers under **Money › Payments Made**. Both work the same way. Accounts can do everything on this page, except where it names an
accounts manager.

## A Customer Pays

1. Open **Payments Received** and press **New**.
2. Choose the customer, the day the money arrived, the money account and the amount. As the reference, enter what the bank statement or the cheque says.
3. Save, and press **Propose**. HotERP fills the lines with the open bills, the one that is due first at the top, until the amount is used up.
4. Check the lines, and change or delete what the customer meant otherwise.
5. Press **Post**. For a customer who wants it in writing, press **Print Receipt**.

When the money is for **one bill**, open that bill and press **Receive Payment**. The draft payment opens, for what is still open on the bill.

You can also enter the lines yourself: choose a bill and the amount that is for it. A part of a bill is fine; the rest stays open.

| The customer | What you do |
|---|---|
| pays **several bills** at once | One line for each. |
| pays **too much**, or does not say what for | Post the payment with fewer lines, or none. The rest is open for this customer, and you match it later. |
| takes off a **credit** | A line for the credit too, with what they use of it. The payment is the difference: bills of 800.00 less a credit of 120.00 is a payment of 680.00. |
| takes off a **discount**, or the bank keeps a charge | On the line of the bill, enter it as **Written Off**, and say why. |
| pays **in another currency than the account** has | Enter also the amount that the bank shows, in the currency of the account. |
| wants **money back** | Choose the kind **Paid Back**, and on the lines what it is for: a credit, an overpayment or a deposit. |

An amount may have as many decimals as its currency: two for USD, none for JPY.

## Money Before the Bill

A deposit is a payment for an order. On its line, choose the order instead of a bill.

When you bill the order, the deposit is used by itself: the first bill takes what it needs, and the next bills take the rest. To leave the deposit alone, clear **Use Deposits** on the draft of the bill.

The order says under **Deposits** what was paid, what of it is used and what is left. *Used* also counts what was paid back or reversed. A payment is there once it is posted. What is left is also under **Money › Receivables › Deposits**. When the order is cancelled, pay it back, or match it with another bill. Deposits that nothing will use any more are counted on the
[overview](./erp_money_lists.md#the-overview).

## Matching Later

Money has arrived without a word, or a credit is still open:

1. Open **Money › Receivables**, or **Payables** for a supplier. It lists what is open. For one customer or supplier alone, open them and press **Match**. Credits and payments are below zero.
2. Tick a bill and the payment or credit for it, on a phone after pressing **Select** in the menu with the three dots at the top. You can tick several of both.
3. Press **Match**. The bill that is due first is settled first. What is left stays open.

What you tick must be of one customer and in one currency.

## Writing Off

What will not be paid any more is written off with a reason. Then the bill is closed, and the reason stays with it.

- **While you enter the payment:** on the line of the bill, as **Written Off**.
- **Later:** tick it under **Receivables** and press **Write Off**. This writes off all that is open on it, or the **Amount** that you type. With several ticked, leave the amount
  empty: all that is open on each is written off.

*Small Difference* and *Will Not Be Paid* are for an accounts manager. While [large payments wait for an approval](#large-payments-wait-for-an-approval), so is money that was paid out and is still open, a deposit to a supplier for example, whatever the reason.

## Large Payments Wait for an Approval

Your company can say that an accounts manager looks at large payments before they are posted. An accounts manager opens **Master Data › HotERP Settings** and enters **Approve Payments Above**, in your own currency.
While it is empty, nobody has to approve a payment, unless [payments to the supplier are on hold](#hold-payments-to-a-supplier). With zero, every payment that takes money out needs an approval.

A payment to a supplier, or back to a customer, needs an approval when

- it is above that amount, converted at the exchange rate of its day,
- it is in a currency that has no exchange rate for its day,
- a line pays more in advance for a purchase order than is left to pay in advance on it. On an order of which nothing has come, is billed or is paid, that is its whole total. What is billed already, and what you have paid in advance and not used, is taken off. An order that was reopened counts as it was last confirmed, less the lines that were deleted. If an old version of HotERP confirmed it, before HotERP kept what was confirmed, nothing is left on it until it is confirmed again,
- its lines leave something over, for no bill and no order.

Money that comes in needs none. Each payment is looked at by itself.

The draft says under **Approval** whether one is *Not Needed*, *Needed* or *Given*. The view **To Approve** of **Payments Made** and **Payments Received** lists the drafts that wait, and the
[overview](./erp_money_lists.md#the-overview) counts them.

1. An accounts manager opens the draft and compares it with the bills or the order. When the draft needs an approval, also when it has one already, **What Is to Be Approved** says what is left over. On a payment to a supplier **Paid in Advance** also says, for each line for an order, what is left to pay in advance on it and by how much the line is above that; only people who see purchase prices see this table. The numbers are as of the moment the page was opened, so reload a page that has been open for a while. Then they press **Approve** and confirm: the dialog shows when the draft was **Last Changed**, as they read it. If somebody has changed the draft or a line of it since the page was opened, nothing is approved, and the message asks to reload the page and read it again. The draft keeps who approved, when, and for what amount, and each line for an order by how much it is more than was left to pay in advance. A dialog then says what was approved, worked out once more at that moment: the amount, what is left over, and, if you see purchase prices, for each line for an order what is left to pay in advance on it and by how much the line is above that. If that is not what you meant, press **Take Approval Back**.
2. Accounts presses **Post**.

- **A lower amount** is still approved. **A higher one**, another supplier or customer, currency or kind, a line for one more order, or more for an order needs a new approval, also when you change it back.
- **Lowering a line** leaves more over than was approved. Lower the amount of the payment too, and the approval holds again.
- **Something else happened to the order**: another payment in advance or a bill was posted for it, or it was made smaller or closed. If a line is now further above what is left to pay in advance than when it was approved, **Post** refuses the payment. To people who see purchase prices the message gives three numbers: what is left on the order now, by how much the line is above that, and by how much it was when it was approved. Lower the line and the amount of the payment, or ask an accounts manager to press **Approve** again.
- **Approve** on a draft that is approved already writes a new approval, for what the draft says now.
- **Take Approval Back** on the draft makes it wait again. A posted payment keeps its approval: if it was wrong, reverse it.
- An accounts manager may approve what they entered themselves. If a second person is to look at every large payment, let somebody with the position **Accounts** enter it.
- After a change in **HotERP Settings**, or when something else happened to an order that it names, a draft shows the old state until somebody saves it or presses **Post**. A draft from before the first amount was entered says nothing of an approval and has no **Approve** until somebody saves it or presses **Post**. **Post** always goes by the settings and the orders as they are now.

## Hold Payments to a Supplier

You have a dispute with a supplier, and nobody should pay them by mistake. An accounts manager opens the supplier, ticks **Hold Payments** and enters **Why Payments Are on Hold**. Everybody who reads suppliers sees the reason, Sales and stock clerks too, so
write it for all of them. The view **Payments on Hold** of **Suppliers** lists these suppliers.

While the hold is on:

- **Payables** shows the reason under **Payments on Hold** on everything you owe them. **Pay** leaves them out, makes the drafts for the other suppliers, and names whom it left out.
- **A payment that you enter by hand** needs an approval, whatever its amount, also when no amount is entered in **HotERP Settings** and also when it is for a purchase order. The draft shows the reason under **Payments on Hold**, and an accounts manager can press **Approve** on it. So you can still enter money that has left the bank already.
- **Everything else goes on**: orders, receipts and bills, money that the supplier pays back, credits, **Match**, **Write Off** and **Reverse**.

To end it, an accounts manager takes the tick away. The reason goes with it.

- **An approval from before the hold does not count while the hold is on.** That is also so when it was given during an earlier hold. **Post** says that the approval is older than the hold, and an accounts manager presses **Approve** again. Once the hold is off, the old approval counts as before.
- **Another reason** does not make a new hold.
- The hold is for the whole supplier, not for one bill. A company that is entered twice, or that is a customer too, is held only where you ticked it.
- HotERP cannot stop a payment that somebody makes at the bank.

## When Something Was Wrong

| | |
|---|---|
| **The money was for another bill** | Open **Money › Ledgers › Receivable Entries**, open the entry that says **Matched** for this bill, and press **Undo**. The bill and the payment are open again. Match the right ones. To undo several, tick them in the list and press **Undo**: if one of them cannot be undone, none is, and the message says which one and why. While [large payments wait for an approval](#large-payments-wait-for-an-approval), only an accounts manager can undo it for money that was paid out: to a supplier, a deposit too, or back to a customer. |
| **It should not have been written off** | The same, with the entry that says **Written Off**. With the reasons *Small Difference* and *Will Not Be Paid*, only an accounts manager can undo it. |
| **The amount, the date or the account is wrong** | An accounts manager opens the payment and presses **Correct**, changes the draft that opens, and posts it: see [Correcting a Posted Document](./erp_basics_correcting.md). |
| **A cheque came back, or the payment never arrived** | An accounts manager opens the payment and presses **Reverse**. All bills it paid are open again. |

Nothing is deleted. What is undone is open again from today, so what was open last month stays as you reported it. Only the reversal of a payment can have an
earlier date, when you enter one.

When you reverse a bill that is paid, the payment is open again and waits for the right bill.

## When a Payment Is Not Posted

The message names every line that has to change. The most frequent ones:

| Message | What to do |
|---|---|
| **… is more than the … that is open on …** | Somebody else has entered a payment for this bill, or a part of it is paid already. Lower the amount of the line. The rest of the money stays open. |
| **The lines come to …, and the payment to only …** | The lines are for more than was paid. Lower them, or correct the amount. |
| **… has been reversed** | Delete the line. |
| **… has not been confirmed, or is cancelled** | No money is taken in advance for such an order. Post it without the line, or confirm the order. |
| **… The accounts manager can press Approve on it** | The message says why: the payment is large, or it pays more in advance than the order has left, for example. Correct it, or ask an accounts manager to press **Approve**. |
| **… has changed since this page was opened** | You pressed **Approve**, and the draft has been saved meanwhile, by somebody or by a button you pressed on it yourself. Reload the page, read the draft again, and then press **Approve**. |
| **Payments to … are on hold** | There is a dispute with this supplier, and the message gives the reason. Ask an accounts manager to take the hold off or to press **Approve**: see [Hold Payments to a Supplier](#hold-payments-to-a-supplier). |
| **The approval is older than the hold …** | The same: the payment was approved before payments were put on hold. |
| **Enter the amount in …** | The money account has another currency. Enter what the bank shows. |
