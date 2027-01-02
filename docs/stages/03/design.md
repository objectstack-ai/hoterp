# Stage 3: Receivables, payables and cost

Bills to customers and from suppliers, money received and paid, who owes what and since when, what goods cost and what was earned
on them, and the figures the accountant needs. After this stage HotERP covers purchasing, sales, stock and money from end to end.
General ledger, tax invoices and tax returns stay in the customer's accounting software; data flows there, never back.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in
[`trials.md`](trials.md).

**Read for this design:** Microsoft's documentation of Business Central (costing methods, average cost, expected cost, cost
adjustment, rounding), ERPNext's user manual (payments, reconciliation, payment ledger) and Intuit's help pages on importing into
QuickBooks Online, all in December 2026. No source of ERPNext or Odoo was opened. Rules are written here in our own words.

This stage builds on [stage 1](../01/design.md) and [stage 2](../02/design.md), whose rules 1 to 50 stay in force. Rules here
start at 51. Changes to the earlier stages are listed under *What changes in stages 1 and 2*.

## Words used here

| Word | Meaning |
|---|---|
| company currency | the currency of the company, chosen once in the platform's settings or by the server's variable (rule 93). Amounts in it are called *company amounts* |
| goods line | what a bill bills: a sales or purchase order line, services included, or a **plain line**: a line of a posted stock movement with the reason sale or purchase, which has no order. A plain line whose movement names no customer or supplier is never *to bill*: it counts as settled outside, a sale with nothing owed and no margin, a receipt with its unit cost, or the one *Set cost* gives it, as final cost. Its *billed* stays zero, so the movement can still be reversed. Its bill, if there is one, is booked in the accounting software directly, so the cost journal leaves such a receipt under *cost of goods* |
| net delivered | as in stage 2. For a plain line its base quantity, or zero when the movement is reversed. On the purchase side read "net received" |
| billed | on every goods line: the base quantity on posted bills, less the quantity credited |
| to bill | net delivered − billed, when above zero |
| open item | one amount that a customer owes us or we owe a customer, and what is left of it. The same for suppliers |
| receivable | an open item of a customer: above zero when the customer owes us (a bill), below zero when we owe the customer (a credit, money not used yet) |
| payable | an open item of a supplier: above zero when we owe the supplier, below zero when the supplier owes us |
| deposit | money received or paid for an order before its bill |
| average | the cost of one base unit of an item, company-wide, on one day (rule 77) |

## Objects

### Master data

| Object | What it holds |
|---|---|
| `erp_payment_terms` | name, days, *from the end of the month* yes/no |
| `erp_tax_rate` | name, percentage (0 to 100, at most 3 decimals), *counts as cost* yes/no, code in the accounting software, active. The percentage and *counts as cost* cannot change once a bill or credit that was posted, also one reversed since, or an order that was confirmed uses the rate; a new percentage is a new rate. Until then a draft takes the change when it is next saved, and Confirm and Post work out tax anew |
| `erp_bill_category` | name, account in the accounting software, active: what a bill line without goods is for, such as freight, rent, repairs |
| `erp_money_account` | name, kind (bank, cash, card, other), currency, account in the accounting software, active |
| `erp_customer`, new fields | payment terms, tax rate (optional), credit limit (optional, company currency), on hold |
| `erp_supplier`, new fields | payment terms, tax rate (optional), *hold payments*, its reason and the moment it was last set (rule 95a) |
| Settings, new fields | accounts in the accounting software for stock, *received, not billed*, *billed, not here*, *delivered, not billed*, cost of goods, own use, samples, scrap, count differences, brought back (that of own use when empty), opening stock, production. Of the positions of HotERP only the accounts manager writes them. And *approve payments above* and *approve bills without goods above* (rule 95), and *deliver only after the deposit* (rule 61a), which the accounts manager alone writes |
| `erp_item`, `erp_item_group`, new fields | item: tax rate (optional). Group: account for sales and, for services, account for purchases in the accounting software; stock items are bought to *cost of goods*. Both are taken from the nearest group above when empty. Of the positions of HotERP only the accounts manager writes the accounts of a group; every member reads them |

Exchange rates are the platform's (`sys_exchange_rate`): how much of the other currency one unit of the company currency buys,
from a day on. The accounts manager keeps them and Accounts reads them.

### Documents

| Object | What it holds |
|---|---|
| `erp_sales_bill` | number, kind (bill, credit, opening, settled outside), customer, bill date, payment terms, due date, currency, billing address (text, filled from the customer when it is empty, and again when the customer changes and no new text is entered with it, also over a text that was typed), reference (the customer's order number, for example; on an *opening* bill the number it had before), *use deposits* (on unless switched off), note, attachments, status, net, tax, total, company amount and rate, the document it reverses, the export it is in |
| `erp_sales_bill_line` | goods line (optional), the order of its goods and the status of the bill (copies, so that the page of the order lists it), bill line it credits (credits only), on a reversal the bill it takes back (written by Reverse; its rate is taken from there, rule 59), *price only* (credits only), its tax (credits only, written by Post), category (without goods), item, description, quantity, unit, base units per unit, base quantity, price, discount, amount, tax rate, the bill date once more (the platform converts with a date on the same object) |
| `erp_sales_bill_tax` | tax rate, percentage as it was, amount taxed, tax. One row per rate on the bill |
| `erp_purchase_bill`, `_line`, `_tax` | as on the sales side, without the billing address and without the reference: the supplier's bill number takes its place. With the supplier, the total as it stands on the supplier's paper, *another paper* yes/no (rule 69), *difference accepted by*, and the approval of rule 95: its state, who approved, when, and the amount; on a line what was accepted (rule 71); on a credit's line *for goods sent back* |
| `erp_customer_payment` | number, kind (received, paid back), customer, date, money account, method (transfer, cash, cheque, card, other), reference, currency, amount, amount in the money account's currency if that is another, note, status, the document it reverses, the export it is in, and the approval of rule 95: its state, who approved, when, the amount and what was left over after the lines |
| `erp_customer_payment_line` | an open item, or an order the money is for; amount; written off, and why |
| `erp_supplier_payment`, `_line` | the same for suppliers, kind paid or received back; the approval also keeps what was left over after the lines, and on each line for an order by how much it was above what was left to pay in advance, and the moment of the hold it was given under (rule 95a) |
| `erp_cost_entry` | number, kind (added cost, set cost; none is preset, whoever makes the entry chooses), date, the supplier bill line it comes from (optional), amount, how it is spread (by value, by quantity), note, status, the document it reverses |
| `erp_cost_entry_line` | a line of a receipt of stage 1 or 2 that was posted when the entry is, also one reversed since; not of a draft; for *set cost* also of a count, and its new cost per base unit; for *added cost* its share, written by Post |
| `erp_accounts_closing` | closed through (a date), note, and the *month in figures* as they were at that moment (rule 89). Only added to; the newest row is in force |
| `erp_accounting_export` | number, through (a date), note, status (being made, made, being taken back, taken back), which closings its cost journals took |
| `erp_export_file`, `erp_export_row` | the files of an export and their rows, stored when it is made, so that a file says the same whenever it is downloaded |
| the stored statement | what the button **Statement** worked out for one person, to print: party, currency, period, its rows, and when it was worked out. Deleted after 30 days. No figure is worked out from it |

An order of either kind says how far it is **billed**: *nothing* while nothing is billed on any line; otherwise *all* when on
every line *billed* is at least *net delivered* + *open*, what was kept and what is still to come, and *partly* when not. So
an order that was closed short, or of which goods came back for good, is *all* billed once what was kept is. It is written
whenever one of the three changes, by Close, by Reopen of any order and by Confirm.

Every document has at most 500 lines, payments and cost entries too; posting refuses more. Every document number has six digits,
as in stage 1. Orders of both kinds get payment terms, a tax rate per line, tax and a total with tax, and the sales order a
*deposit* (a percentage of that total, optional).

### Written by posting and by the costing job only

| Object | What it holds |
|---|---|
| `erp_receivable`, `erp_payable` | customer or supplier, the document it comes from (object, record, number), that document's reference (of a supplier's bill the supplier's number), kind, date, due date, currency, amount, open amount, how much of it was paid, credited and written off, whether a bill is paid, the order it is for (deposits only) |
| `erp_receivable_entry`, `erp_payable_entry` | date, open item, amount, currency, kind (posted, matched, written off), match number, the item it was matched with, reason, source, the entry it reverses, who and when |
| `erp_value_ledger` | date, item, the row of the stock ledger it values and that row's date, the change of the quantity that the amount is for (zero when only the amount changes and on the rows *work* and *outside*, rule 130; minus for a return), company amount, kind (*price*, *added*, *average*; stage 4 adds *material*, *work* and *taken off*), expected yes/no, source (object, record, line, number), who and when |
| `erp_item_cost` | one row per item: quantity, value and average after the last day with a movement, last known cost (as a value and a quantity, and whether it tells a cost, rule 78), *cost missing* yes/no, valued through (a moment) |
| `erp_goods_without_cost` | what is behind *Costs missing* (rule 78): one row for each row of the stock ledger with which goods came in that have no cost, with date, quantity, reason and document. The job writes it when it values the item, and takes it away as soon as the goods have a cost |
| `erp_sales_margin` | one row per line of a sales bill that is posted, reversed or a reversal: date, customer, item, item group, base quantity, company amount, cost, margin, *cost missing* yes/no |
| `erp_purchase_order_cost` (*Expected Cost*) | what an order line is expected to cost from a day on: order line, date, amount with the tax that counts as cost, *ordered*, exchange rate. Written by Confirm, from part 3C on, dated that day, when the line has no row yet or the amount, *ordered* or the exchange rate differs from its newest row; a line without a price gets a row with an empty amount. A line's first row holds for every earlier day too; the first valuation writes it for orders confirmed before |
| `erp_export_match` | which matches and write-offs are in which export |
| `erp_export_invoice_row` | the rows of an export in the layout of QuickBooks Online |

The entries and the value ledger are append-only and are the truth. The open amount is the sum of an open item's entries, kept so
that a check is one read, as the balance of stage 1 is. The margin is not a ledger: it is worked out again when a cost changes.

## Document states

Bills, payments and cost entries: draft, posted, reversed, reversal, as a stock movement in stage 1: posted means in force.
A draft can be changed and deleted; a posted document cannot. A reversal cannot itself be reversed. An export is made and
can be taken back while it is the newest; one that stopped with an error while it was being made can be taken back too (rule
90). Both take time: meanwhile it is *being made* or *being taken back*.

## Rules

"Rounded" is always half away from zero, and to the decimals of the currency (rule 27) unless said otherwise. Products and
quotients are computed exactly and rounded once. An amount of money that a person types, or that comes with an import or the API, is
never rounded: one with more decimals than its currency has is refused, and the message names the currency and how many it has. A price
may have five decimals.

**Sharing an amount.** Several rules divide an amount over quantities. They all do it the same way, in the order named: each part
is the amount still left × its quantity ÷ the quantity still left, rounded, and is then taken off both. So the last part gets what
rounding left, and the parts always add up. A quantity of zero gets nothing.

**Bills to customers**

51. **Bill** on ticked orders, order lines or posted stock movements with the reason sale makes draft bills with everything that
    is *to bill* on them, less what other drafts already hold; if nothing is left, the user is told so. One draft takes one
    customer, one currency and one set of terms (rule 54), and all ticked goods lines that fit, up to 500, in order of document
    number and line number. The quantity is in the unit rule 36 would use; when that is not the order line's unit, the price is
    the order line's price ÷ its base units per unit × the bill line's, rounded to 5 decimals. A quantity that is typed without
    a unit is in the unit of the line it names. Item, description, price, discount and tax rate come from the order line and
    cannot be changed on the bill. **An order line counts here as it was last confirmed:** its quantity, unit, price, discount
    and tax rate, for *Bill*, for Post and for every figure of *to bill*. What somebody typed on a reopened order and nobody
    confirmed is not agreed with the customer, also when the order is closed afterwards. So a line that was never confirmed
    gives a bill no price, whatever its unit. The payment terms are not in that list:
    terms typed on a reopened order hold for *Bill* also when it is closed without Confirm, because when a bill is to be paid
    can still be changed on its draft. An order that is not confirmed or closed is passed over and named in the answer. For a
    plain line the price is searched as in rule 28, with the movement's date for the order date, and can be changed. Freight and
    other charges are added as lines without goods, with a category, a quantity, a price and a tax rate; such a line may have a
    quantity below zero, a goods line may not. The base quantity of a goods line of a bill, and of a credit *with quantity*, on
    either side, follows rules 1 and 2; in the unit of the line it names, that unit holds what it holds there. Where the
    order line it names was confirmed with another number for that unit after the bill line was saved, Post refuses the line and
    names both numbers, until it is saved anew. What rule 2
    refuses and does not round is refused when the line is saved, and again by
    Post. Post also refuses a goods line in a unit that is neither the base unit nor that of the line it names, when that unit
    holds something else by now than when the line was saved (rule 3), and names both numbers: the paper would say 2 cans and
    mean another quantity. The line is saved with its quantity anew.
52. A sales bill bills only what has been delivered: when it is posted, no goods line may have *billed* above *net delivered* on
    any day from the bill date through today, each day counted with the bills, credits, deliveries, returns and reversals dated
    through it, as rule 14 counts stock. What is wanted before that is a deposit (rule 61). Orders are confirmed or closed;
    customer and currency are the order's. A price changed on the order (rule 31) holds, once it is confirmed, for everything not
    billed yet; posted bills keep theirs, and a draft whose price, discount or tax rate is not the one confirmed last is refused
    and names the line. That line is deleted and *Bill* pressed again. A sale without an order is held to its bills in the same
    way: the stock movement is not reversed if on any day from the reversal's date through today more would be billed than was
    delivered. Its bill is reversed first; a credit does not open the way, because goods sold without an order are credited
    *price only* (rule 58). A purchase without an order can be reversed: what was billed shows as *billed, not here* (rule 70).
53. Amounts follow rule 27, line by line. Tax is computed per rate: the amounts of its lines are added up and multiplied by the
    percentage, and the result is rounded. Where the tax of a single line is needed, it is the line's share of that tax, by
    *Sharing an amount* over the amounts of the rate's lines in line order. Where a rate has lines above and below zero, the two
    are shared apart: the lines below zero share the tax worked out on their own sum, and the lines above zero share the rest.
    On a credit the tax of a rate is the sum of its lines' tax by rule 57; only its lines that name nothing are worked out as on
    a bill. A line without a rate has no tax. Total = amounts + tax. A new order line takes the customer's rate if there is one,
    else the item's, else none; a bill line takes the order line's. A bill line without an order takes one as a new order line
    does, and it can be changed. For a purchase it is the supplier's, then the item's. A line whose item is changed takes a rate
    anew unless one is entered with it, and so does every line of a draft whose customer or supplier is changed; prices stay
    then (rule 30), tax rates do not. A rate that a person empties stays empty: the line has no tax. A customer who pays no tax
    gets a rate of 0 percent. A rate cannot be made inactive while a customer, a supplier or an item names it, and none of them
    can be given an inactive one: the message says how many still do, inactive ones included. It cannot be chosen on a line
    either, nor come with an import; a line can only go back to it, as the row for rule 31 has it under *What changes in stages
    1 and 2*. A line that has a rate when it is made inactive keeps it, also when its quantity or price changes, and is billed
    with it. The imports of items, customers and suppliers carry the tax rate, so that a new percentage can be given to all of
    them at once.
54. The due date of a bill, not of a credit or an *opening* document, is the bill date plus the days of the terms, counted from
    the last day of the bill date's month when the terms say so. It can be changed on the draft, not to a day before the bill
    date, and is worked out anew when the bill date or the terms of the draft change, unless one is entered with them. The days of
    the terms edited later change no bill. Without terms the bill is due on its date. **Change due date** on a posted bill is
    for Accounts and stays in its history. It is allowed also on a bill dated in a closed period, because it writes no entry and
    changes no stored figure. A new order takes the terms of its customer or supplier, and so does a draft whose customer
    or supplier is changed; they can be changed on the order while it is a draft or reopened. A bill that *Bill* makes takes the
    terms of its order; where the order has none, and for goods sold or bought without an order, it takes the customer's or
    supplier's. Any other bill takes the customer's or supplier's unless terms come with it, also when its lines name an order.
    Who shall pay on the spot gets terms of 0 days. Terms changed on the order later hold for drafts made after that.
55. The company amount of a bill is its total ÷ the exchange rate in force on the bill date, rounded; a bill in a currency without
    a rate for that day cannot be saved, and the message says so: it names the currency and the day, and says that the accounts
    manager enters rates. Lines are converted with the same rate, each by itself. The company amounts of a posted document never
    change. A rate that is entered or corrected later reaches a draft when it is next saved, and Post works out the company
    amounts of the bill and its lines anew. Every line that is posted has the rate of its bill, also when somebody
    enters or corrects a rate while Post is at work: the bill and all its lines take one and the same rate, or Post is refused,
    nothing is posted, and the message asks to try again. A bill that was posted with a wrong rate is reversed, before or after the rate is
    corrected, and is entered again once the rate is right. Everything owed is kept in the currency of the bill. The difference
    between the rate of a bill and
    of its payment is the accounting software's business; that between a bill and its credit stays on the account of the line, for
    goods on cost of goods (rule 91).
56. Posting a bill or a credit writes one open item with its total, above zero for a bill and below zero for a credit, a reversal
    the opposite of its original, and changes *billed*. A bill or credit whose total is below zero is refused, a reversal is not,
    and a total of zero writes no open item. The amounts on a credit itself are written above zero. A line *with quantity* may
    come to zero, when the goods were billed at nothing or their amount is credited already; a line *price only* or without a bill
    line may not. A credit of zero still lowers *billed*.

**Credits**

57. A line of a credit names the line of a posted bill it corrects, or nothing (a goodwill amount, with a category). *With
    quantity* gives back goods and lowers *billed*: it credits what the posted credits before it, reversed ones left out, have
    left of the bill line's amount × the quantity ÷ the quantity still billed on that line (*Sharing an amount*, in the base
    unit). A quantity that is typed without a unit is in the unit of the bill line. So the last piece takes what is left.
    Otherwise it is *price only*: the amount is free up to what is left, and *billed* stays. Either way the line has the bill
    line's tax rate and takes its tax from that line: what the credits before it have left
    of the bill line's tax (rule 53) × the credit's amount ÷ what they have left of its amount, rounded (*Sharing an amount*);
    where no amount is left, there is no tax either. Post writes that tax on the line, which shows it, also where the tax of the
    rate was typed over (rule 72). So a bill line credited in full gives back all its tax. A credit is not dated before the bill
    it names. What is left of the bill line, in amount, tax and quantity, is enough for the credit on its own date and on every
    later day, counted with the credits and reversals dated through that day, as rule 14 counts stock. When it is posted, each
    bill its lines name is matched with the amounts of those lines and their tax as they stand on the credit, in line order, as
    far as the bill is open. What is left of the credit stays open (rule 65).
58. On the sales side a credit with quantity is at most what is *to credit* on the goods line: billed − net delivered − the
    smaller of *to be replaced* and *open*, never below zero. Goods delivered later on the same line take the place of goods that
    came back and are not credited yet: nothing is to credit for them, and they are not billed again. Where the price of the line
    changed in between, the credit is posted before the delivery. A credit with quantity is not dated before its goods came back:
    on every day from its date through today, *billed* stays at or above *net delivered*, each day counted as in rule 52.
    **Credit** on ticked orders makes drafts of what is to credit, less what other draft credits hold, newest bill line first:
    by the date of the bill, then by its number, then by the number of the line, the highest first; a bill line gives at most
    what is still billed on it, less what draft credits hold of it. An order that is not confirmed or
    closed is passed over and named in the answer. The quantity is in the unit of the bill's line where it is the whole quantity
    of that line, or where dividing by its base units per unit comes out exactly (rule 36), otherwise in the base unit; the
    amount is the same. *Credit* on a posted bill does this for the lines of that bill alone, also when a newer bill has lines
    for the same goods, and with *Price Only* it makes a draft with every line of the bill that has something left, *price only*
    and without an amount: the user enters the amounts and deletes the other lines. A service that was billed, and goods sold
    without an order, are credited *price only*. A bill that should never have existed is reversed, not credited. A line below
    zero on a bill is not given back by a credit. When *Credit* takes goods of such a bill, the answer says so; what was
    deducted is then charged again, as a line without goods above zero with the same tax rate on a new bill.
59. **Reverse** a bill or credit: a document with the opposite amounts, company amounts included, line by line, also when the
    exchange rate of the original's day was corrected in between: a reversal takes the rate of the document it reverses, and not
    one of the list of rates. So no rate has to be there for it, and every figure takes it at the opposite of its original.
    It takes *billed* back. It is dated today by default and never before the original. Everything the original was matched with,
    and everything written off on its open item, is undone first (rule 66), so that a payment is open again; then the two are
    matched with each other. A bill with a credit that names it cannot be reversed before that credit is. On the sales side a
    credit *with quantity* is not reversed if a goods line would then have more *billed* than was *delivered*, returns not taken
    off, today or on any day from the reversal's date on (counted as in rule 52): its goods were billed again meanwhile, and that
    bill is reversed first. On the purchase side it is reversed, and the goods show as *billed, not here*. On both sides rule 30
    comes first, and a bill is not reversed as of a day before the date of the reversal of one of its credits. The reversal
    of a bill prints as a credit, that of a credit as a bill, and the document that was reversed says *Reversed* on its print, with
    the number of the reversal.
60. Two more kinds bring over what began elsewhere. *Opening* has no lines: an amount, above zero or below, dated the day of the
    change-over, and, when above zero, a due date that may lie before it; without one it is due on its date. The amount is its
    total; its net and its tax are zero, because they are in the books of the old system. It writes an open
    item and nothing else. It gets a number of ours, as every bill does, and it carries the number it had before: in *Reference*
    on the sales side, in *Their Bill Number* on the purchase side. A draft can be saved without that number, and the form says
    beside the field that Post asks for it. Post refuses an opening document without it; one sum
    for all that a customer owed gets a word in its place, such as BALANCE. A customer or supplier has it only once, whether the
    amounts are above zero or below, compared without spaces around it and in capitals. Post checks it against the opening
    documents in force: a draft, a reversed document and a reversal do not count. On the purchase side it is also checked as
    rule 69 checks a bill's number: an opening amount above zero with the bills, one below zero with the credits. So what was
    brought over is not entered a second time, by an import that is run twice or from the paper. An import of what is open
    brings *opening* documents only. Its row changes the *opening* draft of the same customer or supplier that has the same
    number, compared as above. The row is refused and named when two such drafts have that number, when another row of the same
    file has the same customer or supplier and the same number, when it has no number or no date, and, for a supplier, when an
    ordinary draft of that supplier has the number. An ordinary bill to the customer does not stop it, because its reference is
    often the number of the customer's own order. An *opening* document needs no total from a paper. *Settled outside* has goods
    lines only and a note, for what was billed in the old system or is given away: it raises *billed* without owing anything, so
    terms do not split its drafts: there is one for each customer or supplier and currency. Its lines carry the amount they were
    billed for there, by default the order's, or zero for a gift. That amount counts in margin and cost as a bill's does. Its
    lines keep the order line's tax rate, and their tax is worked out and shown. Nobody owes that tax and it is in no figure of
    tax and no export, but where the rate counts as cost it is part of the cost (rule 74), and a credit takes its tax from it
    (rule 57). On the purchase side it needs no supplier's number, no total from a paper and no *Accept difference*; on the
    sales side what rule 52 says of quantities holds for it. A credit can name its lines: it is a credit like any other, and in
    the export its lines say *settled outside* where others name a bill. Only the accounts manager posts these two.

**Deposits and payments**

61. A sales order may ask for a deposit: a percentage of the total with tax of its last Confirm (rule 51), rounded. The order shows
    it beside its total, which is that of the order as it stands. **Print deposit request**, on a confirmed order, prints it. Printing
    owes nothing. The money is entered as a payment that names the order. A payment to a supplier can name a purchase order in the
    same way.
61a. **Deliver only after the deposit** is a switch in Settings, off at first. While it is on, Post of a delivery is refused for
    every sales order on it whose last Confirm asks for a deposit, as long as less has been collected for the order than that
    deposit. Collected is, of the deposits that name the order and are not reversed, what is still open and what was matched
    with bills of this order. So a deposit that the first bill has used still counts, and one that was paid back or written off
    does not; nor does money that names no order. It is looked at when the delivery is posted, for drafts made earlier too, and
    the first delivery needs the whole deposit already. Returns and reversals are not refused, a delivery that replaces goods is
    asked like any other, and nobody is kept from
    reserving, buying or making for the order.

    The message names the order, says that its deposit is not in yet and that the accounts manager lets it through. It names no
    amount and no percentage, because whoever posts deliveries may not see prices. **Deliver without Deposit** on a confirmed
    order that asks for a deposit, while the switch is on, is for the accounts manager: it keeps who let it through, when, and
    the deposit asked for at that moment, and holds
    until a later Confirm asks for a higher one; that Confirm takes it off. On an order whose deposit is in, it says so and
    writes nothing. **Ask for the Deposit Again** takes it back, in every state of the order, a cancelled one too (rule 32
    of stage 2). Both write only while the order is
    as it was read: when its *last changed* is not the one that the page had, or when the press does not name that one, the
    press is refused as *just changed*, writes
    nothing, and asks to read the order again, as *Approve* does (rule 95). That is so whatever moved it, also a delivery or a
    bill that was posted or stock that was reserved. Copy does not take it, and
    *Approve credit* (rule 85) does not stand for it, nor it for that. The page of an order that asks for a deposit says, to
    whoever holds the right `erp_see_credit` (Sales, Accounts and the accounts manager, who read what customers owe), whether
    the deposit is in, how much is missing, or who let it through, worked out when the page is opened, on a reopened order from
    the deposit that the page shows: the percentage as it is saved, of the total of the last Confirm (rule 61). The page of a
    closed order says it as that of a reopened one does. Post of a delivery asks for the deposit of the last Confirm. Who let it
    through is said until a Confirm takes that off; everybody else sees only
    the message.

    Accepted, and not stopped: whoever changes orders can lower the percentage or empty it and confirm again; an issue with the
    reason sale names no order; and a deposit that is reversed or paid back after goods have left only stops what is still to be
    delivered. A deposit that a bill has used goes on counting when the goods of that bill are credited and the money is paid
    back on the credit. An
    order that was confirmed before the switch was on is asked too, at its next delivery. A deposit that was paid in the old
    system is an *opening* item and names no order (rule 60), so it does not count: such an order is brought over without a
    deposit, or the accounts manager lets it through.
62. A payment has one party, one currency and an amount above zero. Each line names an open item or an order and an amount above
    zero. An open item stands on one line only, with at most what is open there, compared without the sign. An order stands on one
    line only too. It is a confirmed, reopened or closed one of that party in that currency, and only for money that goes the
    usual way. *Paying items* are those the payment settles: open items above zero when the payment goes the usual way, below zero
    when it is paid or received back. The others are *used items*. The used items may not come to more than the paying ones, and
    the paying items and orders together, less the used items, to at most the payment's amount.
63. Posting a payment writes one open item for each order named, with the line's amount, and one for everything else, unless that
    is zero. The paying items are taken in line order, each first from the used items in line order and then from the payment.
    What is not matched stays open: an overpayment, or money whose purpose is not known yet. When the money account has another
    currency than the payment, the person also enters the amount in that currency, as the bank shows it; it is exported and
    changes nothing here.
64. A line for an open item may also write off part of what stays open, with a reason: *early payment discount*, *bank charge*,
    *withheld tax*, *small difference*, *will not be paid*. It is dated as the last of the line's matches. **Write off** does the
    same for ticked open items, dated today: for all that is open on each, and when one item is ticked for the amount that is
    typed, above zero whatever the sign of the item, by default all of it. The last two reasons are for the accounts manager only.
    Amount and write-off together are at most what is open. While *approve payments above* is filled in, with zero too, only the
    accounts manager writes off, with any reason, on an open item of a payment that took money out (rule 95). These are the
    open items that rule 66 names: of a payment that was paid to a supplier or paid back to a customer, its open item for an
    order and its open item for everything else (rule 63), whatever the amount of that payment, approved or not. This holds
    for **Write off**, and for a line of any payment that names such an open item, of one that brings money in too: on a line,
    whoever posts the payment writes off, also when the draft was approved (rule 95). Every other write-off stays as it was:
    on a bill, also on the line of a payment that takes money out, on a credit, and on money that came in. Otherwise money
    paid in advance could be written off after its bill was paid in full, and money that went out twice would show nowhere as
    owed. Anybody else is refused: the message says that the accounts manager writes this off, and nothing changes: the
    payment is not posted, and nothing is written off of what was ticked beside it. Who may undo a write-off depends on its
    reason alone (rule 66): Accounts undoes one that has any of the first three reasons on such an open item too, because the
    amount is then open again and shows as owed.
65. **Match** on ticked open items of one party and currency sets what is above zero against what is below, both sides in order of
    due date (without one, date), then number, until one side is used up. An item with nothing open is refused and named,
    and nothing is matched. Below zero, deposits are taken after everything else, those of one payment in line order.
    Credits, reversals of bills, payments, deposits and *opening* items below zero have no due date. A match writes two
    entries, equal and opposite, dated the latest date among all entries the two items already have; if that day is closed,
    the first open day.
66. **Undo** a match or a write-off writes the opposite entries, dated today, and both amounts are open again. A write-off is
    undone by those who may write off with its reason (rule 64). While *approve payments above* is filled in, with zero too,
    only the accounts manager undoes a match in which one of the two open items is of a payment that took money out (rule 95),
    so of one that was paid to a supplier or paid back to a customer: its open item for an order, which is a deposit to a
    supplier, or its open item for everything else (rule 63). That holds whatever made the match, the Post of that payment, of
    a bill (rule 67) or of a later payment, or *Match*, and whatever the amount of the payment, approved or not. Otherwise a
    bill that is paid, or a credit that is paid back, could be opened and paid a second time, and nobody would be asked.
    Anybody else is refused: the message says that the accounts manager undoes this match, and nothing changes. When several
    matches or write-offs are ticked, all are undone or none: if any of them is refused, for whatever reason, none is undone,
    and the message names those that are refused and says why, at most five of them and then how many more there are. The two
    entries of one match are one match, also when both are ticked. Every other match is undone as before, for example that of
    a bill with a credit, also when such a payment used the credit (rule 62), and that of a bill with money that came in. The
    match of a document with its reversal cannot be undone, and an open item of a reversed document takes no other match,
    payment line or write-off. So on no day is an item open for more than its amount, or with the other sign.
67. When a bill with *use deposits* is posted, the open deposits of each order on it are matched with it, oldest first by date and
    number, up to the amounts of that order's lines with their tax, and never more than the bill has open. The orders are taken in
    the order of their first line on the bill. Lines without goods count for the order when the bill has only one. So a deposit is
    used by the bills of its order in turn until it is gone. A deposit on a closed or cancelled order, or on one with nothing left
    to deliver or bill, is listed under *Deposits to give back*.
68. Reversing a payment undoes first every match and write-off of its open items and of its lines, then matches each of its open
    items with the reversal's, one for each. A returned cheque is this. The reversal is a payment of its own, with the next number
    and the status *reversal*, dated today by default and never before the payment, without lines. Party, kind, currency, amount,
    money account and the amount in its currency are the payment's. It writes one open item for each of the payment's, with the
    opposite amount. Lists show its amount and its status. Wherever payments are added up or exported (rules 84, 89, 90, 91) it
    counts with the opposite sign under the payment's own kind: a returned cheque of 100.00 lowers *money received* by 100.00 on
    the day of the reversal, and is exported with −100.00. *Receipt for a payment* is refused for a reversal, and for a payment
    that is reversed.

**Money that goes out**

95. **A large payment, and a large bill without goods, wait for the accounts manager.** Settings has two amounts in the
    company currency, both empty at first: *approve payments above* and *approve bills without goods above*. Empty means that
    nobody has to approve, but for rule 95a; zero means that everything of the kind needs it. Post of a draft that needs an
    approval and has
    none is refused; the message says why: the amount of the setting, the currency and day that have no rate, the order and
    what is left to pay in advance on it, or what is left over; and that the accounts manager approves.
    - **A payment** needs it when it takes money out, so when it is paid to a supplier or paid back to a customer, and its
      amount is above the setting's, converted at the exchange rate in force on its date and rounded to the decimals of the
      company currency. While *approve payments above* is filled in, one in a currency without a rate for that day needs it
      whatever the amount; and a payment to a supplier also needs it, whatever its amount, when a line that names a purchase
      order is above what is left to pay in advance on that order: for each line one quantity is worked out: what is *to bill*
      and what is open on it, less the goods that are billed above *net received* on it, of these no more than is open. The line
      counts with its amount as last confirmed × that quantity ÷ *ordered*, rounded once; a line without a price, or with
      *ordered* 0, adds nothing. The tax is worked out on these amounts as for the order (rule 53). From the sum is taken what
      is still open on the deposits of the order, and it is never below zero. So the whole total of a confirmed order of which
      nothing has come, is billed or is paid can be paid in advance, also where its quantity was rounded in the base unit. On a
      closed order no more is left than what is *to bill*. What was matched of a deposit, with a bill of this order or with any
      other, is used up and is taken off no more; the rest of that deposit still is. A line that is deleted from a reopened
      order adds nothing, also before the order is confirmed again; a line that was changed or added there counts as last
      confirmed, so a new one adds nothing until then. A line of an order that has been reopened since its last Confirm,
      of which nothing was kept at that Confirm because an early version made it, adds nothing until the order is
      confirmed again either, also when it was closed meanwhile. While *approve payments above* is filled in, what a
      payment that takes
      money out leaves over after its lines needs it too, however little: it is money in advance that names no bill and no
      order. What is left over is the payment's amount less its paying items and its orders, plus its used items (rule 62), and
      never below zero; what a line writes off is not paid and counts for nothing here.
    - **A supplier's bill** needs it when its lines without goods, with their tax, are above the setting's, converted at the
      rate of the bill (rule 55). Lines below zero are taken off. Its goods lines are for rule 71.
    - Nobody has to approve a credit, an *opening* or *settled outside* document, money that comes in, or a reversal.
    - Each payment and each bill is looked at by itself, also when several go to one supplier on one day.

    **Approve** on the draft is for the accounts manager only, who may approve what they entered themselves: that keeps a
    company with one accounts manager working, and what is meant to be checked by a second person is entered by somebody
    with *Accounts*. It keeps on the document who approved, when, and the amount in the document's own currency: that of the
    payment, or that of the lines without goods with their tax. What is approved is shown before it is approved: the page of
    a draft of a payment to a supplier that needs an approval, also when it has one already, shows to everybody who reads it
    what is left over after all lines, and to those of them who see purchase prices, for each line that names an order, what
    is left to pay in advance on that order and by how much the line is above that, zero when it is not above it. All of
    this, and whether the draft needs an approval, is worked out when the page is opened, from the draft as it is saved,
    with the settings and the orders as they are then, whatever state the draft says. For a draft that needs none the page
    shows nothing of this. The page of a draft of a payment back to a customer that needs an approval shows what is left
    over in the same way. *Approve* answers what it has approved: the amount, what is left over, and for each line that
    names an order what is left to pay in advance on it and by how much the line is above that, worked out anew, because
    something may have been posted since the page was opened. Whoever does not see purchase prices reads no amount of an
    order, in this answer and in every message of Post under this rule, also the one for an approval that holds no longer:
    in place of what is left on an order, and of by how much a line is or was above it, the message names only the line and
    its order. An approval
    that was not meant is taken back. The approval is
    taken off by the save that brings the amount above the one the approval keeps, however little, also when only the tax of
    these lines moved by the smallest unit of the currency because another line of the same rate was saved or deleted, or
    the tax of the rate was typed over; that makes the customer, the supplier, the currency or the kind another, or on a
    payment gives a line an order that it did not name before, on a new line too, or gives a line that names an order a
    higher amount. It does not come back when the change is undone. Post compares the amount once more with the one the
    approval keeps, so a change saved beside *Approve* is caught. For a payment that takes money out the approval keeps what
    was left over after its lines as well. No save takes the approval off for that, because a line is lowered before the
    amount is. While more is left over than the approval keeps, the draft says *needed*, Post refuses it and names both
    amounts, and *Approve* writes a new approval over the old one; once no more is left over than it keeps, it holds as
    before. For a payment to a supplier the approval keeps in the same way, on each line that names a purchase order, by how
    much that line was above what was left to pay in advance on its order when the approval was given, zero when it was not
    above it; a line on which an approval keeps nothing counts as zero. While a line is above what is left to pay in advance
    on its order by more than the approval keeps on that line, the approval does not hold, whatever made it so: another
    payment in advance that was posted, a bill, an order that was made smaller or closed, goods that went back, a deposit
    that is open again. Each line is compared by itself: what one order has to spare covers no other. Post then refuses the
    draft and names the order, what is left on it, by how much the line is above that now and by how much it was when it was
    approved, and *Approve* writes a new approval over the old one; once no line is above by more than is kept on it, the
    approval holds as before. On one bill *Approve* and *Accept difference* do not take each other away. Copy does not take
    it. On a draft that needs none *Approve* says so and writes nothing. *Approve* is refused, and asks to read the draft
    again, when its *last changed*, which every change of it or of a line moves, is not the one that the page had from which
    it was pressed, or when the press does not name that one. On every other draft it writes a new approval, also
    over one that still holds, for what the draft says now and with the name of whoever pressed. **Take Approval Back**
    takes it off a draft; a posted document keeps it, and is reversed when it was wrong. A draft says whether an approval is
    *not needed*, *needed* or *given*, as of the last save of it or the last change of one of its lines, a deletion too, or
    as of the last Post of it that was refused for want of an approval: that leaves the draft saying *needed*, so that it is
    listed for the accounts manager and *Approve* is on it. So lists show the old state until then when the hold of the supplier
    was set or taken off, an amount in
    Settings was changed, the app was updated, or another document changed what is left to pay in advance on an order that
    the draft names; Post works it out anew, with the settings and the orders as they are then.

95a. **Hold payments** on a supplier stops money that goes to them, for example during a dispute. Only the accounts manager sets
    it and takes it off, and enters the reason with it, which is required. It is off for every supplier at first, and imports do
    not carry it. While it is on, a payment that is paid to the supplier needs the approval of rule 95 whatever its amount, also
    while *approve payments above* is empty, and also when it names a purchase order. Post looks at the supplier as they are
    then, for drafts made earlier too. The message names the supplier and the reason and says that the accounts manager takes
    the hold off or approves the payment. So money that has left the bank already can still be entered. Only the hold is asked
    about for this reason: what is left over and what is left on an order (rule 95) are asked about while *approve payments
    above* is filled in, as before.

    The supplier keeps the moment at which its hold was last set. Another reason, entered while the hold is on, does not make it
    a new hold. The approval keeps that moment as *Approve* read it, or
    nothing when payments were not on hold then. It lets the payment through a hold only when it keeps the moment of that hold.
    One that was given before the hold was set, also during an earlier hold that was taken off since, does not: Post says that
    the approval is older than the hold, and *Approve* writes a new one over it. Once the hold is off it holds as before. The
    reason goes when the hold is taken off; the audit log keeps who set the hold and who took it off, when, and the reason. The
    page of the draft shows the hold and its reason to
    everybody who reads it, and *Approve* answers with
    them.

    *Payables due* marks what is owed to such a supplier and shows the reason. *Pay* makes no draft for them, makes those for
    the other suppliers that were ticked, and names whom it passed over, with the reason; on a bill of theirs it is refused with
    the reason, and says that a payment entered by hand waits for the accounts manager. A
    draft is then entered by hand. Not stopped are orders, receipts and bills, money that a supplier pays back, credits,
    *Match*, a write-off and a reversal. Accepted: a firm that is a customer too can be paid back as one, and one that is
    entered twice is held only where the hold is set.

**Suppliers' bills**

69. **Bill** on ticked purchase orders or receipts makes a draft with what was received and is not billed, less what other
    drafts hold, at the order's prices as last confirmed (rule 51); the bookkeeper sets it against the paper. A purchase order
    that is not confirmed or closed, and a receipt for one, is passed over and named in the answer; *Credit* (rule 72) does the
    same. One paper may be for orders with different terms, so terms do not split drafts here: the draft takes the orders' terms
    if they are all the same and it has no plain line, else the supplier's. Ticked receipts propose what they brought and still
    keep, and never more than is *to bill* on the order line less those drafts; a reversed receipt and a return are passed over
    and named. A plain line gets the receipt's unit cost as its price when the bill is in the company currency, otherwise, or
    when the receipt has no unit cost, the supplier's price (rule 28); it can be changed. Without that too the price is empty,
    and one that is typed needs *Accept difference*, as for an order line without a price. The tax rate of a line can be changed
    to the paper's. A supplier's bill or credit names lines of confirmed or closed purchase orders of its supplier, or plain
    lines, and its currency is the order's. A quantity that is typed without a unit is in the unit of the line it names, as in
    rule 51. It has the total on the paper and the supplier's number, saved as codes are in stage
    1, without spaces around it and in capitals. The number is unique per supplier among the bills, and among the credits, in
    force, *opening* documents counted with them (rule 60): Post checks it, and a draft, a reversed document and a reversal do
    not count. Post also looks, among the same documents, for a number that is **alike**: the same once every character that
    is not a letter or a digit, of any script, is left out, as FR-9001 and FR9001 are. Zeros in front count, O is not 0, and
    a number of which nothing is left is alike to none. It refuses then and names the other document, the one posted last if
    there are several, with its date and total. Whoever sees that they are two papers ticks *Another paper* on the draft and
    posts. The tick lets a number through that is alike, never one that is the same. It goes with every save that changes the
    number or the supplier, also one that sets it, and Copy does not take it; the draft that *Correct* makes keeps it (rule 408
    of stage 7). A bill or credit is posted only if the computed
    total equals the paper's. To match the paper, the amount of a line may be typed over by up to five of the currency's
    smallest units, and the tax of each rate by up to that or 1 percent of the computed tax, whichever is more. On a credit
    with quantity the amount may be anything up to what is left.
70. It may bill goods that have not come yet: *billed* may be above *net received*. The difference is the quantity *billed, not
    here* of the order line or the plain line, with a list of its own, to which the list of payables due points (*Screens*).
    *Pay* names in its answer the bills whose goods are not all here, with item and quantity; which bill of a line that is
    follows rule 74: what came is laid on the bills posted first.
71. **Accept difference**, by Purchasing or the accounts manager, is needed when a goods line's *billed* would be above
    *net received* + *open*, which is what came and was kept and what is still to come, when the price after discount is
    above the order's as last confirmed, compared per base unit, and above what *Bill* would give the line today, when
    the order line has no price, or when an amount or the tax was typed over by more than rule 69 allows. What *Bill*
    would give is the order's price in the unit of the line, rounded to 5 decimals, less the order line's discount. So a
    price that is higher only because *Bill* rounded it up needs nobody. For a very small price the rounding is a large
    part of the price; whoever has such prices orders in a larger unit. A bill for goods that are on their way needs
    nobody (rule 70), one for goods of an order that was closed without them does, and so does one for goods that went
    back for good. What an item may exceed its purchase order by (rule 35) counts once it has come. Only the bill being
    posted is asked about: one that was posted before the order was closed, or before the goods went back, stays as it
    is, and its goods show as *billed, not here*. For a plain line the price *Bill* gives it stands for the order's, and
    its *net received*, which is zero once the movement is reversed, for what came: a return without an order names no
    receipt, so nothing can be taken off, and the bookkeeper enters a credit (rule 72). It keeps on each line what it
    accepted: by how much too many, by how much above the price *Bill* would give, in the unit of the line, without a
    price, typed over. Changing the bill afterwards takes the acceptance away. Post compares again: a line that differs
    by no more needs nobody, and one that differs by more or in another way, for example because another bill was posted
    meanwhile, is refused and named, and needs *Accept difference* once more. A lower price on the line needs nobody.
    When Post refuses a line for its price, whoever holds *Sees costs* reads the order's price and the bill's; everybody
    else reads the line and the order, or the movement, and neither the order's price nor the one that *Bill* would
    give. **Accept Difference** first shows, in its window, each line that it would accept: the line, the order, by how
    much too many, the order's price and the bill's, that the order line has no price, for a plain line the movement and
    the price that *Bill* would give in the place of the order and its price, or that the amount or the tax was typed
    over; nothing is accepted before that window is confirmed. It asks for *Sees costs* beside its own right, so nothing
    in it is left out. When the bill was changed after the window was opened, or what would be accepted is no longer
    what the window showed, because another bill was posted or the order was confirmed anew, the press is refused as
    *just changed*. A press that does not say what the window showed accepts nothing. Where no line of the bill needs
    it, also because its price is lower than the order's, the window lists nothing and says that there is nothing to
    accept; confirming it is refused with the same sentence, and nothing on the bill changes. A press that carried lines
    from the window and finds none to accept any more is refused as *just changed*. Whoever lacks one of the two rights
    is refused for that before the bill is looked at, so the sentence tells nobody how the bill's price stands to the
    order's.
72. A supplier's credit follows rule 57. Tax typed over to match the paper (rule 69) changes what is owed, not what is left of
    the bill line's tax; when the credit names several bills, the typed tax is shared over the lines of its rate as in rule 53.
    Its date is the paper's and need not wait for the goods to go back. With quantity it is at most billed − net received. Goods
    of a receipt or a stock movement that was reversed count as not received, so a credit with quantity can take them, also for
    a purchase without an order; its amount is worked out as for every credit with quantity (rules 57 and 69), from what the
    credits before it have left of the bill line. **Credit** proposes less: billed − net received − *open* − what other draft
    credits hold, never below zero, newest bill line first as in rule 58, so nothing for goods that are still to come or to be
    replaced. The unit of the quantity, and *Credit* and *Price Only* on a posted bill, are as in rule 58. For goods that were
    sent back by a stock movement, and not by a return that names their receipt, it is *price only* and the bookkeeper marks it
    *for goods sent back*. Only a line that is *price only* and names a bill line of a stock item can have that mark. Saving
    takes it off any other line, such as one for a service or one with a category, and on a line posted before this rule was
    there it counts for nothing. A credit with the mark changes no cost (rule 74): the goods have left at the average. Goods
    whose bill is not here, because they were bought before the change-over, are credited on a line with a category and without
    the mark. It does not count as credited for goods, and the category names the account to which the accountant books the cost
    journal's line for goods sent back.

**What goods cost**

73. **The value ledger.** Each row gives an amount to one row of the stock ledger; all its rows together are what that movement of
    goods was worth. Transfers have none: an item has one cost for the whole company, whatever warehouse or batch. Services have
    none either, so no figure at cost holds them: not *received, not billed*, *billed, not here* or the cost of what was *settled
    outside*. Every other row of the stock ledger is valued, whatever document wrote it: one the job does not know goes out at the
    day's average and comes in by the first step of rule 78. Rows are dated so that every day is right by itself: for each row of
    the stock ledger, its value rows dated through a day add up to what rules 74 to 79 give from the documents dated through that
    day, and from no later one. A document counts from its own date; a price changed on a purchase order counts from the day of
    that Confirm. So a row is never dated before the movement it values or before the document that brought it, and a document
    entered late changes each day from its own date on by what was missing there. No row is dated in a period closed for accounts,
    because no document is (rules 13, 86 and 87); a row that would be all the same takes the first open day.
74. **Bought for an order.** What a receipt line *keeps* is its quantity less posted returns that name it, and nothing when it is
    reversed. The quantity billed for an order line is laid on what its receipt lines keep, first posted first; the bill lines too
    are used in the order they were posted, each less the quantity credited on it. A bill line's cost is its company amount less
    its credits, those marked *for goods sent back* left out, each credit counted at the bill's exchange rate and not its own (by
    *Sharing an amount* over the bill line's amount, in the order they were posted). When its rate counts as cost, the line's tax
    (rule 53) is added: converted at the bill's rate and rounded by itself, and each credit takes the same part of it as of the
    amount, by *Sharing an amount* over the bill line's amount. This cost is shared over the quantity still billed, first what is
    laid on the receipt lines, in the order they were posted, and last what is *billed, not here*. When nothing on the line is
    billed any more, what is left of this cost belongs to no goods: it is on no value row and is not *billed, not here*. It stays
    in cost of goods (rule 91), and the bill line is listed for Accounts under *Credited short* until a credit *price only* takes
    the rest. What the receipt lines keep beyond that is *expected*: the amount of the order line's cost row in force on that day
    × that quantity ÷ its *ordered*, at its exchange rate, shared over the receipt lines in the same order. Without a price on
    the order line, or with *ordered* 0, it has no cost (rule 78). A posting that changes any of this (receipt, return,
    reversal, bill, credit, Confirm of the order) brings the value rows of the order line to this state by adding the
    difference, for each day from its own date on (rule 73), *expected* and final kept apart.
75. **Bought without an order.** A receipt of stage 1 costs quantity × unit cost, rounded; with the reason purchase that
    is *expected* until it is billed or settled outside. A bill for a plain line is laid on it as in rule 74. What is
    not billed costs the cost of the whole line × its quantity ÷ the line's quantity, rounded. With a set cost the whole
    is what the line keeps: that quantity × the cost per base unit, rounded, is shared over it in the same way. **Set
    cost** gives a line that brought goods in without a cost of its own, or with a wrong one, a cost per base unit: a
    plain receipt, a receipt for an order line without a price, goods found in a count. It does not touch what is
    billed. Its rows are of kind *price*; on a receipt for an order line, or one with the reason purchase, they stay
    *expected* until the line is billed or settled outside. On a receipt for an order line a set cost holds on the days
    on which the order line has no price: a price that a later Confirm gives holds from the day of that Confirm for
    everything not billed (rule 74), and the set cost holds again from the day of a Confirm that takes the price away. A
    set cost for such a line is refused while the order line has a price on the date of the entry, and the message names
    the way on: reopen the order, correct the price, confirm. Where the line keeps nothing any more when the entry is
    posted, the message names another way, because a Confirm counts from its own day (rule 73) and the goods are gone by
    then: it names no order, and says that the cost can hold only on a day on which the line still kept goods and the
    order line had no price, earlier or later than the date entered, or that there is no such day. One dated on a day
    before the price came is possible, and holds for those days. A set cost gives no cost on a day on which the line
    keeps nothing, because all of its goods went back by returns that name it or the receipt is reversed: what went back
    comes in and leaves as rules 77 and 78 say, whatever was set. So at the end of such a day no goods are worth more or
    less by it, except through what was fixed while it held: the shares that an added cost gave by value (rule 76) and
    the expected cost of a work order (rule 80). What else it changed on the days before is taken back dated the day on
    which the goods went (rule 73), and it holds again from the date of the reversal of a return. A set cost for a line
    that keeps nothing on the date of the entry and on no later day (before its receipt a line keeps nothing), as the
    documents stand when it is posted, is refused, and the message names the line and the day from which on it keeps
    nothing. No other one is refused for this, also when it is posted after the goods went; when a line of it keeps
    nothing any more, the answer of Post says so for that line and names the last day on which the cost can hold: the
    day before the one from which on the line keeps nothing, also where a price on the order line or a set cost with a
    later date holds from an earlier day, and says that from the next day on nothing is worth more or less by it, also
    not what was used or sold meanwhile. The reversal of a set cost is posted whatever the line keeps. Goods found in a
    count always stay with their line: a count is not reversed. Of several set costs for one line the one with the
    latest date holds, and of one day the one posted last; a reversed one counts until the date of its reversal. The
    cost on a line of the entry is typed for the item that the goods have when the line is saved. When the goods were a
    draft then and have another item by the time the entry is posted, Post refuses the entry and names the line and both
    items: 5.00 typed for a desk would become 5.00 for a screw. The line is saved with its cost anew.
76. **Added cost** (freight, duty) is spread over the receipt lines named, of either kind, by value (their *price* rows at that
    moment; by quantity if these are all zero) or by the base quantity they keep then, in line order. *That moment* and *then* are
    the moment the entry is posted, whatever its date. Post writes each line's share on the line, and nothing changes it later: it
    is part of the document, as if it had been typed. A cost that somebody types on a line of an added cost is refused: that is
    what *Set cost* is for. An entry names a receipt line once, and its amount is above zero. When it
    names a line of a supplier's bill, that line is one without goods or for a service; a line for a stock item is refused,
    because its cost is on its receipt already (rule 74). The amount is that line's cost as rule 74 works it out, so what credits
    posted before have left of its company amount, with its tax when that counts as cost. Post fills it in when it is empty, and
    another amount is refused; a carrier's line that is only partly for these goods is entered as two lines on the bill. A line
    is used once: a second entry can name it only after the first is reversed, and is not dated before that reversal. The entry
    is not dated before that bill. It can be dated before its goods came, and counts from the day they came (rule 73): until
    then the freight stays on its own account. An added cost cannot name a receipt line that keeps nothing when it is posted,
    or one for a service. A supplier's bill is not reversed, its line not credited, and a credit of that line not reversed,
    while a posted cost entry names that line; the cost entry is reversed first, and none of the three is dated before that reversal. An added cost stays
    in full with what its receipt line keeps. When the line keeps nothing any more, the added cost is taken off again, dated as
    the return or reversal that emptied the line, and the cost entry is listed for Accounts under *Added to goods that are
    gone*. It is put back, dated as that reversal, when the return is reversed. From the day on which it is taken off, every day
    is worked out as if it had never been added (rule 73), the days before it too: it is in no average, also not in that of
    everything (rule 77), and in no last known cost, and what left meanwhile changes with it, dated that day. What the days
    before show through themselves stays. In rules 89 and 91 what is taken off counts
    under *added cost* as minus, so it stays on the account of the bill line it names.

    The reversal of a cost entry, of either kind, is an entry of its own with the status *reversal* and the kind, amount,
    spread, lines, costs and shares of the original, above zero as they are there (as with a payment, rule 68). Wherever cost
    entries are added up (rules 89 and 91) it counts with the opposite sign, dated as the reversal.
77. **The average.** For one item and one day: average = (value at the start of the day + the cost of what came in that day) ÷
    (quantity at the start + the quantity that came in). It is never rounded; an amount taken from it is quantity × value ÷
    quantity, rounded once. Everything that leaves the company that day leaves at it, whatever the warehouse, batch or time of
    day: sales, own use, scrap, count differences, returns to suppliers that name no receipt. Only *what goes back* does not,
    see below. In order of posting time, document number and line number, what leaves shares the value by *Sharing an amount*,
    with the quantity and value of the day. So when the quantity is zero the value is zero.

    **What goes back** leaves at what it came in at: a return to a supplier that names its receipt, as long as that return is
    not reversed, and the reversal of whatever brought goods in: a receipt, a return from a customer or from a work order, a
    production report. What it came in at is what the second step of rule 78 gives the goods that it takes back, worked out for
    each day from the documents dated through it (rule 73), and not the price of the receipt. Several returns of one receipt
    line share the amount of all that went back of it, by date and within a day in posting order (*Sharing an amount*). When a
    later document changes what they came in at, what they left at changes with it. What goes back is taken off the quantity and
    the value of the day first; the average at which everything else leaves is that of the rest, and that is also the average of
    the day where rule 78 asks for the last known cost; where nothing is left beside what goes back, it is that of everything.
    What rule 78 brings in on that day itself comes in at an average worked out with what goes back, as on the days before. In
    two cases what goes back that day leaves at the average with everything else, as if this paragraph were not there: when it
    takes all that there is and the value is not exactly what it came in at, so that no value stays without goods; and when it
    takes less than all, but the value is not above what it came in at, because the average has since fallen below what they
    came in at, by cheaper goods or a corrected cost, and most of the stock has left. Otherwise the goods that stay would be
    worth nothing. So a cent more or less in stock can decide which of the two amounts a return leaves at; that is meant, and
    nothing is lost either way. The other way round, the pieces that stay can be worth more apiece than any were bought for:
    when cheap goods go back after dearer ones have raised the average and most of the stock has left at it, or when the receipt
    was the first of its item and so came in at zero (rule 78). That is accepted too (EX-03-264). The right receipt for a
    mistyped one is therefore entered with the date of the wrong one. When a receipt is reversed, some of the item has left
    since its goods came, and there was nothing else of the item on that day, neither on hand nor coming in, the answer of
    *Reverse* says so and names that date. What a conversion brought in goes back by rule 370.
78. **What comes in at the average.** These come in at an average of their day, each by itself, in two steps. First what stays
    without a cost of its own: goods found in a count, receipts without a cost, and goods that come back by a stock movement
    without a unit cost (reasons returned by customer and brought back); their average is worked out without anything this rule
    names and without costs added to their lines (rule 76). Then what undoes a movement: goods a customer brings back, material
    brought back from a work order (rule 129), or whatever took goods out and is reversed, on the same day they left, the part
    of a receipt that was returned to the supplier, and a receipt, or a return from a customer, that was reversed; their average
    is worked out without any of these, but with the first step and every added cost, so they change nothing for what stays. A
    return from a customer that is reversed is worth, from the date of its reversal on, that average of the day it came in; the
    reversal itself leaves by rule 77, *What goes back*, as with a receipt. A receipt line can have two of these parts, what
    went back and what it keeps without a cost; each part is rounded by itself. So a mistyped cost or goods sent back do not
    stay in the average. If a step finds nothing else there that day, its goods come in at the item's last known cost (the
    average of the last earlier day that has one: a day on which work orders took the last of the item, rule 133 of stage 4, or
    on which it was in an empty ring, rule 365 of stage 7, has none), else at zero. Receipts for orders and with the other
    reasons that
    have no cost of their own, and goods found, or returned or brought back by a stock movement, that came in at zero because
    there was neither stock nor a last known cost, are listed under *Costs missing* until a cost is set or billed or a Confirm
    gives the order line a price. Goods that the second step brings in at zero tell no cost when nothing else was there that day
    and there was no last known cost, as when the only receipt of an item was sent back or reversed. An average that is worked
    out from nothing but such goods tells no cost either, and neither does a last known cost that is taken from such an average;
    what the second step brings in at one of them is such goods too; and so is, as long as it is worth nothing, what a
    conversion or a work order makes of nothing but such goods, and what comes back of them on a later day (rule 79). What work,
    outside work or an added cost has made worth something tells a cost. Goods that are worth nothing only because the expected
    cost of their order misses a value (rule 130 of stage 4) tell none either. Goods found, or
    returned or brought back by a stock
    movement, that come in at zero by such an average or such a last known cost are listed as if there had been neither stock
    nor a last known cost. No amount changes by this. The list has the items, and an item opens on the receipts and lines
    that miss a cost. The line
    of a return document or of a reversal is never listed: it follows the row it names. Until part 4C of production is
    installed, goods made by a production report are such receipts, and a cost cannot be set for them. A receipt with the reason
    *found* counts as goods found in a count, here and in rules 89 and 91.
79. Goods that a customer brings back on a later day by a return that names their delivery, and whatever took goods out and
    is reversed on a later day (an issue, a delivery, a return to a supplier), come in at what they left at: the value of
    the original row, less what came back on the day it left (rule 78) and never less than nothing, is shared over what came
    back on later days, by date and within a day in posting order, with the quantity that was still out at the end of the
    day it left; also when that value changes later. A return that is reversed takes no part from the date of its reversal
    on. For material brought back from a work order (stage 4) the original is everything that left for that order on earlier
    days of that item and batch, less what came back of it before. An issue, or a report that took materials, that is
    reversed is, from the date of its reversal on, no part of the original: what came back, on the day the goods left or
    later, is worth its share of what then remains, and the reversal itself, when it is dated on a later day than they left,
    comes in at what they left at. A return from a work order that is reversed is worth from then on what rule 78 says of a
    return from a customer that is reversed, and neither it nor its reversal counts in what the order has cost. So an order
    whose issued and taken materials are all reversed or brought back has cost nothing for them, as long as nothing came
    back beyond what had left up to then; only where goods come in on the day they left can some cents remain, because each line
    is rounded by itself (rule 78), or, on a day on which something else goes back, the difference between the two averages of
    rule 77. Rule 113 refuses what would bring back more than had left up to then. Where more
    has come back all the same, because it was posted before that rule was there or because a return that was reversed
    counts until the date of its reversal, what comes back beyond it comes in at the average of its own day, by the second
    step of rule 78, on one line together with what left on that day (rule 129) and rounded once with it (with which part, the
    end of rule 133 of stage 4 says); it counts as come
    back, with its value, for every later return, whose share is never less than nothing. When it comes in at zero, because
    there was neither stock nor a last known cost, it is not listed under *Costs missing*.
80. **The costing job** runs every ten minutes and brings the value rows of kind *average* to what rules 77 to 79 give, by adding
    the difference. For each item it starts at the earliest date of a document posted since the item was last valued, and brings
    every day from there on to the state of rule 73. What it writes depends on the documents alone, not on when it ran or on what
    else was posted meanwhile (*Upgrading* has one exception, the exchange rate of old orders); only the expected cost of a work
    order is kept as the job first worked it out (stage 4). An item is valued after the items it was made from (stage 4).
    *Average* rows are never *expected*.
81. What is promised: all rows of one stock ledger row add up to its cost from all documents posted; on every day, an item with no
    stock has no value; nothing in a period closed for accounts changes; a day closed for stock only still changes by a bill dated
    in it. Costs of today are provisional until the day is over, because what comes in later today counts. The value on a past day
    is what the documents dated through that day give; a bill that comes later for goods of that day shows on the bill's date.

**Earned**

82. The margin of a sales bill line = its company amount without tax − its cost. Its cost = base quantity × the value of
    everything delivered on that goods line, less what came back, ÷ the quantity delivered less what came back, reversed
    deliveries and returns left out, rounded; when all came back, both without taking it off; when nothing is delivered any
    more, zero. A credit with quantity counts both as minus; *price only* and lines without goods have no cost. A reversed
    bill keeps its row, and its reversal counts both as minus, dated as the reversal, so that the margins of a month add up
    to what was billed in it. A service has no cost: its margin is its amount. A line whose item is under *Costs missing*,
    of a credit too, with or without quantity, says *cost missing* and shows no margin, and totals say how many such lines
    they leave out. When a cost changes, the margin does too, also of a closed month: it is for managing, not for the
    accounts. Each bill line is rounded by itself, so the costs of a delivery that is billed in several bills can differ by
    some cents from what it left at in the value ledger; nothing is moved between the lines for that.

**Who owes what**

83. On any day, what is open on an item is the sum of its entries dated on or before that day. **Ageing** puts it by days overdue
    on that day: not due, 1 to 30, 31 to 60, 61 to 90, more. Items below zero that have no due date stand in a column of their
    own, *not used yet*; one above zero without a due date is due on its own date. Each currency has its own rows and its own
    sum; currencies are never added up. A day after today can be chosen: that shows what will be overdue if nothing is paid, and
    the window says so. Ageing for a past day puts each item by the due date it has now.
84. A **statement** for one party, currency and period shows the balance before it, every bill, credit, payment, write-off and
    Undo of a write-off in it by date with the balance after each, the balance at the end, and what is open. On one day they
    stand in this order: bills, then credits, then payments, then write-offs, each kind by its number, a write-off by the
    number of the document it is on. So a bill paid on its day stands before its payment. An *opening* item stands with the
    bills. A reversal stands after everything else of its day, those of bills and credits by their number and then those of
    payments, each with the Undos it makes directly before it. Any other Undo stands directly after its write-off if that is
    of the same day, and otherwise with the write-offs. What this leaves open goes in the order in which it was written. So
    of one day a reversal never stands before what had to be taken back first. Matching does not appear: it changes no
    balance. Each document is shown with its reference beside its number: of a supplier's bill the supplier's number, of an
    *opening* item the number it had before, of a payment what the bank says.
85. **Credit limit.** Confirm of a sales order is refused when the customer is on hold, or has a limit and the following is above
    it: all open receivables, those below zero as minus, + what is to bill + what is open on the customer's confirmed orders, this
    one included, less the goods that are billed above *net delivered* on them, for each line no more than is open on it, at the
    bill's price, all with tax. So a replacement is not counted twice, and where nothing is open nothing is taken off. What is
    taken off has the tax of its bill: of each line of the bill, the newest first, what credits have left of its amount and its
    tax. What is open on an order is taxed by itself, and so are what is *to bill* on it and the goods of each stock movement
    without an order, so this can differ by a cent from the bill that comes later. What is not delivered yet counts at what
    *Bill* would ask for it, as what is *to bill* does: where the unit of an order line holds something else by now, *Bill*
    counts in the base unit, at a price rounded to 5 decimals (rules 36 and 51), and the order counts with that, a little more
    or less than its own total. Amounts are added up per currency and each
    sum is converted once, at the rate in force today, rounded; if a currency has none, Confirm is refused and says so. A
    reopened order counts with what is *to bill* only. A plain line counts at the price *Bill* would give it, and with nothing
    if there is none. An empty limit is none; zero means no credit. The accounts manager's **Approve credit** on the order lets
    it be confirmed. It approves the total that Confirm would give the order, tax included, for an order from before the tax
    too, and holds until a later Confirm has a higher total or the customer or the currency of the draft is changed. For both
    totals a line of which something is billed counts so: each bill line in force that names it counts, with what is still
    billed on it, at its own price after discount and its own tax percentage wherever *Bill* would give that bill line a
    lower price or percentage today, with the order line as this Confirm would leave it, in the unit of the bill line and
    with the price rounded as *Bill* rounds it. The rest of the line, to which a bill line that is not dearer belongs too,
    counts as the order has it, and never with less than nothing. The parts of a line are added up exactly and rounded once,
    as the amount of an order line is, and tax is worked out per rate as for the order. So new goods do not take the place of
    goods that are billed already. **Take Approval Back**, on an order that is approved, is the accounts manager's too: from
    then on the order is one that nobody approved, for its next Confirm and, if the customer is on hold, for its next
    delivery. It takes the order by a conditional write as *Approve credit* does, and says so when there is no approval to
    take back. A closed order keeps its approval, for when it is reopened, until it is taken back; that is possible while it
    is closed. What was confirmed and delivered stays, and so do drafts of deliveries, which Post refuses during a hold.
    *Approve credit* is for a draft, also a reopened one, and for a confirmed order; a closed one is reopened first. A
    cancelled order keeps its approval for good, as the record of who approved it: both buttons are refused on it. For
    a customer on hold no delivery is posted either, except on an approved order, and no issue with the reason sale; returns
    stay possible. Whoever is refused for a hold is told so: the message names the customer and says that the accounts
    manager takes the hold off or approves the order. It names no amount, and it says nothing of the limit, which is asked
    about when the hold is gone. A payment or a new limit needs nothing else. The job of rule 43 passes over the orders of a
    customer on hold that are not approved; *Reserve* by hand and goods bought for the order (rule 45) still reserve. What
    they hold already stays until it is released, and the overviews of Accounts and of Sales list it.
85a. **Overdue at Confirm.** Confirm of a sales order whose customer has overdue items goes through, and its answer says so: for
    each currency a line of its own, with the sum of what is overdue and the days of the item that is overdue longest, as
    *Ageing* of today has them (rule 83). So a bill that is paid in part counts with what is open on it, and one that is due
    today does not count. What is *not used yet* in that currency, such as a payment that nobody has matched or a deposit for
    another order, is not taken off;
    it stands on the same line when there is any, because it can be that the customer has paid. The order's own currency makes
    no difference.

    It is said with a credit limit and without one, at every Confirm of the order, also when *Approve credit* let it through and
    when Confirm asks somebody to approve the order first (stage 7). Nothing is ticked, nothing is kept and nobody is told
    besides. When Confirm is refused, only the refusal is said. For several orders at once the answer names each such customer
    once. The page of a draft or reopened order says the same before anybody presses. Both say it only to whoever holds the
    right `erp_see_credit`; anybody else confirms as before and is not told that something was left out. A blanket order says
    nothing of it, the orders made from it do. There is no setting that stops the order: for that the accounts manager puts the
    customer on hold (rule 85).

**Closing**

86. Documents of this stage dated on or before *closed through* are refused, and none is dated later than today. Matches, Undo and
    write-offs are dated by rules 64 to 66. Rule 13's closing stays for stock.
87. Accounts are closed only through a day before today that stock is closed through, and stock is not reopened to a day
    before the accounts are. A closing through a day is refused while an earlier day is open that a cost journal was made for
    (rule 91): it names the earliest such day, which is closed first. Otherwise the journal of the later day would book what
    was changed on the earlier one, and the earlier day's own journal would book it once more. A closing of stock is entered
    for the organization of whoever enters it, and an entry that names another one is refused.
88. Closing accounts waits for the costs: it is refused while an item was last valued before the newest posting that touches it
    and is dated on or before the day closed, or has such a posting and was never valued. It names such items and says when to
    try again. A posting with a later date is not waited for: it changes nothing through the day closed (rule 73). Draft bills
    and payments dated in the period are listed, not refused. A reopening waits for nothing.
89. Closing stores the **month in figures**, from the day after the newest closing before it that still counts (without one,
    from the beginning; a reopening is none) through the day closed, worked out from the documents dated through that day, in
    company currency unless a line says otherwise. A closing counts no more once accounts were opened after it to a day before
    its last one, because documents may have come into its days since; opened to its last day itself, it still counts. So the
    closings that count follow each other without a gap from the beginning, and after every closing each document dated
    through its day stands in exactly one of them. The page says of a closing from which day through which day it is. *Close
    Accounts* through the day that accounts are closed through already is not refused: it stores nothing, and the answer says
    that they are closed through that day already. The month in figures has:
    - stock value at the start and at the end, and every change between by what caused it, as in the table below. Start + changes
      = end. The start is worked out, and the page says so where it differs from what the closing before it
      that still counts stored;
    - received, not billed: the *expected* amounts of kind *price* at the end, and, for receipts for orders or with the reason
      purchase that have no cost of their own, what the goods they keep came in at, those that are never *to bill* left out; and
      billed, not here (rule 74);
    - delivered, not billed, at cost: for each goods line on the sales side, what is delivered (net) and not billed × the cost
      of one, by rule 82: the value of what was delivered on the line less what came back, ÷ its quantity, both dated through
      that day, rounded once for the line. Lines that are never *to bill* and services have none;
    - came back, still billed, at cost: the same for the lines on which more is billed than delivered (net), because goods came
      back and are neither credited nor replaced yet; when all came back, the cost of one is that of what was delivered;
    - delivered, not billed, at price: without tax, at what *Bill* would ask for it, by the price the order line was last
      confirmed with (rule 51) when the figures are worked out, another currency at the rate in force on the last day. Worked out again for
      a closed period this
      price can differ from what the closing stored, and the page of that period says so;
    - billed to customers and by suppliers, less credits, without tax: the sum of the lines' company amounts (rule 55); tax per
      rate, that of customers and that of suppliers apart, each bill's tax of a rate converted once; of the amounts, credited by
      suppliers for goods: their credit lines for stock items that are *with quantity* or marked *for goods sent back*. *Opening*
      items stand on a line of their own, and so does the cost of suppliers' bills *settled outside*, before credits;
    - money received and paid per money account, in its currency; write-offs per reason and currency, not converted;
    - receivables and payables at the end, per currency, and beside them, not in them, the deposits of customers and those paid to
      suppliers, shown above zero. Receivables less customers' deposits are the total of ageing on that day (rule 83).

    | Cause | What counts |
    |---|---|
    | bought | receipts for orders and with the reason purchase, less their reversals, and what bills changed later |
    | sent back to suppliers | returns to suppliers, at what they left at (rule 77). It differs from what suppliers credit wherever the goods did not come in at their price (rule 78) or left at the average (rule 77, and rule 365 of stage 7), also when nothing else was there that day |
    | added cost | cost entries of the kind *added cost*. A *set cost* counts with the line it values |
    | sold | deliveries and issues with the reason sale, less returns from customers and reversals |
    | own use, samples, scrap, opening stock, other | the reasons of stage 1 |
    | brought back | what stock movements with that reason brought in. They do not say what the goods had been issued for |
    | counts | what was found and what was missing, in a count or by a receipt with the reason *found* |
    | production | what was made, less what was used in making; what a work order's return brought back counts here |

    The page can be opened for the running period too. A reopening stores no figures; the next closing stores new ones beside the
    old, for the same days, and the page of a closing that counts no more says so.

**To the accounting software**

90. **Export** collects every bill, credit and payment that was posted, also one reversed since, dated through a chosen day,
    and every match and write-off through it, that is in no export yet. The day may lie in an open period, but not after
    today. An export collects until nothing is left for it, and that moment decides, not the press of *Make Export*. Of what
    it collects, everything that was posted, matched, undone or written off before that moment belongs to this export, and
    what comes after it goes into a later one. An export that stopped before that moment goes on collecting; for one that
    stopped after it, the moment stays. A closing that is made after that moment goes into a later export too. One that was
    made before it has its journal in this export as rule 91 says, unless accounts were opened again and it counts no more
    (rule 89) when its journal is made: then it has none. An export with nothing in it is allowed, and its answer says that
    it is empty. Each goes into one export only. A document and its reversal, or a match and its Undo, that would be in the
    same export and are dated in the same calendar month are both left out; with the two documents go the match between them
    and every other match and write-off of either, with its Undo, whatever its date. The match of an *opening* item with its
    reversal is left out too. Otherwise the reversal goes out as the opposite document, in the same export or a later one.
    *Opening* and *settled outside* are never exported. A match or write-off of an *opening* item is exported: it names the
    item by the number it had before (rule 60) and by ours, and says *opening*, because the accounting software has that
    item from the change-over. So an export names no document that neither it nor an export before it holds, except those it
    marks *opening* or *settled outside*. The files of an export that is made can be downloaded again at any time. One
    export at a time is *being made* or *being taken back*. Meanwhile no other is started and no other is taken back, and
    its own files are not offered. One that stops with an error keeps its state and says what stopped it, and the app goes
    on with it by itself, every minute, until it is done. One that stopped while it was *being made* can be given up: *Take
    Back* takes it back as it takes a made one, and it ends as *taken back*; nothing of it was offered. An export counts as
    stopped as long as it has a reason for stopping, also while another server still writes the same one; nothing is written
    twice by that. One that is being
    made and has not stopped is not taken back. Taking back the newest export frees what is in it, and the closings whose
    journals it had.
91. An export offers standard spreadsheets: the customers and suppliers its documents name, bills and credits with their lines
    and accounts, tax, payments with what they settled by the matches in the same export, and matches and write-offs. A credit
    has its amounts above zero and says that it is a credit; a reversal has a minus. A write-off has the sign of its open
    item: above zero on a bill, a minus on a credit, on a deposit and on money that was paid too much, for customers and
    suppliers alike, and an *opening* item either way; its Undo has the opposite sign.

    For every closing that no export holds yet, that still counts (rule 89), and whose day is on or before the day chosen for
    the export, it adds the **cost journal**, one entry that balances (two for a closing through a day in between, and every row
    says through which day its journal closes) and stands beside the bills, which book purchased goods to *cost of goods*: the
    change of stock value; the change of *received, not billed*, on the other side; the change of *billed, not here*; the change
    of *delivered, not billed* at cost less *came back, still billed*, to the account of *delivered, not billed*, so that goods
    cost something in the accounts when they are billed and not when they leave; own use, samples, scrap, count differences and
    what was brought back to their accounts; opening stock and the cost of what was *settled outside*, before credits that name
    it and with plain lines without a supplier left out, to the account of opening stock; what was made and used in making to
    the account of production; an added cost to the account of the bill line it names, on the other side, and it is the account
    that the bill line was exported with, or that of now when it is in no export (see below); and *cost of goods* takes the
    rest. With the bills that is the cost of what customers were billed for, as rule 82 has it but for cents, and of what was
    sold to nobody by name, less what customers brought back by a stock movement, on the day it came; and, in the two cases of
    rule 77, what a reversed return from a customer came in at less what its reversal left at; and, each on a line of its own,
    there are four things that have no account: goods with the reason *other* and added costs that name no bill; what goods sent
    back to suppliers and reversed receipts left at, less what they had come in at, which is nothing but in the two cases of
    rule 77, or, where no receipt is named, less what the supplier credited for them; the difference between a credit's exchange
    rate and its bill's on goods lines; and what is left on bill lines with nothing billed (rule 74).

    **What stands on *delivered, not billed*** leaves it by a bill or by *settled outside*, both to cost of goods, or when the
    goods come back; what stands there below zero, by the credit or the replacement. Nothing else takes it off: not Close of an
    order whose goods nobody bills, and not time. The page of the month in figures opens on the lines behind it. The cost of one
    is that of the whole goods line, also for what is billed: when a later delivery on the line leaves at another cost, the part
    that was billed before takes its share of the difference, and cost of goods with it, on the day of that delivery.

    On a supplier's bill or credit, tax of a rate that counts as cost stands on its line's account in the spreadsheets, not
    under tax. On a bill or credit to a customer it stands under tax, whatever the rate says. The amount and the tax on the
    bill's own row are the sums of its rows for lines and for tax; its total is the bill's, as before.

    **An account that is changed**, in Settings, on a category, an item group or a money account, or because an item is moved
    to another group, holds for what is exported from then on. What was exported is not moved, and what takes back something
    exported goes where that stands: the line of a reversal takes the account that the line it reverses was exported with, the
    reversal of a payment the account of its payment, and a credit line that names a bill line the account of that bill line,
    each in the export that holds it now, which may be this one; where it is in no export, the account of now, and an account
    that was empty there stays empty. A line for a stock item on a supplier's bill or credit is left out of this: it stands on
    *cost of goods* as that account is now, also on a reversal and on a credit, because what stands against it is the
    journal's row for cost of goods, and that row is on the account of now. A journal takes the journals before it off by what
    a row is for, whatever account that row named. Only added costs are taken off account by account: what the journals before
    it booked as added cost on an account is taken off what the bill lines of that account add now, so an added cost that is
    taken off again (rule 76) goes back to the account it was booked on. The code of a tax rate is always that of now; whoever
    needs another code makes a new rate. An account that is changed in Settings while an export has stopped can stand in its
    journals and not in its files, or the other way round. That is accepted: *Take Back* and a new export put it right.

    A journal is dated the day of its closing, and holds the figures from the beginning through that day, less everything that
    the journals made before it, in this export or an earlier one, book on that day or an earlier one. The journals of one
    export are made in order of the day they close, oldest first. So a month closed again after a reopening adds only what
    changed. Where an export goes through several closings and leaves out a document and its reversal (rule 90), the journal of
    a day between the two contains the document and that of the later day takes it off. Between these days the books are off by
    it. That is accepted. **A closing through a day in between**, a day that no journal was made for while there is a journal
    for a later
    day, needs one entry more: the later journal has booked already what the new one holds, as far as it was posted then. The
    new journal therefore has a second entry in the same export, with the rows of the first, each amount on the other side,
    dated the next later day that a journal was made for, also when that day lies after the day chosen for the export. So
    nothing is booked twice, and from that later day on the books stand as they did, until that day is closed again, which rule
    87 asks for before any later day is closed, and its journal adds what changed. In this rule and in rule 87 a journal is one
    also when it had no change and no rows, also when its closing counts no more since (rule 89), and from the moment it is
    made, also while its export is still *being made* (rule 90); one whose export is *taken back* is none; while it is *being
    taken back* it still is one. The export keeps which closings its journals took, also when a journal has no change and so no
    rows. The accounts are fields in Settings. One that is empty stops no export: its cell is empty.
92. For **QuickBooks Online** it also offers bills to customers in the layout that product imports, at most 100 bills and fewer
    than 1,000 rows in a file. Everything else in the export is listed to be entered by hand or taken from the bank: customers'
    credits, reversals, bills with a line below zero, payments, and matches and write-offs, because its import does not take them,
    and all bills, credits and payments of suppliers, for which there is no file yet. In the United States it does not import
    invoices once sales tax is set up; the manual says so, and that the standard spreadsheets are the way there until the live
    connection.

**Currencies**

93. The company currency is chosen once, in the platform's settings (*Setup › Company Settings › Language & Region*) or by the
    environment variable `OS_LOCALIZATION_CURRENCY` of the server, before anything is posted: unit costs, credit limits and all
    company amounts are in it. From part 3A on it cannot be changed, whether there are bills or not; a company that chose the
    wrong one starts again with an empty installation. The installation guide and the first page of the manual ask for it in the
    step that sets the time zone, and say that it is final. While none is chosen, no bill and no payment is saved, and the
    message says where to choose it; goods can be posted, no value row is written for them, and once it is chosen the costing
    job values what was posted before as the first valuation does (*Upgrading*). A currency that comes from the variable needs it until the first
    bill or exchange rate is saved: only then is it kept. A server for several organizations has the currency of each in its
    settings and not in the variable: the job takes each organization's own setting, and would not see that the variable names another.
94. The currency of a bill, a payment or an order is that of its customer or supplier, and the company's when they have none. On
    the form it is filled in when the customer or supplier is chosen, also over what stood there, so that the person sees it
    before saving; it can be changed until a line has been saved on the document. On a bill it cannot be changed after that,
    also when the line is deleted again: whoever chose wrongly makes a new bill, and the refusal says so. On an order or a
    payment a deleted line counts until it is gone from the recycle bin, as stage 2 has it. A document saved without a currency,
    by an action, an import or the API, takes it in the same way. A currency that comes with a document is kept: nothing
    replaces it, also not another customer or supplier set by an import or the API. On a document that has had a line the
    currency stays when its customer or supplier is changed, as prices stay (rule 30). The currency of its own customer or
    supplier, sent for such a document through the API or an import, is answered as saved and is not taken, so that an import or
    a program that sends both goes on; the answer shows the currency that was kept. Any other currency is refused while it
    cannot
    be changed. The form keeps the currency of such a document too when another customer or supplier is chosen, and it offers no
    other one any more, also on an order or a payment whose deleted lines are gone from the recycle bin, where an import or the
    API may set it again:
    somebody at the form makes a new draft. A draft payment whose currency is changed keeps the number that was typed as its
    amount: nothing is converted, and 3,000 JPY become 3,000 USD. It was read from a paper or from the bank, and a wrong
    currency is corrected, not exchanged. A number with more decimals than the new currency has is refused until it is typed
    anew. So it is with the total typed from the paper on a supplier's bill or credit that has no line yet, and with the
    amount of an *opening* draft. A document saved for the first time takes the currency the form shows, that of the customer or supplier chosen last. Copy, Credit and Reverse take the currency of the document they start from. A
    bill for order lines has the currency of its orders (rules 52 and 69).

## Who may do what

Two sets are added, *Accounts* and *Accounts manager*. Stock manager, Accounts and Accounts manager hold *Sees costs* of stages
1 and 2 and see what goods cost: they read item costs and the value ledger. Purchasing holds *Sees costs* for its prices and
reads neither. A new capability of the same kind, *Sees margins*, covers margins; only the accounts manager holds it. "Read" is
without them for everybody else.

Whoever enters suppliers' bills sees purchase prices: creating or changing a supplier's bill or credit of any kind, or
one of its lines, asks for *Sees costs* beside the right on the document, and without it the save is refused and says
which right is missing. It is asked of whoever saves one, through a form, an import or the API, and of whoever presses
*Bill*, *Credit*, Copy or *Correct*, which make one. What the app writes on one by itself, at a Post, by a job or when
the demo company is loaded, asks nothing; nor does a restore from the recycle bin. Deleting a draft or one of its lines asks
nothing either, because
it shows no price and enters none, and *Reverse* asks for its own right only, because it enters nothing. The sets of HotERP
that enter them
hold it, and so does Purchasing, which
accepts a difference. *Bill* and *Credit* on purchase orders and receipts work for everybody who may enter a bill.
Reading a supplier's bill asks for no capability: whoever reads suppliers' bills reads the prices on them.

Whoever does not hold *Sees costs* reads no amount of what goods cost, and enters none, whatever set opens the list for them.
This holds for the amount in *Expected Cost* (`erp_purchase_order_cost`), the value, average and last known cost of an item
cost, the amounts of the value ledger and of cost entries, the cost and the margin of a line sold, the hourly rate of a report
and the expected costs of a work order (stage 4), the month in figures and the cost journal in an export: the rows are read
without them, also in a download; a cost entry, or one of its lines, is not created or changed where it has an amount or a cost
before the save or after it; and of the files of an export the *Cost
Journal* is not offered for download, while its other files stay as the table has them. The buttons and reports that show such
an amount or work it out ask for *Sees costs* beside the right that they ask for otherwise, however they are called: *Where and
at Which Cost*, *Stock Value on a Day*, the three windows on a day, *Delivered, Not Billed* on a closing, *Running Month*,
*Month in Figures*, the reports of margins, *Close Accounts*, Post and Reverse of a cost entry, and the button that makes an
export. What the app does by itself, as when it goes on with an export that had stopped (rule 90), asks nothing. A page, button
or report of a later stage that shows what goods cost asks for it in the same way, and its design names it. A set of the
customer's own that is meant to use them has to give *Sees costs* too. Whoever administers the installation and holds no
position reads none of these amounts. Each set of HotERP that opens one of these lists gives it.

| | Sales | Purchasing | Stock manager | Accounts | Accounts manager | Master data |
|---|---|---|---|---|---|---|
| Sales bills, credits | read | | | read, create, edit and delete drafts, post, except *opening* and *settled outside* | the same, post every kind, reverse | |
| Suppliers' bills, credits | | read, accept difference | | the same | the same, accept difference | |
| Customers' payments | read | | | read, create, edit and delete drafts, post, match, change a due date, undo, except the matches that rule 66 leaves to the accounts manager | the same, undo every match, reverse | |
| Suppliers' payments | | read | | the same | the same, reverse | |
| Approval of a payment or of a bill without goods (rule 95) | read, of customers' payments | read, of suppliers' payments and bills | | read | read, approve, take the approval back; the two amounts in Settings | |
| Write-off | | | | with the reasons discount, bank charge and withheld tax, except on the open items that rule 64 leaves to the accounts manager; Undo of every write-off that has one of these three reasons, on those open items too | every reason, on every open item, and Undo of each | |
| Receivables, statements, ageing | read | | | read | read | |
| A stored statement: whoever asked for it, of those who may ask, and no other position; whoever administers the installation can read it, as below | read | | | read | read | |
| Payables, *billed, not here* (the latter also as a view for whoever reads the lines it lists: above *To Receive* and above the lines of stock movements) | | read | | read | read | |
| *Received, not billed*, *billed, not here* and *delivered, not billed* on a day, the three windows | | | | open | open | |
| Credit limit, credit approved on an order | read | | | read | read, write, approve credit, take the approval back | |
| On hold | read | read | read | read | read, write | read |
| *Hold payments* of a supplier, with its reason | read | read | read | read | read, write | read |
| *Deliver only after the deposit*, in Settings | read | read | read | read | read, write | read |
| *Deliver without Deposit* on an order, and taking it back | read | | | read | read, press | |
| Cost entries | | | read, create, post *set cost* | read, create, post *added cost* | everything, reverse | |
| Value ledger, item costs, *Expected Cost*, *Costs missing* with the goods behind it | | | read | read | read | |
| Margins | | | | | read | |
| Closing accounts, month in figures | | | | read | read, create | |
| Exports, with their files and rows | | | | read, make, download | the same, take back, also one that stopped with an error (rule 90) | |
| Payment terms, tax rates | read | read | read | read | everything | read |
| Categories, money accounts | read | read | | read | everything | read |
| Accounts in the accounting software, in Settings and on item groups; those of item groups every member reads | read | read | read | read | read, write | read |
| Exchange rates | | | | read | read, create, edit, delete | |
| Orders of both kinds, deliveries, receipts | as in stage 2 | as in stage 2 | as in stage 2 | read, with prices | read, with prices | |
| Customers, suppliers | as in stage 2 | as in stage 2 | as in stage 1 | read, with the customer's other addresses | the same, and write credit limit, hold and *hold payments* | as in stage 1 |
| Stock movements with their lines and unit cost, stock ledger | as in stage 2 | as in stage 2 | as in stage 1 | read | read | |
| Stock counts with their lines | | | as in stage 1 | | read | |

- The accounts manager reads stock counts because a *set cost* names the line of a count. Accounts posts no *set cost*, and sees the
  goods of a count that miss a cost under *Costs missing*.
- Every member reads payment terms and tax rates, with all their fields: the set *Employee* carries it, as it carries items.
  Whoever reads customers reads *on hold*, a stock clerk too, and nobody but the accounts manager writes it. Whoever reads
  suppliers reads *hold payments* and its reason, Sales and a stock clerk too, so the reason is written for all of them.
  Employee and Stock
  clerk get nothing else new. *HotERP Administrator* holds the new sets too. A small company gives one person several.
- Master data keeps the rest of Settings, apart from the two amounts of rule 95, the switch of rule 61a and *their own
  documents too* of stage 7, and of an item
  group, as before, and creates the groups. An account left empty on a group is taken from the group above, so a new group does not wait for the
  accounts manager. Every member reads the accounts of item groups, because every member reads item groups: they are names
  of accounts, not amounts.
- The table says what the positions of HotERP may do. The accounts can also be written by whoever administers the installation,
  and by a set of the customer's own that opens Settings or item groups for editing: that is the customer's own grant, and a
  wrong account can be seen in the export. Beside Master data, which keeps the other fields of these, such a set has to name the
  accounts: one that names no field gives nothing on them there. *On hold* and the credit limit stop a sale, so whoever
  administers the installation writes neither. That nobody but the accounts manager writes *on hold* is said of the positions of
  HotERP too: a set of the customer's own that names it as editable works beside any position that reads customers.
- Whoever administers the installation holds none of these sets. The platform lets that person read every record, though not
  what goods cost (above), so they read bills, payments and what is open, with the amounts: a bill has no reading without them,
  and every set that reads one sees the prices of its side. They press no button of this stage and write nothing that posting
  writes, until they give themselves a position. The manual says so where it explains the positions: this person can read
  everything and give out every position.
- *Billed*, open amounts, statuses, totals and everything under *Written by posting and by the costing job only*, and what
  an approval keeps (rules 95 and 95a), what *Deliver without Deposit* keeps (rule 61a), and the moment a supplier keeps of
  its hold (rule 95a), are written by the actions and the
  job only, never by a person, an administrator included.
- Every action checks the role, the organization and each record a parameter names, as in stage 1.
- A payment and a bill without goods need an approval only while the amounts in Settings are filled in (rule 95), except a
  payment to a supplier whose payments are on hold, which always needs one (rule 95a), and while *approve payments above* is
  filled in, some matches are undone, and some open items written off, by the accounts manager alone (rules 64 and 66). The
  accounts manager alone writes these two amounts, and every position that reads Settings reads them. Whoever administers the
  installation neither reads nor writes them, as with *on hold* and the credit limit: who cannot approve does not switch the
  approval off. The switch of rule 61a and *hold payments* of a supplier are the accounts manager's in the same way: whoever
  administers the installation writes neither.

## Screens

- **Menu:** Money (overview; to bill, bills to customers, payments received, receivables; received and not billed, bills
  from suppliers, payments made, payables; goods without an order; closing, export; *Ledgers*: receivable entries, payable
  entries; *Settings*: payment terms, tax rates, categories, money accounts, exchange rates), Costs (item costs, cost
  entries, added to goods that are gone, margins, credited short; *Ledgers*: value ledger). *To credit* is a view beside *To bill*, *To be
  credited by suppliers* and *Billed, not here* are views beside *Received, not billed*; whoever has no such entry finds
  *Billed, not here* in the views above *To Receive*, which lists the same lines. And *Costs missing* is one of the item
  costs. *Goods without an order* has what was sold so, what was bought so and what is billed and not here, as views.
- **To bill** and **To credit** list goods lines of orders and plain lines; tick and press Bill or Credit.
- **Payables due:** tick what is to be paid and press **Pay**: one draft payment per supplier and currency, none for a supplier whose
  payments are on hold (rule 95a).
- **A posted bill** says what is open on it, whether it is paid, and with which payments, credits and deposits. While something is
  open, its main button makes a draft payment of that: **Pay**, or **Receive Payment** on a bill to a customer.
- **Billed, not here** lists the lines of purchase orders and the plain lines that are billed and not received, with item,
  quantity and supplier (rule 70).
- **Page of a draft or reopened sales order:** what the customer has overdue, for whoever holds the right `erp_see_credit` (rule
  85a).
- **Customer and supplier page:** what is open, overdue, deposits, the last payments, Match, Statement.
- A draft payment has **Propose**: it fills the lines with open items by due date until the amount is used.
- **Item page:** average now, value on hand and *valued through*, for whoever reads item costs and holds *Sees costs*. **Where
  and at Which Cost**, a button on the item cost and not on the item, shows what came in at which cost and the value by warehouse.
  A warehouse's value is its share of the item's value by quantity, by *Sharing an amount* in order of warehouse code.
- **Credit Limits**, a button, shows in a window what counts for each customer with a limit (rule 85) and *used*, a percentage
  that is rounded down, so that 100 % stands there only when the limit is reached. It is 0 % when what counts is below zero, as
  with money that is not used yet; the amount beside it says how much.
- **Ageing** is a window with one table for all currencies. **Statement** stores what it works out and opens it to print; the
  page says when that was, because a payment posted afterwards is not on it.
- **Reports**, each for a chosen day or period, so that they add up to the figures a closing stored: stock value on a day,
  margins by customer, item and month. *Received, not billed*, *billed, not here* and *delivered, not billed* on a day are
  windows: the total, every supplier, and the 200 oldest lines. Such a window takes a supplier too, and then shows all lines of
  that supplier, not only the 200 oldest. That of *delivered, not billed* does the same by customer, and also shows what came
  back and is still billed.
- **Accounts Overview**, first under Money and what the people of Accounts see first when they open HotERP: to
  bill, overdue on both sides, drafts waiting, drafts that need an approval, deposits to give back, costs missing, costs
  added to goods that are gone, bill lines credited short, stock reserved for customers on hold. What is overdue from
  customers is on this overview only: that of Sales is also for people who may not read what customers owe. Whoever lacks
  the right `erp_see_credit` does not see the list of stock reserved for customers on hold there either, and gets no error
  in its place.
- Entering a payment, looking up a customer's balance and photographing a supplier's bill work on a phone.
- **To print:** bill, credit, deposit request, statement (with the overdue ones marked, as a reminder), receipt for a payment. A
  bill says that it is not a tax invoice where the administrator turns that line on in the print's header.
- Opening balances are imported with the platform's import as drafts of the kind *opening* and posted from the list. The import has a
  column for the number each had before. A row without it is refused, as is a row of another kind. A row whose customer or
  supplier and number are already on an *opening* draft changes that draft, so a corrected file can be imported again, and what
  is posted is not posted twice. Rule 60 says which rows are refused.
- Bill, Post, Match and Export are offered to an AI agent through MCP as in stage 1.

## Demo data

*Maple Lane Furniture* goes on: its orders of stage 2 are billed and paid in every state, among them one bill for two deliveries,
a part payment, an overpayment, a deposit used by two bills, a credit for a returned desk, one supplier in EUR, freight spread
over a receipt, goods received and not billed, a bill ahead of its goods, one customer over the limit, a closed month and one
export. The ledgers are made by running the real actions and the job when the demo company is built, and are saved with it,
the value ledger, the costs, the margins, the closing and the export too. So they stand there at the first start: worked out
only then, they would all be dated on the first open day, because nothing is dated in a closed month (rule 73). The closing
and the export stay the last steps of the script, so that later stages can add documents to the same months.

## What changes in stages 1 and 2

| Where | Change |
|---|---|
| Stage 1, objects | the order of posting is used within one day only, as stage 1 now has it. Between days the date decides, so that goods entered late are valued on the day they moved |
| Stage 1, movement lines | *billed* on lines with the reason purchase or sale. A movement with the reason sale is not reversed while more would then be billed than delivered, see rule 52 |
| Rule 13 | rule 87 |
| Rule 30 | no bill or credit is posted or reversed for a reopened order, on either side, and none is reversed for a cancelled one. A payment that names the order is reversed whatever the order's state |
| Rule 31 | an order line that a bill or credit names, whatever its state, cannot be deleted; it is set to 0 (rule 26). Confirm refuses a purchase order line whose base quantity is lowered to below its *billed*. The tax rate of a line can be changed on a reopened order while nothing of it is billed; after that only back to the rate confirmed last. Back to that rate a line can always go until the next Confirm, billed or not and also when the rate is inactive by now, so that a slip can be undone. Confirm refuses any other on a line of which something is billed, and names the line and that rate, because it may have been typed before the bill. An order from before the tax still gets its first rate (*Upgrading*). The form of a line with something billed says that posted bills keep their price |
| Copy of an order | takes the terms, the tax rates and the deposit, never the approval of credit nor *Deliver without Deposit*. A line of an order from before the tax, and one whose rate is inactive by now, takes the rate of a new line |
| Rule 32 | Cancel of a purchase order is refused while a line has *billed* above zero: the bill is credited or reversed first. Close is not; what is *billed, not here* on a closed order stays listed until it is credited |
| Rule 38 | a return brings back at most what its line still has on the return's date and on every later day, counted with the returns and reversals dated through that day |
| Rule 40 | a delivery is not reversed if more would then be *to credit* on one of its lines than before (rule 58), today or on any day from the reversal's date on, counted as in rule 52. A receipt can be. Neither is reversed as of a day before the date of the reversal of one of its returns: on those days more would have come back than had moved (rule 38). The message names the first day that is possible. A return can be reversed although its goods were credited: they are then *to bill* again |
| Rule 43 | passes over orders of a customer on hold, see rule 85 |
| Stage 2, orders | payment terms, tax rate per line, tax, total with tax, deposit; a line keeps the quantity, unit, price, discount and tax rate of its last Confirm (rule 51), hidden with the prices; purchase orders keep what each Confirm made of cost and exchange rate |
| Confirm of a sales order; posting a delivery or an issue with the reason sale | rule 85; Confirm also rule 85a; a delivery also rule 61a, and Confirm takes *Deliver without Deposit* off when it asks for a higher deposit |
| Confirm of a purchase order | from part 3C on: refused while the order's currency has no exchange rate for that day, and the message says so, as for a bill (rule 55); Confirm then keeps the order's cost and rate. Parts 3A and 3B ask for no rate at Confirm and keep none. Orders confirmed before part 3C follow *Upgrading* |
| Confirm of a purchase order; posting or reversing a receipt, a return to a supplier or a stock movement that is a receipt | bring value rows to the state of rules 74 and 75, after the stock ledger rows. A clerk who posts sees nothing of it |
| Stage 1, before anything is posted | the company's currency is chosen with the time zone (rule 93) |
| Stage 2, the currency of an order | rule 94: the form takes it from the customer or supplier when one is chosen |
| Role tables | Master data does not write the accounts of Settings or of an item group, nor the two amounts of rule 95, the switch of rule 61a, *their own documents too* of stage 7 or *hold payments* of a supplier. Accounts and Accounts manager read customers with their other addresses, suppliers, stock movements and the stock ledger, and the accounts manager stock counts too. The tax rate of an order line, tax, total with tax and deposit on an order are prices in the sense of stage 2: hidden with them, and in the build's list of words that no action of a clerk may mention. Every member reads payment terms and tax rates, as items in stage 1, so the sets of stages 4 to 6 need no line for it. Neither holds an amount. The menu lists the two as before |
| Imports of items, customers and suppliers | carry the tax rate (rule 53), customers and suppliers the payment terms too |
| Prints of orders | show tax, but for orders from before it |
| Stage 2, *what later stages build on*: billing before delivery for a prepayment | dropped for sales: a deposit does it (rule 61). A supplier may bill ahead (rule 70) |

None of it changes a number in the examples of stages 1 and 2.

**Upgrading.** Before 3A is installed the company currency is checked, because it cannot be changed afterwards (rule 93); the
update page of the manual says so first. Parts 3A and 3B write no value rows; installing 3C is an upgrade in this sense. The first
valuation values all stock since the beginning by the same rules, with old orders at the price they have now and the exchange rate
of the day they were first confirmed (without one, the first rate after it; without any, the receipts are listed under *Costs
missing*), and also writes the rows of kind *price* for receipts posted before. For these the job goes by document: in a
transaction of its own it takes the purchase order, or the movement of a plain receipt, as a posting does (step 2 below), reads
the rows again and adds only what is missing, for all its lines at once. An item is valued when all its documents are; until
then its *valued through* is empty, and rule 88 refuses a closing. What has no cost is listed under *Costs missing* as in rule
78. Old orders appear in *To bill* until they are billed or *settled outside*, for which all can be ticked at once. How far
    an order is *billed* is put right on orders that are there already the next time what is billed, delivered or open on
    them changes, by Close, Reopen and Confirm too; one that never had it shows it empty until then. While an older order
    says *all* although something of it is to bill, its page does not offer *Bill*, and it is billed from the list *To
    bill*.

An item of which goods went back (rule 77) before this version was installed is worked out again by the first run after the
update, from the day on which the first of these goods had come in. A row that would be dated in a period closed for accounts
takes the first open day (rule 73). Until then the item counts as not valued, and rule 88 refuses a closing. The notes of the
version say that values and margins can change by it. Whether the last known cost of an item tells a cost (rule 78) is worked
out by the first run after the update, for every item whose last known cost is 0.00. The notes also say that a set of the
customer's own that shows what goods cost has to give *Sees costs* too, by which it shows purchase prices as well.

A company that has already exported a cost journal by the rule from before *delivered, not billed* stood in it gets the whole
balance of that line, against cost of goods, in the journal of its next closing. The accounts manager enters the new account
before that export. The notes of the version say so.

An order line from before 3A has no tax rate. *Bill* on an order that was last confirmed before 3A, and Post of a bill that names
a line of one, are refused and say so, until the order has been reopened and confirmed once; an order that was closed is closed
again afterwards. That Confirm gives each line that has no rate the rate a new line would get (rule 53; a line that shall have no
tax then gets a rate of 0 percent), also a line partly *settled outside*, gives the order the terms of its customer or supplier if
it has none, and works out tax and the total with tax. An order is from before the tax while its total with tax is empty: nobody's
change of a line fills it, and a draft that was never confirmed is treated the same at its first Confirm. It prints without tax,
as before. *Settled outside* is not refused. Only for an order from before the tax a line of it takes the rate that a new line
would get (rule 53), and it can be changed on the draft; for every other order rule 60 holds, also where the rate was emptied.
**Settled Outside** beside *Bill* in the lists *To bill* is for the accounts manager, asks for the note, and makes drafts of that
kind of everything ticked, orders and stock movements without an order.

Rates for the days on which old orders in other currencies were first confirmed are entered before 3C is installed; the
installation guide says so. An order line that has no cost row when goods come for it after the installation gets its first one
then, by the same rule. The row the first valuation writes keeps its rate, also when an earlier rate is entered afterwards.
Receipts listed for want of a rate are valued by the first run after a rate is entered or corrected, or by the next posting for
the order; until then the item counts as not valued, and rule 88 refuses a closing.

## Left out of this stage

| Left out | Where it goes |
|---|---|
| First in, first out; monthly average; standard cost | later, if customers ask. The first two need no other data than these two ledgers; standard cost needs new data |
| Cost per batch or per warehouse | the same |
| Writing stock down to a market price | the accounting software |
| Payment in instalments, early payment discount worked out by the system | after this stage, if customers ask. Part payments and a write-off cover most of it |
| Interest and reminder letters in steps, collecting agencies | after this stage, if customers ask |
| Bank statements, payment files for the bank, card payments online | after this stage |
| Setting off a firm that is customer and supplier | two payments through a money account of the kind *other*; the manual shows how |
| Prices that include tax, tax by place of delivery, tax returns | the accounting software; a rate is chosen by hand |
| A live connection to QuickBooks Online, a layout for Xero, a file of suppliers' bills in either layout | the first things after this stage, in that order. Each self-hosted customer needs its own access from the maker of the accounting software |
| A sale that is paid at the counter in one step | after this stage. Today it is an issue, a bill and a payment |
| An exchange rate of its own for one bill, such as that of the customs paper or of a contract with the bank | later, if customers ask. Until then a bill takes the rate in force on its date (rule 55) |
| The total of a bill rounded to a coin, such as 0.05 | later, if customers ask. Until then what such a payment leaves open is written off or used (rules 64 and 65) |
| Commission, budgets | not planned |

## What later stages build on

- **Production** (stage 4) values what a work order made with value rows of the kinds *material* and *work* on the receipt of the
  output, expected at first and final after Finish. Rule 80 values items in the order *made from* before *made of*. What work
  orders used of items that form a loop on one day leaves at the average of the day before.
- **Subcontracting** (stage 5) adds the subcontractor's bill in the same way.
- **Planning** can weigh suggestions by value, and quality (stage 6) can list the cost of nonconforming goods.

## How it is posted

Rules 1 to 50 keep their order of writes. Inside one transaction a posting of this stage does:

1. The document's own status, on condition that it still has the old one.
2. The documents behind it, each by a write that changes nothing: the bills that a credit or a cost entry names, then receipts and
   movements, then purchase orders, then sales orders, each kind sorted by id; for a supplier's bill the supplier last,
   and for an *opening* document its customer or supplier, so that its number is checked by one at a time. Then everything is read
   again and checked.
3. Open items in order of id, each on condition that its open amount is still the one read; if not, read again and try again, as
   for a balance in stage 1. If other items are needed than were read at first, the action starts again from step 1. New ones are
   inserted.
4. *Billed* on the goods lines, the value rows, the entries.

- A receipt or return to a supplier writes its value rows after its stock ledger rows; it holds the order already.
- Drafts are guarded as in stage 1: every change of a line writes to its document while it is a draft.
- The costing job takes one item per transaction, first its `erp_item_cost` row on condition that nobody valued it since
  it was read. It reads the item in one snapshot. For each item, what is new is what was posted after its *valued
  through* less two minutes, because a posting may take 30 seconds to become visible, and the clock is the server's: the
  servers of one installation must keep their clocks within 60 seconds of each other, and the installation guide says
  so; valuing an item twice changes nothing. A document that is dated before others changes all days from its own on, so
  the item is worked out again for each later date on which a document changed an earlier cost. A run also takes an item
  that waits for an exchange rate, when a rate was entered or corrected since. As long as the rate is missing, the item
  counts as never valued: a run that finds something new for it works it out from its first day, also through days that
  are closed for accounts. Nothing has changed there, so it writes no row for them (rule 73). That costs time and
  changes no amount. Once a night every item with a posting newer than a day before its *valued through*, and every item
  under *Costs missing*, is valued again. A run stops after eight minutes and the next goes on. Going on means that a
  run does not do again what an earlier one did and nothing has changed since: each run that is stopped leaves less than
  it found. That does not hold for one item, or one turn of a work order (rule 130 of stage 4), that takes longer than a
  run by itself: for what size this must not happen is to be measured
  ([hoterp#976](https://github.com/objectstack-ai/hoterp/issues/976)). A run that stops after its eight minutes counts
  as finished. When no run has finished for an hour, the item page and the closing say that scheduled work is off.
- Two people who press Bill, Credit or Pay at the same moment get two drafts. Posting stops the second.
- *Approve* and *Take Approval Back* write only when the draft is still as it was read; otherwise they say that it was changed.
- In the same instant are let through, and accepted: a closing beside a posting; two orders of one customer confirmed beside each
  other, both within the limit; a tax rate changed beside the first order or bill that uses it; two payments in advance for
  one order posted beside each other, each within what is left; a payment or a bill posted, a match undone,
  or an open item written off, beside a change of the two amounts in Settings; a delivery posted beside the reversal of the
  deposit of its order, or beside a change of the switch of rule 61a; a payment posted beside the hold that is set on its supplier.

## Built from metadata

Objects, views, permissions, validations, reports and prints are declared. Company amounts are the platform's home amounts. Action
bodies: Bill, Settled Outside, Credit, Post, Reverse, Accept difference, Pay, Propose, Match, Undo, Write off, Approve,
Deliver without Deposit, Ask for the Deposit Again, Approve credit, Take Approval Back, Close accounts, Export and Take back. Two job bodies: rule 80, and the margins of rule 82. Hooks: the
draft guard, line amounts, the document's tax and total. The parts they share (rounding, sharing, laying bills on receipts,
matching) are functions in `src/logic/money`, which the build puts into every body that calls them. The figures of ageing
and of the running month are worked out when the page is opened; those of a statement are worked out when **Statement** is
pressed, and kept.

A hook does not get the capabilities of whoever saves (stage 2, *Who may do what*). The save of a supplier's bill that asks for
*Sees costs* therefore asks the platform, as the person who saves, a question that names a field which only holders of *Sees
costs* may name. That field is hidden and never filled. The platform refuses the question to everybody else, and the save is
then refused with the sentence that names the missing right.

What the window of *Accept Difference* lists is worked out when it opens. The window reads it from an object that stores nothing
and that a hook answers, as the person who asks and only for whoever holds *Sees costs*, as with the missing deposit of an
order. The window carries from the same answer the *last changed* of the bill and what it listed, and the button works both out
again under its lock and compares. *Accept Difference* accepts nothing that was not carried.

| Missing in the platform | In stage 3 |
|---|---|
| A report "as of" a day ([topic #44151](https://github.com/objectstack-ai/objectstack/issues/44151)) | ageing is a table in a window that asks for the day, and stock value on a day is a page that asks for it |
| A report of what is worked out by comparing documents; a table in a window that formats amounts and can be exported | *received, not billed* and *billed, not here* on a day are windows with the 200 oldest lines, or with all lines of one supplier; ageing and *Credit Limits* are tables in a window. Amounts stand there as plain numbers, and none of it can be exported |
| A print of what is worked out when it is asked for ([topic #44151](https://github.com/objectstack-ai/objectstack/issues/44151)) | a statement is stored for whoever asked, for 30 days |
| A tile that counts what is not stored | customers near their limit are shown by *Credit Limits* only |
| Starting a job from a button ([#44154](https://github.com/objectstack-ai/objectstack/issues/44154)) | the job runs every ten minutes; closing says when to try again |

**To try in the skeleton PR, before a card relies on it:** a permission set of the app lets the accounts manager enter exchange
rates; the home amount of a bill whose total a hook writes; the 500-line receipt with value rows; the window of *Accept
Difference* with 500 lines, and on a phone; the first valuation of a
customer's old data while people work; two servers that value one item at the same moment; a run that is killed half way through
an item; a bill of 500 plain lines, which writes *billed* on lines of posted stock movements; fields and order of an export chosen
in one request; that the platform's command which recomputes company amounts leaves posted documents alone; the headings of the
QuickBooks Online layout against its own sample file. Importing the file for real needs a test company there; until there is one,
the manual says the layout was made from the maker's description.

## Built in four parts

The stage is agreed once and built and accepted in four parts, each of which can be installed and used:

- **3A Customers:** sales bills, credits, deposits, payments, matching, statements, ageing, credit limit, tax, terms.
- **3B Suppliers:** suppliers' bills with accepted differences, payments made, payables.
- **3C Costs:** value ledger, average, cost entries, margins, closing accounts and the month in figures; Confirm of a purchase
  order keeps its cost and exchange rate from here on.
- **3D Export:** the standard spreadsheets, the cost journal and the file for QuickBooks Online.

**The skeleton PR** of this stage writes files that the skeletons of other stages write too: the movement and its line, Post and
Reverse of a movement, Confirm of both orders, the orders, item, item group, customer and supplier, Settings, menu, the page after
sign-in, permission sets, positions and every `index.ts`. Skeleton PRs land one after the other, never at the same time, and each takes
main in first. This one lands after that of production's main part (4A).

## Speed the stage is held to

On the acceptance machine with stage 2's volume, 100,000 bills and 200,000 entries: posting a bill of 20 lines within 1 second, of
100 within 4, of 500 within 15; a payment for 100 bills within 4; a posted receipt of stage 2 keeps its limits; ageing within
2; a statement of up to 1,200 rows within 2, where a row is a line of the period or one of what is open at its end, and a
bill that is both counts once (one with more rows, up to 2,000 of each kind, is made too and takes longer); stock value on a
day within 2; the running month in figures within 10. A run of the costing job values 500 items with 5,000 changed rows
within 60 seconds, and the first valuation of 1,000,000 ledger rows is done within 2 hours beside normal work. These are
targets, not measurements.

## Choices this design makes

1. Goods are billed after they were delivered; money before that is a deposit for an order. A supplier may bill earlier.
2. One bill can cover several deliveries and orders, and one order can have several bills.
3. What does not agree with the order (more than came and is still to come, or dearer) needs a yes from Purchasing or the
   accounts manager before a supplier's bill counts.
4. One payment settles several bills, credits can be used in it, and the rest stays open for later.
5. Everything owed stays in its own currency; rate differences are left to the accounting software.
6. **Costing: average cost per item and day, for the whole company, comes first.** First in, first out and a monthly average can
   follow without entering anything again.
7. Costs appear within ten minutes, not in the same second. In return posting goods stays as fast as it is.
8. A cost that becomes known later corrects the goods already sold as well, dated as the document that brought it. A closed
   month never changes. Goods sent back to a supplier by a return that names their receipt, and what is reversed, leave at what
   they came in at. That is the average of the day they came, worked out without them, and not the price paid: in EX-03-90 it is
   66.67, and the supplier credits 100.00. Where nothing else moved at the average in between, the goods that remain are worth
   what they would be if the others had never come. Otherwise that is only nearly so, and the disadvantage is that the last few
   pieces can be worth much more, or much less, than they cost (EX-03-255, EX-03-264). Other goods sent back leave at the
   average.
9. Freight and duty can be spread over the goods they belong to.
10. **Accounting software: files first, for any software, and bills to customers also in the layout of QuickBooks Online.** A live
    connection to QuickBooks Online follows, then Xero. The app then names these products on a button and in the manual, which
    [`AGENTS.md`](../../../AGENTS.md) allows for a file layout or a connection and for nothing else.
11. Closing a month stores the figures the accountant needs, and the export turns them into one journal entry for stock and cost, or two for a closing through a day in between.
12. A credit limit stops the confirmation of an order until the accounts manager approves it. A payment and a supplier's
    bill without goods wait in the same way when they are above an amount that the company sets; while that amount is set, a
    payment that is more than its bills and than what is left on its orders waits too, however little that is. That stops
    one large document and money that no bill and no order asks for: several documents below the amount, and a service that
    is ordered, ask nobody. An approval of money in advance holds for what the payment was above its orders when it was
    given: once more is paid on an order, or less is left on it for another reason, it is asked for again.
    While that amount is set, only the accounts manager undoes a match with money that a payment
    took out, a deposit to a supplier included (rule 66): otherwise a bill that is paid could be opened and paid once
    more, and nobody would be asked. The match of a bill with a credit is undone as before.
    While that amount is set, only the accounts manager writes off on such money either (rule 64). This does not stop an advance
    for an order and the bill of that order from both being paid: each has an order or a bill behind it, and nobody is asked.
    It keeps the advance open, so that it shows as owed, and under *Deposits to give back* once its order has nothing left to
    deliver or bill (rule 67), until a bill uses it, it comes back, or the accounts manager writes it off. Accounts may undo
    such a write-off, because the money then shows as owed again. Accepted and not stopped: a credit from a supplier is not
    money that a payment took out, so Accounts can still write it off, with one of its three reasons, and pay the supplier's
    bills in full. The company has then paid more than it owed, by the amount of the credit, and nobody was asked.
    Accepted too: money that is entered as received, from a customer or back from a supplier, and never came can be paid out
    again, and nobody is asked: below the amount, and also by a draft that was approved before, because a deposit that is
    entered as received back leaves its order with as much to pay in advance as before. The entry is false, and shows when
    the bank is compared. The same holds for a supplier's credit with a quantity, for goods still to come, that the supplier
    never gave: its order then has more to pay in advance, by the part of the
    order's amount that is for these goods.
13. No instalments, interest, bank statements or tax returns yet.
14. The company currency is chosen once and is final (rule 93). The accounts in the accounting software and the exchange rates are the
    accounts manager's. Whoever reads customers sees who is on hold. Whoever administers the installation reads every bill.
15. **Goods cost something in the accounts when the customer is billed, not when they leave.** Until then their cost stands on
    an account of its own, *delivered, not billed*, so that a month has the bills and the cost of what was billed side by side.
    The disadvantages: one more account to set up and to compare; goods that nobody ever bills stay on it until the accounts
    manager enters them as *settled outside*; stock still falls on the day of delivery, so *sold* in the month in figures is not
    the cost of goods of that month; and a company that exported before gets the whole balance in its next journal; the cost of
    one is that of the whole order line, so a later delivery at another cost changes the cost of what was billed before, in the
    month of that delivery (EX-03-261); goods that came back while they are still billed stand on the account below zero
    (EX-03-260); and what a customer brings back by a stock movement, without an order, lowers cost of goods on the day it
    comes, also when its sale was never billed.
16. **A company can keep goods back until the deposit of their order is in** (rule 61a). It is off until somebody switches it
    on. The disadvantages: the stock clerk is told only at Post, when the goods may be packed already; a deposit that arrives a
    few cents short, for example after a bank charge, stops the delivery too; so does a deposit that was paid before HotERP was
    used and brought over as an *opening* amount, or money that was entered without the order. In all these cases the accounts
    manager has to let the order through, and no list shows the orders that wait. There are ways round it: Sales can empty the
    percentage and confirm again, and goods can leave by an issue with the reason sale. It holds for sales only: a deposit to a
    supplier is not asked about.
17. **Payments to one supplier can be put on hold** (rule 95a). The disadvantages: it holds for the whole supplier and not for
    one bill in dispute; the accounts manager can set it, approve a payment in spite of it and post that payment alone; and
    HotERP only records payments, so it cannot stop one that is made at the bank. Whoever reads suppliers sees the hold and its
    reason, Sales and stock clerks too.
18. **Confirm of a sales order says what the customer has overdue, and does not stop** (rule 85a). The disadvantages: it is
    easily read over, and nothing keeps that it was said; whoever may not see what customers owe is told nothing, not even that
    something was left out; an approver (part 7C) gets no word of it with the request; and a customer whose payment is not
    matched yet looks late, so that money stands beside the amount. To stop such orders the accounts manager puts the customer
    on hold.
