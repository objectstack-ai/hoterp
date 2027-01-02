# Stage 3: worked examples

The numbers stage 3 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of [stage
1](../01/design.md) and [stage 2](../02/design.md), before any code. A test names the example it checks. An example is never
removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs. Where no date is given, documents are dated T. Each example starts with empty stock, no orders, no
open items and no closing. The company currency is USD, and amounts are in USD unless a currency is named. There is no tax and no
payment terms unless the example names them. Orders are confirmed, warehouse MAIN. "Received at 100.00" without an order means a
posted receipt with the reason purchase and that unit cost. The costing job has run after each step.

Items: DESK (piece), SCREW (piece, box = 200), OIL (litre, 3 decimals, US gallon = 3.78541), GLUE (kilogram, 3 decimals, batches),
ASSEMBLY (service, hour, 2 decimals). Customers NORTH and SOUTH; suppliers MILL and PAINTCO, and HOLZ, who bills in EUR.

## Bills to customers

### EX-03-01 One bill for two deliveries

NORTH orders 10 DESK at 180.00. 4 are delivered, then 6. *Bill* is pressed on the order and the draft is posted.

**Answer.** One line, 10 DESK, 1,800.00. Billed 10, to bill 0. NORTH owes 1,800.00.

Rules 51, 56.

### EX-03-02 Billed in parts

As EX-03-01, but *Bill* is pressed and posted after each delivery.

**Answer.** Two bills, 720.00 and 1,080.00. Two open items, together 1,800.00.

Rule 51.

### EX-03-03 One bill for two orders

NORTH's order A has 4 DESK at 180.00, all delivered; order B has 5 DESK at 175.00, 3 delivered. Both are ticked and *Bill* is
pressed.

**Answer.** One draft: 4 at 180.00 = 720.00, 3 at 175.00 = 525.00, total 1,245.00.

Rule 51.

### EX-03-04 Not before it is delivered

NORTH orders 10 DESK at 180.00, 6 are delivered. *Bill* is pressed. On the draft the quantity is changed to 7.

**Answer.** The draft has 6. With 7 it is refused, and names 7 asked and 6 to bill.

Rule 52.

### EX-03-05 Pressed twice

As EX-03-04, *Bill* is pressed twice. In another case two people press it at the same moment, get a draft of 6 each, and post
both.

**Answer.** The second press makes nothing. In the other case one is posted and one refused. Billed 6.

Rules 51, 52.

### EX-03-06 Ten people bill the same goods

NORTH ordered 10 DESK, all delivered. Ten users each post their own draft bill for 3 at the same moment.

**Answer.** 3 are posted, 7 refused. Billed 9, to bill 1.

Rule 52.

### EX-03-07 Tax by rate

A bill has three lines of 0.99 with the rate 7.25 percent and one of 10.00 with 20 percent.

**Answer.** Taxed 2.97: tax 0.22 (0.215325). Taxed 10.00: tax 2.00. Net 12.97, total 15.19.

Rule 53.

### EX-03-08 A discount

3 DESK at 33.335 with 10 percent discount, tax 20 percent.

**Answer.** 90.00 (90.0045), tax 18.00, total 108.00.

Rules 27, 53.

### EX-03-09 Yen

SOUTH is billed in JPY: 3 pieces at 333.5, tax 10 percent. One USD buys 150 JPY.

**Answer.** 1,001 (1,000.5), tax 100 (100.1), total JPY 1,101. Company amount 7.34.

Rules 53, 55.

### EX-03-10 The rate of the day

One USD buys 0.80 EUR from T−10 on and 0.90 from T on. A bill of EUR 100.00 is dated T−1, one T, one T−11.

**Answer.** Company amounts 125.00 and 111.11. The third is refused: no rate for EUR on that day.

Rule 55.

### EX-03-11 Due dates

Terms *30 days* and *10 days from the end of the month*. Bills dated 31 January 2026 and 15 January 2026.

**Answer.** 30 days: 2 March and 14 February 2026. End of month: 10 February for both.

Rule 54.

### EX-03-12 Goods sold without an order

An issue of 2 DESK to NORTH with the reason sale is posted. Everybody's price for DESK is 190.00. *Bill* is pressed on the
movement, a line without goods "Delivery", 1 at 45.00, is added, and the bill is posted. Then the movement is reversed; then the
bill is, and the movement again.

**Answer.** 380.00 + 45.00 = 425.00. The first attempt to reverse the movement is refused. After the bill is reversed it can be.
NORTH owes nothing.

Rules 28, 51, 59.

### EX-03-13 Part of a gallon order

NORTH orders 2 US gallons of OIL at 30.00 a gallon. 3.785 litres are delivered and *Bill* is pressed.

**Answer.** 3.785 litres at 7.92517, 30.00 (29.99677).

Rules 36, 51.

### EX-03-14 Goods and a service

NORTH orders 2 DESK at 180.00 and 3.5 hours of ASSEMBLY at 40.00. Both are delivered and billed.

**Answer.** 360.00 + 140.00 = 500.00.

Rule 51.

### EX-03-15 Settled outside

10 DESK of an order were delivered and billed in the old system. The accounts manager makes a bill *settled outside* for them and
posts it.

**Answer.** Billed 10, to bill 0. NORTH owes nothing and no export has it.

Rules 60, 90.

### EX-03-16 Opening balances

Three bills of the kind *opening*, with the references 2026-0815, 2026-0870 and C-12, are posted for NORTH: 700.00 due T−40, 250.00 due
T+5, and −100.00.

**Answer.** NORTH owes 850.00. Three open items.

Rule 60.

## Credits and reversals

### EX-03-17 Sent back

NORTH ordered 10 DESK at 180.00, delivered and billed. 2 come back without replacement. *Credit* is pressed and posted.

**Answer.** To credit 2. A credit of 360.00. Billed 8, net delivered 8. NORTH owes 1,440.00.

Rules 57, 58.

### EX-03-18 Sent back and replaced

As EX-03-17, but a replacement is wanted. *Credit* is pressed. Case 1: 2 are delivered. Case 2: the order is closed instead.

**Answer.** Nothing to credit at first. Case 1: still nothing, and nothing to bill. Case 2: 2 to credit.

Rule 58.

### EX-03-19 A price reduction

NORTH's bill for 10 DESK, 1,800.00. A credit *price only* of 50.00 names its line, then another one of 1,760.00.

**Answer.** The first is posted: NORTH owes 1,750.00, billed stays 10. The second is refused: 1,750.00 is left on the line.

Rule 57.

### EX-03-20 A credit with quantity but nothing back

NORTH's bill for 10 DESK; nothing was returned. A credit with quantity 1 is posted.

**Answer.** Refused.

Rule 58.

### EX-03-21 A bill made by mistake

NORTH's bill of 1,800.00 is paid in full, then reversed.

**Answer.** Billed 0, to bill 10. The bill and its reversal have nothing open. The payment is open again: −1,800.00. NORTH's
balance is −1,800.00.

Rules 59, 66.

### EX-03-22 A bill that has a credit

As EX-03-19 after the first credit. The bill is reversed; then the credit is reversed, then the bill.

**Answer.** Refused, done, done. NORTH owes nothing.

Rule 59.

## Payments from customers

### EX-03-23 One payment, three bills

NORTH owes 100.00, 250.00 and 75.50. One payment of 425.50 has a line for each.

**Answer.** Nothing is open. The payment's own item is used up.

Rule 63.

### EX-03-24 A part, then too much

NORTH owes 100.00. A payment of 60.00 names the bill. Then a payment of 50.00 names it with 40.00.

**Answer.** Open 40.00, then 0. The second payment has −10.00 left.

Rule 63.

### EX-03-25 A credit used while paying

NORTH owes bills of 500.00 and 300.00 and has a goodwill credit of 120.00 that names no bill. A payment of 680.00 has lines for
500.00, 300.00 and the credit's 120.00.

**Answer.** Nothing is open. The first bill is matched with 120.00 of the credit and 380.00 of the payment, the second with 300.00
of the payment.

Rules 62, 63.

### EX-03-26 More than is open

NORTH owes 100.00. A payment of 200.00 has a line of 101.00 for the bill. Another payment of 90.00 has a line of 100.00.

**Answer.** Both are refused.

Rule 62.

### EX-03-27 Early payment discount

NORTH owes 1,000.00 and pays 980.00; the line has 980.00 and writes off 20.00 as early payment discount. On another bill of 80.00
someone from Accounts writes off all of it with the reason *will not be paid*.

**Answer.** The first is posted, nothing is open. The second is refused; the accounts manager can do it.

Rule 64.

### EX-03-28 Forty payments for one bill

NORTH owes 50.00. Forty users each post their own payment of 3.00 with a line of 3.00 for that bill at the same moment.

**Answer.** 16 are posted, 24 refused. Open 2.00. The entries of the bill add up to 2.00.

Rule 62.

### EX-03-29 A deposit

NORTH orders 10 DESK at 180.00, tax 20 percent, deposit 30 percent. The deposit is asked for and paid. 4 are delivered and billed,
then 6.

**Answer.** Total with tax 2,160.00, deposit 648.00. First bill 864.00: 648.00 of it is paid by the deposit, open 216.00. Second
bill 1,296.00, all open. NORTH owes 1,512.00.

Rules 61, 63, 67.

### EX-03-30 A deposit for two bills

As EX-03-29, but 1,000.00 were paid for the order.

**Answer.** First bill: open 0, 136.00 of the deposit left. Second bill: open 1,160.00.

Rule 67.

### EX-03-31 A deposit given back

NORTH pays 648.00 for an order. Nothing is delivered and the order is cancelled. A payment *paid back* of 648.00 names the
deposit.

**Answer.** After the cancellation the deposit is listed under *Deposits to give back*. Afterwards nothing is open.

Rules 62, 67.

### EX-03-32 Match

NORTH has open: bill A 100.00 due T−10, bill B 200.00 due T+5, unused money −150.00. All three are ticked and *Match* is pressed.

**Answer.** A 0, B 150.00, the money 0.

Rule 65.

### EX-03-33 Two currencies

NORTH owes USD 100.00 and has EUR 100.00 unused. Both are ticked and *Match* is pressed.

**Answer.** Refused.

Rule 65.

### EX-03-34 When a match counts

A bill of 100.00 is dated T−20, a payment of 100.00 T−12. They are matched on T. In another case the accounts are closed through
T−10.

**Answer.** Both entries are dated T−12; in the other case T−9. The bill is open with 100.00 on T−13, and with 0 on T−12, in the
other case on T−9.

Rules 65, 83.

### EX-03-35 A cheque comes back

NORTH paid 100.00 of a bill of 300.00. The payment is reversed.

**Answer.** Open on the bill 300.00 again. The payment and its reversal have nothing open.

Rule 68.

## Who owes what

### EX-03-36 Ageing

NORTH's bills, all dated T−60: 100.00 due T−45, 200.00 due T−5, 300.00 due T+10. A payment of 100.00 for the first is dated T−3. A
payment of 50.00 without lines is dated T−2. Ageing on T, and on T−4.

**Answer.**

| | Not due | 1–30 | 31–60 | Not used yet | Total |
|---|---|---|---|---|---|
| T | 300.00 | 200.00 | 0 | −50.00 | 450.00 |
| T−4 | 300.00 | 200.00 | 100.00 | 0 | 600.00 |

Rule 83.

### EX-03-37 A statement

NORTH: bill 500.00 on T−40, payment 200.00 on T−25, bill 300.00 on T−20, credit 50.00 on T−10, write-off 10.00 on T−5. The
statement from T−30 to T.

**Answer.** Before 500.00; then 300.00, 600.00, 550.00, 540.00; at the end 540.00.

Rule 84.

### EX-03-38 The credit limit

NORTH's limit is 5,000.00. It owes 3,000.00; 500.00 are to bill; 1,000.00 are open on a confirmed order. An order for 600.00 is
confirmed; in another case one for 500.00.

**Answer.** 5,100.00: refused, until the accounts manager approves the order. 5,000.00: confirmed.

Rule 85.

### EX-03-39 On hold

NORTH has a confirmed order and is then put on hold. A delivery is posted; a new order is confirmed.

**Answer.** Both are refused. After *Approve credit* on the first order its delivery is posted.

Rule 85.

## Bills from suppliers

### EX-03-40 It agrees

MILL delivers 10 DESK for an order at 100.00. Its bill INV-7 with 10 at 100.00 and tax 20 percent says 1,200.00.

**Answer.** Posted. We owe MILL 1,200.00.

Rules 53, 69.

### EX-03-41 A cent of tax

As EX-03-40, but the paper says 1,200.01. In another case the computed tax is 0.22 and the paper has 0.27, or 0.28.

**Answer.** Refused as it is. With the tax typed as 200.01 it is posted. 0.27 is posted, 0.28 needs *Accept difference*.

Rules 69, 71.

### EX-03-42 The same bill twice

INV-7 of MILL is posted. A second bill of MILL has the number " inv-7". PAINTCO also has an INV-7.

**Answer.** MILL's second is refused, PAINTCO's is posted.

Rule 69.

### EX-03-43 Billed more than came

Of an order for 10 DESK at 100.00, 8 are received. MILL bills 10. A credit from MILL for 3 is entered, then one for 2.

**Answer.** The bill is posted: 1,000.00, billed, not here 2. The credit for 3 is refused, the one for 2 posted: we owe 800.00.

Rules 70, 72.

### EX-03-44 More or dearer than ordered

An order for 10 DESK at 100.00, all received. A bill for 11 at 100.00; a bill for 10 at 102.00; a bill for 10 at 98.00. *Accept
difference* on the second, and then its price is changed to 101.00.

**Answer.** The first two need *Accept difference*, the third nobody. After the change the second needs it again.

Rule 71.

### EX-03-45 Dearer in another unit

2 boxes of SCREW are ordered at 8.00. The bill has 400 pieces at 0.041.

**Answer.** Needs *Accept difference*: 0.041 against 0.04 a piece.

Rule 71.

### EX-03-46 Two bills at once

An order for 10 DESK at 100.00 is received. Ten users each post a bill for 1 at 100.00 at the same moment.

**Answer.** All 10 are posted. We owe 1,000.00, billed 10, nothing is expected any more, and the value rows of the receipt add up
to 1,000.00.

Rules 69, 74.

## What goods cost

### EX-03-47 The average

10 DESK are received at 100.00 on T−10 and 10 at 130.00 on T−5. 5 are issued on T−3.

**Answer.** Average 115.00. The issue −575.00. Left 15, worth 1,725.00.

Rule 77.

### EX-03-48 Within a day

On one day 10 DESK are received at 10.00, 10 are issued, and 10 are received at 20.00.

**Answer.** The issue −150.00. Left 10, worth 150.00.

Rule 77.

### EX-03-49 Thirds

3 DESK are received at 3.33333. One is issued on each of the next three days.

**Answer.** The receipt 10.00. The issues −3.33, −3.34, −3.33. Left 0, worth 0.00.

Rule 77.

### EX-03-50 One cost in all warehouses

10 DESK are received into MAIN at 10.00 and 10 into SHOP at 20.00. 5 are transferred from SHOP to MAIN, then 10 are issued from
MAIN.

**Answer.** The transfer has no value rows. The issue −150.00. Left 10, worth 150.00: MAIN 5 with 75.00, SHOP 5 with 75.00.

Rules 73, 77.

### EX-03-51 Expected, then final

An order for 10 DESK at 100.00. Received T−10, 4 issued T−8. The bill, dated T−2, says 103.00 and is accepted.

**Answer.** Until the bill: receipt 1,000.00 expected, issue −400.00. Dated T−2: receipt −1,000.00 expected and +1,030.00 final,
issue −12.00. Stock is worth 600.00 on T−3 and 618.00 on T−2.

Rules 73, 74, 80.

### EX-03-52 A part is billed

An order for 10 DESK at 100.00, all received. 6 are billed at 110.00.

**Answer.** 660.00 final and 400.00 expected. Received, not billed 400.00.

Rule 74.

### EX-03-53 One bill for two receipts

An order for 10 DESK at 10.00. 6 are received, then 4. 8 are billed at 11.00.

**Answer.** First receipt 66.00. Second 22.00 and 20.00 expected.

Rule 74.

### EX-03-54 One bill after a return

An order for 10 DESK at 10.00. T−9: 6 received. T−8: 2 of them sent back without replacement. T−7: 4 received. T−2: 8 billed at
11.00.

**Answer.** Nothing is expected any more. All rows of the first receipt 66.00, of the return −22.00, of the second receipt 44.00.
Left 8, worth 88.00.

Rules 74, 78.

### EX-03-55 Sent back after the bill, and replaced

An order for 10 DESK at 10.00. T−9: 10 received. T−7: 10 billed at 12.00. T−4: 3 sent back for replacement. T−2: 3 received.

**Answer.** After T−7 stock is worth 120.00; after T−4 84.00 with 36.00 billed, not here; after T−2 120.00 and nothing is billed,
not here. Nothing is ever expected again after T−7.

Rules 70, 74, 78.

### EX-03-56 The bill comes first

An order for 10 DESK at 50.00. The bill for all is dated T−5, the goods arrive on T−2.

**Answer.** From T−5 billed, not here 500.00. On T−2 the receipt has 500.00 final, nothing was ever expected.

Rules 70, 74.

### EX-03-57 A cost typed wrong, and the receipt reversed

10 DESK are in stock at 10.00 since T−9. T−6: 10 are received at 1,000.00 by mistake. T−5: 5 are issued. T−3: the receipt is
reversed.

**Answer.** Before the reversal the issue is −2,525.00. Afterwards −50.00, the difference of +2,475.00 dated T−3. The receipt
100.00, its reversal −100.00. Left 5, worth 50.00.

Rules 77, 78, 80.

### EX-03-58 Goods sent back do not change the others

10 DESK are in stock at 10.00. 10 more are bought for an order at 20.00, billed, and all sent back on the day they came.

**Answer.** Left 10, worth 100.00.

Rule 78.

### EX-03-59 A customer brings goods back

As EX-03-51, but the 4 were a delivery to NORTH, and 2 of them come back on T−5.

**Answer.** The return 200.00. With the bill +6.00, dated T−2. Left 8, worth 824.00.

Rule 79.

### EX-03-60 Brought back on the same day

On one day 10 DESK are received at 10.00 and 10 at 20.00, 5 are delivered and 2 of them come back.

**Answer.** Delivery −75.00, return 30.00. Left 17, worth 255.00.

Rules 77, 78.

### EX-03-61 Goods found

A count finds 2 DESK more than the system holds. Case 1: 10 are there at 10.00. Case 2: 10 were received at 10.00 and all issued
on T−5. Case 3: DESK was never there.

**Answer.** 20.00, 20.00, and 0.00, listed under *Costs missing*.

Rule 78.

### EX-03-62 A cost entered later

T−10: 10 DESK are received as opening stock without a unit cost. T−5: 4 are issued. T: *Set cost* gives the receipt 90.00.

**Answer.** Before: both 0.00, listed under *Costs missing*. After: receipt 900.00, issue −360.00, both dated T. Left 6, worth
540.00.

Rules 75, 78.

### EX-03-63 Freight by value and by quantity

Three receipt lines with *price* rows of 900.00, 300.00 and 300.00 and base quantities 10, 30 and 60. 100.00 of freight are
spread. In another case the three have 300.00 each.

**Answer.** By value 60.00, 20.00, 20.00. By quantity 10.00, 30.00, 60.00. In the other case, by value, 33.33, 33.34, 33.33.

Rule 76.

### EX-03-64 Freight for goods that are partly sold

10 DESK are received at 100.00, 4 are issued. The freight company bills 50.00, which is added to the receipt.

**Answer.** Receipt +50.00, issue −20.00. Left 6, worth 630.00.

Rules 76, 77.

### EX-03-65 Bought in euros

An order to HOLZ for 10 DESK at EUR 80.00, when one USD buys 0.80 EUR. All are received. When the bill comes, one USD buys 0.784
EUR.

**Answer.** Expected 1,000.00. Final 1,020.41. We owe HOLZ EUR 800.00.

Rules 55, 74.

### EX-03-66 Tax that is a cost

An order for 10 DESK at 100.00 with a rate of 7.25 percent that counts as cost. Received, then billed as ordered.

**Answer.** Expected 1,072.50, final 1,072.50. We owe 1,072.50.

Rules 53, 74.

### EX-03-67 Entered late

T−20: 10 DESK received at 10.00. T−15: 5 issued. On T a receipt of 10 at 16.00 is entered, dated T−18.

In another case the job runs only once, after everything was entered.

**Answer.** The issue was −50.00 and is −65.00; the difference of −15.00 is dated T−15. In the other case the issue has −65.00,
dated T−15. Stock is worth 260.00 on T−18 and 195.00 on T.

Rules 73, 77, 80.

### EX-03-68 A closed month stays as it was

As EX-03-51, and on T−3 stock and accounts are closed through T−5. The month in figures of that closing, and stock value on T−5
after the bill.

**Answer.** 600.00 both times.

Rules 73, 81, 86.

### EX-03-69 When accounts can be closed

10 DESK were received for an order on T−8. Stock is closed through T−5. MILL's bill for them, dated T−6, is posted. Accounts are
closed through T−3, then through T−5 while that bill has not been valued yet, then through T−5 after the next run. Then stock is
reopened to T−8.

**Answer.** Refused, refused, done, refused.

Rules 87, 88.

### EX-03-70 Costing beside posting

100 DESK are in stock at 10.00. While the job runs again and again, forty users each post an issue of 1 and ten a receipt of 1 at
21.00. Then it runs once more.

**Answer.** Stock 70. The 50 rows and the opening one add up: in 1,210.00, average 11.00, out −440.00, left 770.00.

Rules 77, 80.

## Earned

### EX-03-71 Margin

10 DESK in stock at 115.00. NORTH orders 10 at 180.00, delivered and billed. 2 come back and are credited, then 50.00 are credited
*price only*.

**Answer.** Bill 1,800.00 − 1,150.00 = 650.00. Credit −360.00 + 230.00 = −130.00. Price only −50.00. In all 470.00.

Rule 82.

### EX-03-72 Two deliveries at different costs

NORTH orders 10 DESK at 180.00. 4 are delivered at an average of 100.00 and billed. Later 6 are delivered at 110.00 and billed.

**Answer.** The first bill has a margin of 320.00, and 296.00 after the second delivery (cost 106.00 each). The second 444.00.

Rule 82.

## Month and accounting

### EX-03-73 The month in figures

T−10: 10 DESK received for an order at 100.00. T−8: 4 delivered to NORTH for an order at 180.00. T−7: 1 scrapped. T−6: MILL bills
6 at 110.00, accepted. T−5: NORTH is billed for 3. T−4: NORTH pays 300.00 for that bill. The page is opened for the time through
T.

**Answer.**

| Figure | Amount |
|---|---|
| Stock at the start | 0.00 |
| Bought | 1,060.00 |
| Sold | −424.00 |
| Scrap | −106.00 |
| Stock at the end | 530.00 |
| Received, not billed | 400.00 |
| Billed, not here | 0.00 |
| Delivered, not billed, at cost | 106.00 |
| Delivered, not billed, at price | 180.00 |
| Billed to customers | 540.00 |
| Billed by suppliers | 660.00 |
| Money received | 300.00 |
| Receivables at the end | 240.00 |
| Payables at the end | 660.00 |

Rules 77, 89.

### EX-03-74 Exported once

Bills A and B and a payment are posted and an export is made. Bill C is posted, bill D is posted and reversed, bill A is reversed.
A second export is made and taken back, and a third is made.

**Answer.** First: A, B, the payment. Second: C and the reversal of A. Third: the same as the second. D is in none, and neither is
its match with its reversal.

Rule 90.

### EX-03-75 Files for QuickBooks Online

An export has 205 bills to customers of one line each. Another has 90 bills of 12 lines. A third has 2 bills and a credit.

**Answer.** Three files with 100, 100 and 5 bills. Two files with 83 and 7 bills (996 and 84 rows). One file with 2 bills; the
credit is listed to be entered by hand.

Rule 92.

### EX-03-78 The standard spreadsheets

The first export of EX-03-74, where bill A is EX-03-14 with tax 20 percent on the desks only, bill B is 100.00 to SOUTH without
tax, and the payment is 200.00 for bill A.

**Answer.** Bills: two rows, 572.00 and 100.00. Bill lines: three rows, 360.00, 140.00 and 100.00. Tax: one row, 72.00 on 360.00.
Payments: one row for 200.00, settled with bill A. Matches: one row of 200.00. Customers: NORTH and SOUTH. No suppliers.

Rules 53, 91.

## Limits and roles

### EX-03-76 Five hundred lines

A bill with 501 lines; one with 500.

**Answer.** Refused; posted.

*Objects*.

### EX-03-77 The role table

NORTH has a delivered order for 2 DESK at 180.00. For each attempt a separate user holds only the named set.

| Who | Attempt | Answer |
|---|---|---|
| Sales | read NORTH's open items; make a bill; read what we owe MILL | yes; no; no |
| Purchasing | read MILL's bill; accept a difference on it; post it | yes; yes; no |
| Stock clerk | open a bill to NORTH; read the average of DESK | no; no |
| Stock manager | read the average of DESK; post *set cost*; read a margin | yes; yes; no |
| Accounts | make and post NORTH's bill; post a payment; reverse either; post an *opening* bill | yes; yes; no; no |
| Accounts | read the average of DESK; read a margin; close the accounts | yes; no; no |
| Accounts manager | reverse the bill; read its margin; close the accounts | yes; yes; yes |
| Accounts | press *Bill* on an issue to NORTH with the reason sale; open NORTH; change NORTH's credit limit | yes; yes; no |
| Stock clerk | read the total with tax of NORTH's order | no |
| Administrator | change an open amount, a value row or *billed* | no |

**Answer.** As in the table.

## Where two rules meet

### EX-03-79 The cost journal

The month of EX-03-73 is closed and exported.

**Answer.** Debit stock 530.00, scrap 106.00 and *delivered, not billed* 106.00, credit *received, not billed* 400.00 and cost of
goods 342.00. With MILL's bill of 660.00 cost of goods stands at 318.00: the 3 DESK that NORTH was billed for. The fourth has left and
is not billed.

Rule 91.

### EX-03-80 Goods come back one at a time

NORTH's bill has 7 DESK at 12.345 less 2.5 percent. All come back, one a day, each credited. In another case the bill has 10 at
180.00, 50.00 were credited *price only*, and then all 10 come back at once.

**Answer.** The bill 84.25; the credits 12.04, 12.04, 12.03, 12.04, 12.03, 12.04, 12.03. In the other case 1,750.00. Billed is 0
and nothing is owed in both.

Rule 57.

### EX-03-81 A bill with a write-off is reversed

NORTH's bill of 1,000.00 is paid with 980.00 and 20.00 early payment discount. Then the bill is reversed.

**Answer.** The bill and its reversal have nothing open. The payment is open with −980.00, which is NORTH's balance.

Rules 59, 66.

### EX-03-82 The wrong payment

NORTH's bill of 100.00 is dated T−20. Payment 1 of 100.00 is dated T−17 and matched with it. On T that match is undone, and
payment 2 of 100.00, dated T−16, is matched with the bill instead. *Undo* is then pressed on the match of a reversed bill with its
reversal.

**Answer.** Open on T−15: bill 0, payment 1 0, payment 2 −100.00. On T: 0, −100.00, 0. The last is refused.

Rules 65, 66, 83.

### EX-03-83 Money paid back

NORTH has a credit of 150.00 and a bill of 100.00 open. A payment *paid back* of 50.00 names both in full. In another case a
payment *received* of 10.00 names both in full.

**Answer.** Nothing is open. The other is refused: the credit is more than the bill.

Rules 62, 63.

### EX-03-84 A supplier's credit at another rate

An order to HOLZ for 10 DESK at EUR 100.00 is received and billed when one USD buys 0.80 EUR. 5 are sent back without replacement.
The credit of EUR 500.00 comes when one USD buys 0.70 EUR.

**Answer.** The bill 1,250.00, the credit 714.29. The 5 that stay cost 625.00.

Rules 55, 74.

### EX-03-85 A delivery entered after the bill

An order for 100 DESK without a price is received on T−30. The bill of 5,000.00, dated T−4, is accepted and posted. After that a
delivery of all 100 is entered, dated T−7.

**Answer.** Stock on T−5: 0, worth 0.00. On T−4 the receipt gets 5,000.00 and the delivery −5,000.00. No day has a value without
stock.

Rules 73, 81.

### EX-03-86 Two postings in one run

8 DESK are received at 10.00, dated T−20. On T a receipt of 1 at 10.00, dated T, and an issue of 1, dated T−13, are posted. The
job runs once after both, in another case also between them.

**Answer.** The issue −10.00, dated T−13. Stock value on T−8 is 70.00. The same in both cases.

Rules 73, 80.

### EX-03-87 Freight on goods that went back

10 DESK are in stock at 90.00 since T−9. 10 more are received for an order at 100.00 on T−6. Freight of 50.00 from a supplier's
bill is added to them on T−5. On T−3 all 10 are sent back without replacement.

**Answer.** Stock is worth 1,950.00 on T−4 and 900.00 on T−3, for 10 pieces. The cost entry is listed under *Added to goods that
are gone*. The freight bill cannot be reversed before the cost entry is.

Rules 76, 78.

### EX-03-88 Found twice on one day

3 DESK are in stock, worth 10.00 together. On one day a count finds 1 in MAIN and another finds 1 in SHOP.

**Answer.** 3.33 each. 5 pieces, worth 16.66.

Rule 78.

### EX-03-89 Brought back in three parts

3 DESK worth 10.00 together are delivered to NORTH. One comes back on each of the next three days.

**Answer.** The delivery −10.00, the returns 3.33, 3.34 and 3.33.

Rule 79.

### EX-03-90 Sent back after the average has moved

10 DESK are in stock at 10.00 since T−9. T−5: 10 are received for an order at 20.00, and billed. T−4: 10 more are received at
40.00. T−3: 5 of the 10 for the order are sent back and credited.

**Answer.** The return −66.67, MILL's credit 100.00. Left 25, worth 600.00. The 5 came in at 66.67: without them there are 15 on T−5,
worth 200.00. The 10 at 40.00 change nothing for them, and what stays is worth what it would be if the 5 had never come. The cost
journal has nothing on the line for goods sent back.

Rules 77, 78, 91.

### EX-03-91 Tax that is a cost, on three lines

A bill from MILL for three orders has a line of 1 DESK at 0.99 for each, with the rate of 7.25 percent that counts as cost.

**Answer.** Total 3.19. The desks cost 1.06, 1.07 and 1.06.

Rules 53, 74.

### EX-03-92 Reversed in the next month

A bill to NORTH dated 20 January is reversed, dated 2 February. An export through 31 January is made on 3 February, and one
through 28 February in March.

**Answer.** The first has the bill, the second the reversal.

Rule 90.

### EX-03-93 What counts for the limit

SOUTH's limit is 1,000.00. It owes EUR 400.00, one USD buys 0.80 EUR, and has 100.00 of unused money. An order of 500.00 plus 20
percent tax is confirmed; in another case one of 510.00 plus tax.

**Answer.** 500.00 − 100.00 + 600.00 = 1,000.00: confirmed. 1,012.00: refused.

Rule 85.

### EX-03-94 A deposit and a bill for two orders

NORTH paid 1,000.00 as a deposit for order A. One bill covers goods of 200.00 from A and 2,000.00 from order B, tax 10 percent,
and delivery for 50.00 without tax.

**Answer.** Total 2,470.00. The deposit pays 220.00; the bill is open with 2,250.00 and the deposit with 780.00.

Rules 53, 67.

### EX-03-95 Reversed while it is paid

NORTH owes 100.00 on a bill. At the same moment one user reverses the bill and another posts a payment of 100.00 with a line for
it.

**Answer.** Either the payment is refused, or it is posted and the reversal undoes its match. The bill and its reversal end with
nothing open; a posted payment is open with −100.00.

Rules 59, 66.

### EX-03-96 An order that is billed ahead

An order for 10 DESK at 100.00 is billed and nothing has come. It is reopened. The line is deleted; the quantity is lowered to 4
and the order confirmed; the order is cancelled; it is confirmed unchanged and closed.

**Answer.** Refused, refused, refused, done. Billed, not here stays 10, 1,000.00, until the bill is credited.

Rules 31, 32, 70.

### EX-03-97 A cost for what was found

In case 3 of EX-03-61, *Set cost* gives the count line 15.00.

**Answer.** 30.00 for the 2 pieces. DESK leaves *Costs missing*.

Rules 75, 78.

### EX-03-98 The first valuation beside a bill

An order for 10 DESK at 100.00 was received before the costs were installed. While the first valuation runs, its bill is posted as
ordered. Twenty orders like it, all at the same moment.

**Answer.** The value rows of each receipt add up to 1,000.00 final and nothing expected.

*Upgrading*.

### EX-03-99 No margin without a cost

10 DESK are received without a unit cost. NORTH orders, gets and is billed 4 at 180.00.

**Answer.** The line says *cost missing* and has no margin. After *Set cost* to 90.00 it has 720.00 − 360.00 = 360.00.

Rules 75, 82.

### EX-03-100 A bill dated before the delivery

NORTH's order for 10 DESK is delivered on T−2. A bill for it is dated T−3, and T−2.

**Answer.** Refused; posted.

Rule 52.

### EX-03-101 A cent on the paper

A line of MILL's bill comes to 33.34. The paper has 33.29, or 33.28.

**Answer.** 33.29 can be typed and posted. 33.28 needs *Accept difference*.

Rules 69, 71.

### EX-03-102 Paid from an account in another currency

We owe HOLZ EUR 1,000.00 and pay it from the bank account in USD, which shows 1,262.50.

**Answer.** Nothing is open. The payment is exported with EUR 1,000.00 and USD 1,262.50.

Rule 63.

### EX-03-103 A month closed again

The month of EX-03-79 was exported. It is reopened, MILL bills the other 4 DESK at 100.00, dated T−6, and it is closed and
exported again.

**Answer.** The second journal: debit *received, not billed* 400.00, credit cost of goods 400.00. With MILL's bills of 1,060.00
cost of goods still stands at 318.00.

Rule 91.

### EX-03-104 A credit that did not fit on its day

10 DESK are received at 10.00 for an order and billed, both dated T−9. A credit *price only* of 60.00, dated T−8, is reversed,
dated T−2. Another of 50.00 is dated T−5, and then T−2.

**Answer.** Refused: 40.00 are left on T−5. Posted. The desks are worth 40.00 on T−3 and 50.00 on T−2.

Rules 57, 73.

### EX-03-105 Sent back without a return

10 DESK are received without an order at 20.00, with the reason purchase, and billed by MILL. On a later day 5 are sent back with
an issue of the reason *returned to supplier*, and MILL credits 100.00.

**Answer.** The credit is *price only*, *for goods sent back*. Left 5, worth 100.00. We owe 100.00.

Rules 72, 74.

### EX-03-106 A deposit and a deduction

NORTH paid a deposit of 300.00 for order B. A bill has 100.00 from order A, 220.00 from B and a line without goods of −250.00.

**Answer.** Total 70.00. The deposit pays 70.00 and keeps 230.00.

Rule 67.

### EX-03-107 The price of an order changes

An order for 10 DESK at 100.00 is received on T−5. On T it is reopened and confirmed at 110.00. After that an issue of 4, dated
T−3, is entered.

**Answer.** Stock is worth 1,000.00 on T−5, 600.00 on T−3 and 660.00 on T.

Rules 73, 74.

### EX-03-108 Freight in the journal

In one month 10 DESK are received without an order at 100.00 and billed, freight of 50.00 from another bill is added to them, and
nothing is sold. The month is closed and exported.

**Answer.** Debit stock 1,050.00, credit freight 50.00 and cost of goods 1,000.00. With the bills, freight and cost of goods both
stand at 0.00.

Rules 76, 91.

### EX-03-109 An order from before the tax

NORTH's order for 10 DESK at 180.00 was confirmed before part 3A was installed, and 4 are delivered. NORTH now has the rate of 20
percent. *Bill* is pressed. Then the order is reopened and confirmed, *Bill* is pressed again and the draft posted. Case 2: the 4
are *settled outside* first; after the Confirm the other 6 are delivered and billed.

**Answer.** The first *Bill* is refused and makes no draft: the order has to be confirmed again. After that the line has the rate
of 20 percent and the order a total with tax of 2,160.00; the bill is 720.00 + 144.00 = 864.00. Case 2: the line gets the rate
too, although 4 of it are billed; the bill for the 6 is 1,080.00 + 216.00 = 1,296.00.

Rule 53, *Upgrading*.

### EX-03-110 Stock for a customer on hold

NORTH has a confirmed order for 30 DESK promised for T+2, 10 of them reserved, and is put on hold. SOUTH's confirmed order for 15
is promised for T+5. Both reserve *when confirmed*. 20 DESK are received and the job of rule 43 runs.

**Answer.** SOUTH's order has 15 reserved, NORTH's still 10, and 5 are free. The Accounts Overview lists the 10. After *Approve credit* on NORTH's
order the next run gives it the 5.

Rules 43, 85.

### EX-03-111 Bought and sold without a name

A receipt of 10 DESK at 100.00 with the reason purchase names no supplier. An issue of 3 with the reason sale names no customer.

**Answer.** Neither is *to bill*. The receipt 1,000.00, final. *Received, not billed* and *delivered, not billed* are 0. The issue
−300.00, and no margin line. In the cost journal: stock 700.00 debit, *cost of goods* 700.00 credit; the account of opening stock
is not touched.

Rules 75, 89.

### EX-03-112 Samples that come back

10 DESK are in stock with 1,150.00 after 5 went out as samples at the same average of 115.00. In the next month 2 come back by a
receipt with the reason *brought back* and no unit cost.

**Answer.** The first month: samples −575.00. The second: brought back 230.00, samples and own use 0; DESK is not listed under
*Costs missing*. The journal credits the account of brought back, or that of own use when none is entered, with 230.00.

Rules 78, 89, 91.

### EX-03-113 The rate of an old order

HOLZ's order for 50 DESK at EUR 80.00 was first confirmed on 10 October and received on 20 October. Part 3C is installed on 10
February. One USD buys: case 1, 0.90 EUR from 1 October and 0.80 from 1 February; case 2, 0.80 from 1 February only, and the rate
of 1 October is entered after the first run; case 3, no rate is entered until after the first run, then 0.80 from 1 February.

**Answer.** The receipt is worth, *expected*: case 1, 4,444.44. Case 2, 5,000.00, before and after. Case 3, 0.00 and listed under
*Costs missing*, closing October is refused, and after the next run 5,000.00.

Rule 74, *Upgrading*.

### EX-03-114 The price changes when a part is billed

NORTH orders 12 DESK at 150.00. 7 are delivered. A bill for 5 is posted and a draft holds the other 2. The order is reopened, the
price set to 135.00 and the order confirmed. The draft is posted; its line is deleted, *Bill* pressed again and posted; the last 5
are delivered and billed.

**Answer.** The first bill stays 750.00. The old draft is refused and names its line. The new one is 270.00, the last 675.00.
NORTH is billed 1,695.00; the order says 1,620.00.

Rules 31, 51, 52.

### EX-03-115 Credited short

10 DESK are in stock at 10.00. An order for 10 DESK at 100.00 is received on T−10 and billed on T−9. T−6: all 10 are sent back
without replacement. T−5: MILL's credit with quantity 10 says 900.00. T−3: a credit *price only* of 100.00 names the same line. In
another case 6 are sent back and the credit with quantity 6 says 500.00.

**Answer.** After T−6: 10 in stock, worth 100.00; billed, not here 1,000.00. After T−5: billed, not here 0.00; 100.00 are left on
the bill line, on no goods, listed under *Credited short*, and cost of goods holds them on their own line. After T−3 nothing is
left. In the other case the 4 that stay cost 400.00 on T−6, with 600.00 billed, not here, and 500.00 from T−5.

Rules 69, 74, 91.

### EX-03-116 What an added cost can name

An order for 10 DESK at 100.00 is received and billed. The bill also has a line without goods, freight 50.00, and a line for 1
hour of ASSEMBLY of a purchase order, 30.00. A cost entry names the DESK line; then one names the freight line and one the
ASSEMBLY line, each spread over the receipt.

**Answer.** Refused. Posted and posted: the receipt is worth 1,080.00. The journal credits the freight account with 50.00 and the
account for purchased services with 30.00.

Rules 76, 91.

### EX-03-117 A set cost, and then a price

An order for 10 DESK without a price is received on T−10. T−8: *Set cost* gives the receipt 90.00. T−7: 4 are issued. T−5: the
order is reopened and confirmed at 100.00. T−3: MILL bills 6 at 110.00, accepted. In another case there is no Confirm, and the set
costs are 90.00 dated T−8, 95.00 dated T−6 and reversed dated T−4, and then 80.00, entered last and dated T−7.

**Answer.** Stock is worth 900.00 on T−8, 540.00 on T−7, 600.00 on T−5 and 636.00 on T−3. The issue has −360.00, then −40.00 dated
T−5 and −24.00 dated T−3. On T−3 the receipt has 660.00 final and 400.00 expected. In the other case the receipt is worth 900.00
on T−8, 800.00 on T−7, 950.00 on T−6 and 800.00 from T−4.

Rules 73, 74, 75.

### EX-03-118 Brought back in parts, one on the same day

3 DESK worth 10.00 together are delivered to NORTH on T−8. One comes back the same day, one on T−6 and one on T−4. In another case
they are worth 10.01 (received at 3.33667).

**Answer.** The delivery −10.00; the returns 3.33, 3.34 and 3.33; 3 in stock, worth 10.00. In the other case −10.01, and 3.34,
3.34 and 3.33; worth 10.01.

Rules 78, 79.

### EX-03-119 A return reversed between two others

An order for 3 DESK with the amount 10.00 is received on T−10 and all 3 are delivered to NORTH on T−8. One comes back the same
day. One comes back on T−7; that return is reversed, dated T−6. One comes back on T−5 and one on T−4. MILL's bill, dated T−2, says
10.60 and is accepted.

**Answer.** The return of T−7 comes in at 3.34 and is worth 3.33 from T−6, when its reversal leaves at −3.33. The returns of T−5
and T−4 come in at 3.34 and 3.33. On T−4: 3 in stock, worth 10.00. Dated T−2: the delivery −0.60, each of the four returns +0.20,
the reversal −0.20; 3 in stock, worth 10.60.

Rules 73, 78, 79.

### EX-03-120 Tax that is a cost, in euros

An order to HOLZ for 10 DESK at EUR 13.00 with the rate of 7.25 percent that counts as cost, when one USD buys 0.784 EUR.
Received, then billed as ordered at the same rate. A credit *price only* of EUR 100.00 names the line, then one of EUR 30.00.

**Answer.** Tax EUR 9.43. Expected 177.84. Final 165.82 + 12.03 = 177.85. After the first credit the line costs 41.05 (127.55 and
9.25 less), after the second 0.00.

Rules 53, 55, 74.

### EX-03-121 A part went back, the rest has no cost

2 DESK are in stock, received at 3.335. 10 are received for an order without a price on T−8, and 3 of them are sent back without
replacement on T−5.

**Answer.** The receipt comes in at 33.35. From T−5 it has 23.35 for the 7 it keeps, which is *received, not billed*, and 10.01
for the 3 that went back; the return −10.01. Left 9, worth 30.02.

Rules 78, 89.

### EX-03-122 A plain receipt billed in part

6 DESK are received from MILL without an order at 10.001. MILL bills 3 of them at 10.50, accepted.

**Answer.** The receipt 60.01, expected. After the bill 31.50 final and 30.01 expected (60.01 × 3 ÷ 6), not 30.00.

Rules 71, 74, 75.

### EX-03-123 Freight on goods without a price

10 DESK are in stock at 10.00. 10 are received for an order without a price, and freight of 50.00 is added to them the same day.

**Answer.** The receipt 100.00 at the average and 50.00 added. Left 20, worth 250.00. DESK stays under *Costs missing*.

Rules 76, 78.

### EX-03-124 Freight that was credited in part

10 DESK are received without an order at 100.00 and billed. A freight bill has a line of 100.00, and a credit *price only* of
20.00 names it. Then a cost entry names the line and adds it to the receipt.

**Answer.** The amount is 80.00 and the receipt is worth 1,080.00. The journal credits the freight account with 80.00; with the
bill and the credit it stands at 0.00.

Rules 74, 76, 91.

### EX-03-125 Freight entered late

Three orders: 10 DESK at 90.00, 30 at 10.00 and 60 at 5.00, all received on T−9. On T−3 the first is billed at 100.00, accepted.
On T a cost entry of 100.00, by value, is posted, dated T−5. Afterwards the second order is billed at 12.00, accepted.

**Answer.** 62.50, 18.75 and 18.75, dated T−5, and they stay so after the second bill.

Rules 73, 76.

### EX-03-126 A price that comes later

An order for 100 DESK without a price is confirmed on T−30 and received on T−28; 40 are issued on T−20. On T−2 it is reopened and
confirmed at 50.00. In another case an order to HOLZ for 10 DESK at EUR 80.00 is confirmed and received when one USD buys 0.80
EUR, and confirmed again unchanged when it buys 0.784.

**Answer.** Stock is worth 0.00 through T−3 and 3,000.00 on T−2: the receipt +5,000.00 and the issue −2,000.00, both dated T−2. In
the other case 1,000.00, and 1,020.41 from the day of the second Confirm.

Rules 73, 74.

### EX-03-127 No rate yet

Part 3C is installed. An order to HOLZ in EUR is confirmed while no exchange rate for EUR has been entered. Then a rate is entered
and it is confirmed again.

**Answer.** Refused: no rate for EUR on that day. Then confirmed.

Rule 55, *What changes in stages 1 and 2*.

### EX-03-128 Zero, but nothing is missing

200 SCREW are in stock, worth 0.80 together, and a count finds 1 more. In another case 10 DESK are received as opening stock
without a unit cost, 4 are delivered to NORTH and 2 of them come back on a later day; then *Set cost* gives the receipt 90.00.

**Answer.** The screw comes in at 0.00 (0.004) and SCREW is not listed. In the other case the receipt is listed and the return,
worth 0.00, is not; after *Set cost* the return is worth 180.00.

Rules 78, 79.

### EX-03-129 The margin of a bill that is reversed

10 DESK in stock at 115.00 are delivered to NORTH for an order at 180.00 and billed, both dated 20 January. The bill is reversed
on 2 February. Another bill has 3.5 hours of ASSEMBLY at 40.00.

**Answer.** January: 1,800.00 − 1,150.00 = 650.00. February: −1,800.00 + 1,150.00 = −650.00. ASSEMBLY: 140.00, cost 0.00, margin
140.00, not *cost missing*.

Rules 82, 89.

### EX-03-130 Found without a count

10 DESK are in stock at 10.00. A receipt with the reason *found* and no unit cost brings 2. The month is closed and exported.

**Answer.** 20.00, under *counts*; DESK is not listed under *Costs missing*. The journal debits stock and credits count
differences with 20.00.

Rules 78, 89, 91.

### EX-03-131 Reopened to the middle of a month

5 January: 10 DESK received for an order at 100.00. 7: 4 delivered to NORTH. 8: 1 scrapped. 9: MILL bills 6 at 110.00, accepted.
18: 2 delivered. 9 February: 1 delivered. January and February are closed and exported. Accounts are reopened to 15 January, MILL
bills the other 4 at 105.00, accepted and dated 20 January, and January is closed and exported again; then February.

**Answer.** The first two journals: debit stock 318.00, scrap 106.00 and *delivered, not billed* 636.00, credit *received, not
billed* 400.00 and cost of goods 660.00; credit stock 106.00, debit *delivered, not billed* 106.00. The third: debit stock 6.00, scrap
2.00, *delivered, not billed* 12.00 and *received, not billed* 400.00, credit cost of goods 420.00. The fourth: debit *delivered, not
billed* 2.00, credit stock 2.00. With MILL's bills of 1,080.00 cost of goods stands at 0.00, because NORTH was billed for nothing, and
*delivered, not billed* at 756.00. Stock value on 15 January is 530.00 before and after.

Rules 73, 89, 91.

### EX-03-132 Reversed as of a day when some of it was back

10 DESK are in stock at 10.00 and are all delivered to NORTH on T−8. 3 come back on T−7. The return is reversed, dated T−2. Then
the delivery is reversed, dated T−5; then dated T−2.

**Answer.** Refused: on T−5 to T−3, 13 would be back of 10. Dated T−2 it is posted: 10 in stock, worth 100.00.

Rules 38, 40.

### EX-03-133 A bill with tax is credited piece by piece

NORTH's bill has 3 DESK at 0.99 with the rate of 7.25 percent. All come back, one a day, each credited. In another case the bill
has 10 DESK at 180.00 with 20 percent, 50.00 are credited *price only*, and then all 10 come back at once.

**Answer.** The bill 2.97 + 0.22 = 3.19; the credits 0.99 + 0.07 = 1.06, 0.99 + 0.08 = 1.07 and 0.99 + 0.07 = 1.06. In the other
case the bill is 1,800.00 + 360.00 = 2,160.00, the first credit 50.00 + 10.00 = 60.00 and the second 1,750.00 + 350.00 = 2,100.00.
Billed is 0 and nothing is owed in both.

Rules 53, 57.

### EX-03-134 A credit is reversed after its goods were billed again

NORTH ordered 10 DESK at 180.00, delivered and billed. 2 come back and are credited. The return is reversed, *Bill* is pressed and
the bill for 2 is posted. Then the credit is reversed; then the second bill, then the credit. In another case the credit is
reversed while the 2 are still back.

**Answer.** Refused: 12 would be billed and 10 were delivered. Done, done: billed 10, to bill 0, NORTH owes 1,800.00. In the other
case done: billed 10, net delivered 8, 2 to credit again.

Rules 52, 58, 59.

### EX-03-135 What hangs on a bill that is left out

A bill of 100.00 to NORTH and a payment of 100.00 for it are dated 5 March. On 20 March the bill is reversed, dated 6 March. An
export through 10 March is made, then one through 20 March. In another case the 100.00 are an *opening* item and nothing is
reversed.

**Answer.** The first export has the payment, with nothing settled, and no match. The second has nothing. The bill, its reversal,
the match of the two, the match with the payment and its Undo are in no export. In the other case the first export has the payment
and its match, which names the opening item by the number it had before and by ours, and says *opening*.

Rules 60, 90, 91.

### EX-03-136 The older delivery is billed last

NORTH orders 10 DESK. 4 are delivered on T−10 and 6 on T. A bill for the 6, dated T, is posted, then one for the 4, dated T−10. In
another case 4 are delivered on T−10, 3 on T−6 and 3 on T; a bill for 7 dated T−6 is posted, then one for 3 dated T−10, and then
dated T.

**Answer.** Both are posted, as they are in the other order. In the other case the bill dated T−10 is refused: on T−6, 10 would be
billed and 7 were delivered. Dated T it is posted.

Rule 52.

### EX-03-137 Lines that cancel out

NORTH's bill has 1 DESK at 50.00 from order A, 1 DESK at 100.00 from order B and a line without goods of −100.00, all with 20
percent. The desk of order B comes back and is credited. In another case the bill has only the last two lines.

**Answer.** Net 50.00, tax 10.00, total 60.00. Of the tax the lines have 10.00, 20.00 and −20.00, so the credit is 100.00 + 20.00
= 120.00. In the other case net, tax and total are 0.00 and no open item is written; the lines have 20.00 and −20.00.

Rules 53, 56, 57.

### EX-03-138 One credit for two bills

NORTH has two bills with 20 percent tax: A for 10 DESK at 100.00 and B for 5 DESK at 100.00. A is paid. 2 desks of A and 1 of B
come back and are credited on one credit. In another case nothing is paid.

**Answer.** A 1,200.00, B 600.00, the credit 360.00: 240.00 for A and 120.00 for B. B is open with 480.00 and the credit with
240.00; NORTH owes 240.00. In the other case A is open with 960.00 and B with 480.00, and nothing of the credit.

Rules 53, 57.

### EX-03-139 Goods that cost nothing come back

NORTH is billed for 10 DESK at 180.00 with a discount of 100 percent. 2 come back and *Credit* is pressed and posted. A credit
*price only* of 0.00 is tried. In another case the 10 were billed at 1,800.00, a credit *price only* took 1,800.00, and then 2
come back and are credited.

**Answer.** The bill is 0.00 and writes no open item. The credit is 0.00, is posted and writes none; billed 8, nothing to credit.
The credit *price only* is refused. In the other case the credit for 2 is 0.00 and billed is 8.

Rules 56, 57, 58.

### EX-03-140 A bill of an order that is being changed

MILL bills an order for 10 DESK at 100.00 before anything has come. The order is reopened and the bill is reversed. The order is
confirmed and the bill is reversed. The order is reopened, its line is deleted, and the order is cancelled. In another case the
bill is credited with quantity 10, the order is cancelled and the credit is reversed.

**Answer.** Refused: the order is reopened. Done: billed 0. The line cannot be deleted, because a bill names it; the order is
cancelled. In the other case the reversal is refused: the order is cancelled; billed stays 0.

Rules 30, 31, 32, 59.

### EX-03-141 A credit dated before the goods were back

NORTH ordered 10 DESK at 180.00, delivered and billed on T−10. 2 come back on T−2. A credit for 2 is entered, dated T−5; then
dated T−2.

**Answer.** Refused: on T−5, 8 would be billed and 10 delivered. Dated T−2 it is posted: 360.00.

Rules 57, 58.

### EX-03-142 Billed, and still on its way

Of an order for 10 DESK at 100.00, 8 are received and MILL bills 10. *Credit* is pressed. The order is closed and *Credit* is
pressed twice. In another case all 10 are received and billed and 3 go back for replacement; *Credit* is pressed.

**Answer.** Nothing to credit: 2 are open. After Close a draft for 2, 200.00; the second press finds nothing. In the other case
nothing.

Rules 58, 72.

### EX-03-143 Settled outside, with tax

10 DESK of NORTH's order at 180.00 with 20 percent were delivered and billed in the old system and are *settled outside*. 2 come
back and are credited. In another case 10 DESK at 100.00 are received from MILL, with the rate of 7.25 percent that counts as
cost, and are *settled outside* without a supplier's number.

**Answer.** The document shows 1,800.00 + 360.00 and NORTH owes nothing. The credit is 360.00 + 72.00 = 432.00, which we owe
NORTH; billed 8. In the other case it is posted, and the desks cost 1,072.50 before and after.

Rules 57, 60, 74.

### EX-03-144 A paper for goods that came without an order

10 DESK are received from MILL without an order at 20.00. *Bill* is pressed. MILL's paper says 21.00 a piece; in a second case
19.50; in a third 20.00 and tax of 7.25 percent that counts as cost, which the bookkeeper sets on the line.

**Answer.** The draft has 10 at 20.00. With 21.00 the bill is 210.00 and needs *Accept difference*. With 19.50 it is 195.00 and
needs nobody. In the third case it is 200.00 + 14.50 = 214.50 and needs nobody; the desks cost 21.45 a piece.

Rules 69, 71, 74.

### EX-03-145 Another customer on the draft

NORTH has the rate of 20 percent, SOUTH none, and DESK has 7.25 percent. A draft order for NORTH has 10 DESK at 180.00. Its
customer is changed to SOUTH. Then the rate of the line is emptied.

**Answer.** 2,160.00; then 1,800.00 + 130.50 = 1,930.50, at the same price; then 1,800.00.

Rules 30, 53.

### EX-03-146 A percentage is changed

A rate of 20 percent is on a draft order for 10 DESK at 180.00 and on nothing else. Its percentage is changed to 19, and the order
is confirmed. The percentage is changed back. In another case the only bill with the rate was reversed, and the percentage is
changed.

**Answer.** Changed; the order is confirmed with 1,800.00 + 342.00 = 2,142.00. Refused: a confirmed order uses the rate. In the
other case refused too.

`erp_tax_rate`, rule 53.

### EX-03-147 One rate, bought and sold

The rate of 7.25 percent counts as cost. MILL bills 100.00 of freight with it, and NORTH is billed 100.00 of delivery with it.

**Answer.** In the spreadsheets MILL's line stands with 107.25 on its account and nothing under tax; NORTH's line with 100.00 on
its account and 7.25 under tax.

Rule 91.

### EX-03-148 A payment and its deposit are matched

NORTH has a bill of 500.00. NORTH pays 1,000.00, of which 600.00 are for order A. The bill and the payment's two items are ticked
and *Match* is pressed. In another case the payment has two lines for order A, 300.00 each.

**Answer.** The bill is paid, the payment's own item is used up, and 500.00 of the deposit are left for order A. In the other case
the payment is refused: an order stands on one line.

Rules 62, 63, 65.

### EX-03-149 Two deposits and a deduction

As EX-03-106, but NORTH also paid a deposit of 80.00 for order A.

**Answer.** Total 70.00. A's deposit pays 70.00 and keeps 10.00; B's keeps 300.00.

Rule 67.

### EX-03-150 Who undoes a write-off

The accounts manager writes off NORTH's bill of 500.00 as *will not be paid*, and 10.00 of a bill of 300.00 as *bank charge*. A
user who holds only Accounts presses *Undo* on each.

**Answer.** The first is refused, and 0.00 stay open. The second is undone: 300.00 are open again.

Rules 64, 66.

### EX-03-151 The limit and three orders in euros

NORTH's limit is 1,000.00 and one USD buys 0.70 EUR. NORTH has three confirmed orders of EUR 100.00 each, nothing delivered. An
order of 571.43 in USD is confirmed; in another case one of 571.44. In a third case NORTH also has a confirmed order in JPY, and
no rate for JPY is in force.

**Answer.** EUR 300.00 are 428.57; with the order 1,000.00: confirmed. 1,000.01: refused. In the third case Confirm is refused and
says that JPY has no rate.

Rule 85.

### EX-03-152 Billed in yen

One USD buys 150 JPY. A bill to NORTH has three lines of JPY 100, no tax. The page is opened for the time through T.

**Answer.** Billed to customers 2.01: three lines of 0.67. The bill's own company amount is 2.00.

Rules 55, 89.

### EX-03-153 Deposits and write-offs in the month

NORTH paid 1,000.00 for an order of 10 DESK at 180.00 with 20 percent tax; 4 are delivered and billed. SOUTH's bill of EUR 500.00
is paid with EUR 480.00, and 20.00 are written off as *early payment discount*. SOUTH's bill of USD 105.00 is paid with 100.00,
and 5.00 are written off as *bank charge*. The page is opened for the time through T.

**Answer.** Receivables at the end: USD 0.00, EUR 0.00. Deposits of customers: USD 136.00. Write-offs: early payment discount EUR
20.00, bank charge USD 5.00.

Rule 89.

### EX-03-154 Delivered, not billed, in euros

One USD buys 0.80 EUR in January and 0.64 from 1 February. NORTH's order for 10 DESK at EUR 80.00 is delivered on 28 January and
not billed. January is closed. On 5 February the order is reopened, the price set to EUR 72.00, and the order confirmed.

**Answer.** The closing stores 1,000.00 delivered, not billed, at price, and keeps it. The running page says 1,250.00 before the
change and 1,125.00 after it.

Rules 31, 89.

### EX-03-155 Credited for goods

In one month MILL credits 100.00 with quantity for a return, 100.00 *price only* marked *for goods sent back*, 50.00 *price only*
for a lower price, and 30.00 of freight on a line without goods.

**Answer.** Credited by suppliers 280.00, of that for goods 200.00.

Rules 72, 89.

### EX-03-156 The list beside the file

An export holds 3 bills to customers, one of them with a line below zero, 1 credit to a customer, 2 payments from customers, 2
bills and 1 credit from suppliers and 1 payment to a supplier. The layout of QuickBooks Online is asked for.

**Answer.** The file has 2 bills. The list has the other 8 documents.

Rule 92.

### EX-03-157 A bill reversed as of a day on which its credit still held

NORTH's bill of 1,800.00 for 10 DESK is dated 5 January. All come back on 10 January and are credited that day. On 1 February the
credit is reversed, dated that day. Then the bill is reversed, dated 20 January; then dated 1 February.

**Answer.** Refused: from 20 to 31 January, −10 would be billed. Dated 1 February it is posted: billed 0, nothing is owed.

Rules 57, 59.

### EX-03-158 Freight on a receipt that partly went back

10 DESK are in stock at 10.00. T−5: 10 are received for an order at 10.00. T−4: freight of 100.00 is added to them. T−3: 5 of them
are sent back without replacement. In another case nothing else is in stock.

**Answer.** From T−3 the receipt has 50.00 for the 5 it keeps, 100.00 added and 83.33 for the 5 that went back (250.00 for 15);
the return −83.33. Left 15, worth 250.00. In the other case they come in and leave at 150.00; left 5, worth 150.00.

Rules 76, 78.

### EX-03-159 Freight, no price, and a part went back

As EX-03-158, but the order has no price. In another case DESK was never there. In a third nothing is sent back, the freight is
dated T−5, and a delivery of 5 is posted and reversed on T−5.

**Answer.** The 5 kept come in first: 50.00, and 100.00 added. Then the 5 that went back: 83.33; the return −83.33. Left 15, worth
250.00. In the other case 0.00, 100.00 added, and 100.00 in and out; left 5, worth 100.00. In the third −75.00 and 75.00; left 20,
worth 300.00. DESK stays under *Costs missing* in all three.

Rules 76, 78.

### EX-03-160 Freight added a second time

10 DESK are received without an order at 100.00 on T−9 and billed that day. A freight bill of 50.00 is dated T−8. A cost entry
dated T−7 adds it to the receipt, and is reversed, dated T−3. A second entry for the same line of the freight bill is dated T−5;
then T−3.

**Answer.** Refused: on T−5 and T−4 the freight would count twice. Dated T−3 it is posted: the 10 are worth 1,050.00 on every day
from T−7 on.

Rules 73, 76.

### EX-03-161 One press of Bill, three terms

NORTH has the terms *30 days*. Three of its orders have 1 DESK at 180.00 each, delivered: A with *30 days*, B whose terms were emptied, C with
*60 days*. All three are ticked and *Bill* is pressed.

**Answer.** Two drafts: A and B together, 360.00, due T+30; C, 180.00, due T+60.

Rules 51, 54.

### EX-03-162 A tax rate that is no longer used

NORTH and DESK both have the rate VAT 19. NORTH orders 10 DESK at 180.00. VAT 19 is made inactive. Then NORTH and DESK get VAT 16, and VAT 19
is made inactive again. The order is delivered and billed, and copied.

**Answer.** The first time it is refused and names 1 customer and 1 item. The second time it is done. The bill has tax of 342.00 and a total
of 2,142.00. The copy has tax of 288.00 and a total of 2,088.00.

Rule 53, *What changes in stages 1 and 2*.

### EX-03-163 The currency of a bill made by hand

SOUTH is billed in JPY; NORTH has no currency of its own. One USD buys 150 JPY. On the form of a new bill SOUTH is chosen, and a
line without goods, "Delivery", 1 at 4,500, is added. In a second case USD is chosen on the form after SOUTH, before the line. In
a third an *opening* amount of 4,500 for SOUTH comes with an import that has no column for the currency; in a fourth the import says
USD. In a fifth NORTH is chosen on the form after SOUTH, before the line; in a sixth after the line was saved; in a seventh after the
line was typed and before anything was saved.

**Answer.** The form shows JPY as soon as SOUTH is chosen: JPY 4,500, company amount 30.00. With USD chosen: USD 4,500.00, company
amount 4,500.00, as it was entered. The import without a currency: JPY 4,500. The import with USD: USD 4,500.00. With NORTH before
the line the bill is in USD; after the line was saved it stays JPY 4,500. In the seventh case nothing is saved yet, so the bill takes
what the form shows, NORTH's: USD 4,500.00.

Rules 55, 94.

*Worked:* 4,500 ÷ 150 = 30.00 exactly. The mistake this rule prevents is the difference between the first case and the second.

### EX-03-164 Brought over, and found again

On the day of the change-over MILL is owed 1,200.00 for its bill INV-778, due T−12, and NORTH owes 700.00 for bill 2026-0815 of the
old system. Both are entered as *opening*, MILL's first without a number. Later 10 DESK that MILL delivered without an order, received
at 120.00, are billed from the paper, and `inv-778 ` is typed as its number. NORTH pays 700.00; the payment is matched, and a
statement and an export are made. Then NORTH's 2026-0815 is imported a second time and posted.

**Answer.** Without a number Post is refused. With INV-778 it is posted and MILL is owed 1,200.00, due T−12. The later bill of
1,200.00 is refused: MILL already has INV-778, on the opening document. NORTH's statement names 2026-0815. The export has the payment
and its match, which names 2026-0815 beside our number and says *opening*. The second 2026-0815 is refused; NORTH owes nothing.

Rules 60, 69, 84, 90.

### EX-03-165 The role table, second part

NORTH has a credit limit, a second address, a posted bill and a confirmed order. For each attempt a separate user holds only the
named set.

| Who | Attempt | Answer |
|---|---|---|
| Accounts manager | write the account for stock in Settings; write the account for sales of an item group; change the main warehouse for planning; rename that group | yes; yes; no; no |
| Master data | write the account for stock; change the main warehouse; write the account for sales of the group; rename the group | no; yes; no; yes |
| Accounts | read the exchange rates; enter one; open NORTH's second address; change it | yes; no; yes; no |
| Accounts manager | enter an exchange rate; change it | yes; yes |
| Stock clerk | read whether NORTH is on hold; read NORTH's credit limit; post a delivery for NORTH while NORTH is on hold | yes; no; no, and the message names NORTH and the accounts manager |
| Master data | read whether NORTH is on hold; take the hold off | yes; no |
| Sales | read NORTH's credit limit; change it; take the hold off | yes; no; no |
| Whoever administers the installation, with no position | read NORTH's bill and its total; read the price on NORTH's order; post a bill; reverse one | yes; no; no; no |

**Answer.** As in the table.

*Who may do what*, rule 85.

### EX-03-166 A rate that was mistyped, and corrected

One USD buys 0.09 EUR from T−10 on: a typing mistake for 0.90. A bill to NORTH of EUR 100.00, without tax, is dated T−5 and posted.
The rate of T−10 is then corrected to 0.90. The bill is reversed, dated T, and entered again, dated T−5.

**Answer.** The first bill keeps its company amount of 1,111.11. Its reversal counts −1,111.11, not −111.11. The new bill has
111.11. Billed to customers from T−5 through T: 111.11. NORTH owes EUR 100.00. No rate has to be entered again for the reversal
(EX-03-270).

Rules 55, 59, 89.

*Worked:* 100 ÷ 0.09 = 1,111.111…, so 1,111.11. 100 ÷ 0.90 = 111.111…, so 111.11. 1,111.11 − 1,111.11 + 111.11 = 111.11. If the
reversal followed the corrected rate, the period would show 1,111.11 − 111.11 + 111.11 = 1,111.11, which is 1,000.00 too much.

### EX-03-167 A due date that follows, and one that stays

NORTH has the terms *30 days*. The draft of a bill dated T−5 is due T+25. Its date is set to T−3; then a due date of T+40 is typed; then the
date is set to T−2 and saved without a due date. In another case the draft gets a new date and a due date of T+10 in one save. An opening item
of T−30, due T−12, gets the terms *60 days* on its customer.

**Answer.** T+27; T+40; T+28. In the other case T+10. The opening item stays due T−12.

Rules 54, 60.

### EX-03-168 A payment for a deposit and a bill comes back

SO-A of NORTH asks for a deposit. A payment of 500.00 dated T−9 has 200.00 for SO-A and 290.00 for a bill of 300.00, whose last 10.00 are
written off on the line as *early payment discount*; 10.00 are left over. The bank takes the money back, and the payment is reversed today.

**Answer.** First the write-off and the match are undone: the bill is open with 300.00 again. The payment had two open items, −200.00 for SO-A
and −300.00 for the rest; the reversal has +200.00 and +300.00, and each is matched with its own, so nothing of the payment is open. *Money
received* has 500.00 on T−9 and −500.00 today. NORTH owes 300.00. *Receipt for a payment* is refused for both.

Rules 62, 64, 66, 68, 89.

### EX-03-169 A line that keeps a rate that is no longer used

An order of NORTH has 10 DESK at 180.00 with VAT 19, confirmed. VAT 19 is made inactive after nobody has it any more. The order is reopened,
10 becomes 20, and it is confirmed, delivered and billed. In another case the rate of the line is emptied while the order is open.

**Answer.** Tax 684.00, total 4,284.00. In the other case tax 0.00, total 3,600.00; a line that is *settled outside* has no tax either.

Rules 53, 60.

### EX-03-170 Typed, and never confirmed

SO-A of NORTH has 10 DESK at 180.00, without tax, confirmed and delivered in full. It asks for a deposit of 30 percent. The order is reopened,
the price is changed to 200.00, and the order is closed without *Confirm*. *Bill* is pressed on it, and the draft is left as it is. The order is
reopened and confirmed; the draft is posted, deleted, and made again with *Bill*.

**Answer.** *To bill* shows 1,800.00, and the draft has 10 DESK at 180.00: 1,800.00. The order's own page and print show 2,000.00. After
*Confirm* Post refuses the draft and names the line; the new draft has 200.00 and 2,000.00. While 200.00 is typed and not confirmed, the order
shows a deposit of 540.00 beside its total of 2,000.00; after *Confirm* it shows 600.00. In another case the draft of 180.00 is posted while the order is closed: it is posted, with 1,800.00.

Rules 31, 32, 51, 52, 61.

### EX-03-171 A tax rate typed before the bill

An order of NORTH has 10 DESK at 100.00 with 20 percent, confirmed, and 4 are delivered. The order is reopened, 5 percent is chosen on the line,
and the order is closed. The 4 are billed. The order is reopened and confirmed. Then 20 percent is chosen again, the order is confirmed, and the
other 6 are delivered and billed.

**Answer.** The first bill: 400.00 + 80.00 = 480.00. The first *Confirm* after it is refused, and names the line and its 20 percent; the order
stays as it was. The second is accepted. The second bill: 600.00 + 120.00 = 720.00. NORTH owes 1,200.00.

Rules 31, 51, 53.

### EX-03-172 A sale without an order, taken back

A stock movement issues 5 DESK with the reason sale to NORTH, dated T−6. They are billed on T−4 for 900.00, without tax. The movement is reversed.
A credit of 900.00, *price only*, is posted on T−3 for the bill's line, and the movement is reversed again. The credit is reversed as of T−3, and
the bill as of T−2. The movement is reversed as of T−3, and then as of T−2. In another case a movement receives 5 DESK with the reason purchase
from ACME, they are billed, and the movement is reversed.

**Answer.** The first reversal is refused and names the bill. The second is refused as well: the credit gives back no goods. As of T−3 it is
refused: on that day 5 are billed and none would be delivered. As of T−2 it is posted, and NORTH owes nothing. The receipt is reversed, and its
5 DESK show as *billed, not here*.

Rules 52, 58, 59, 70.

### EX-03-173 A balance with too many decimals

One USD buys 0.80 EUR and 150 JPY. Three *opening* documents are saved for NORTH, all without a due date: EUR 100.005, JPY 100.50 and EUR 100.50, each with its reference. A file for
the import has four rows: EUR 250.00 with the reference OLD-1, EUR 250.005 with OLD-2, EUR 80.00 without a reference, and a row of the kind *bill*.

**Answer.** The first is refused: EUR has two decimals. The second is refused: JPY has none. The third is saved, with net 0.00, tax 0.00 and total
100.50. Of the file only OLD-1 comes in, as a draft; the other three rows are refused, each with its reason. After Post of the two drafts NORTH
owes EUR 350.50.

Rule 60.

### EX-03-174 The rate was overwritten

**Withdrawn on 29 December 2026.** A reversal takes the rate of its original (rule 59), so the first Reverse is not refused.
EX-03-270 takes its place.

One USD buys 0.80 EUR from T−10 on. A bill to NORTH of EUR 80.00, without tax, is dated T−5 and posted. The rate of T−10 is overwritten with 0.90,
and there is no other. The bill is reversed. The accounts manager enters 0.80 for T−10 again, the bill is reversed, and the rate is set to 0.90.

**Answer.** Until the platform takes over the rate of the original, the first Reverse is refused, names 0.80 and T−5, and says how to go on. The
second is posted. The bill counts 100.00, its reversal −100.00, also after the rate is 0.90 again.

Rules 55, 59.

### EX-03-175 The unit of a credit that *Credit* makes

A pail of GLUE holds 2.5 kg. NORTH is billed 4 pails at 25.00, 100.00, and 2 US gallons of OIL at 20.00, which are 7.571 litres, 40.00. NORTH
brings back 3 kg of GLUE and 3 litres of OIL, without a replacement. *Credit* on the order. In another case *Credit* is pressed on the posted bill,
and then once more with *Price Only*.

**Answer.** 3 ÷ 2.5 = 1.2, so 1.2 pails at 25.00, 30.00. 3 ÷ 3.78541 does not come out exactly, so 3 litres, 40.00 × 3 ÷ 7.571 = 15.85. On the
bill the same draft; with *Price Only* a second one with both lines, *price only* and without an amount.

Rules 36, 57, 58.

### EX-03-176 A bill for one of two receipts

DESK is ordered from MILL, 10 at 100.00. 4 are received, then 6. *Bill* is pressed on the first receipt, then on the order. In another case it is
pressed with both receipts ticked, and nothing else before. Then 5 DESK are received from MILL without an order and without a unit cost, and MILL has
no price for DESK. *Bill* on that receipt; 95.00 is entered from the paper.

**Answer.** 4 for 400.00, then 6 for 600.00. In the other case 10 for 1,000.00. The last draft has 5 DESK without a price; with 95.00 it needs
*Accept difference*.

Rules 28, 69, 71.

### EX-03-177 Billed, not here, when paying

DESK is ordered from MILL, 10 at 100.00. Two bills are posted, first 4, then 6. 5 are received. *Pay* on both.

**Answer.** *Billed, not here* 5. The 5 that came are laid on the first bill, 4, and 1 on the second. The draft pays 1,000.00, and the answer names the
second bill with 5 DESK.

Rules 70, 74.

### EX-03-178 New terms on a reopened order

NORTH's order for 10 DESK at 180.00 has the terms 30 days and is confirmed and delivered. It is reopened, the terms are changed to 60 days and the price
to 170.00. *Bill* on its line. The order is closed without Confirm, and *Bill* is pressed again.

**Answer.** While the order is reopened, *Bill* passes it over and names it. Then 10 DESK at 180.00, 1,800.00, due T+60.

Rules 51, 54.

### EX-03-179 Accepted, and overtaken

DESK is ordered from MILL, 10 at 100.00, and received. Draft A bills 10 at 102.00, and Purchasing presses *Accept difference*. Draft B bills 10 at 100.00
and is posted. B is typed by hand. Then A is posted. In a second case A bills 11 at 100.00, one more than ordered, and that is accepted; B is the
same.

**Answer.** A is refused: accepted was a price that is 2.00 too high, and now 10 are too many as well. MILL is owed 1,000.00. After
*Accept difference* once more A is posted, 20 are billed and MILL is owed 2,020.00. In the second case 1 too many was accepted and it
is 11 now: refused as well.

Rule 71.

### EX-03-180 Whose terms a bill takes

NORTH has the terms 30 days. NORTH's order for 10 DESK at 180.00 has the terms 60 days and is delivered. 2 more DESK leave for NORTH with a stock
movement, reason sale. *Bill* on the order and on the movement. In another case a bill is typed by hand, with a line that names the order.

**Answer.** Two drafts: due T+60 for the order, T+30 for the movement. The bill typed by hand is due T+30.

Rules 51, 54.

### EX-03-181 Half a desk on a bill

A supplier's bill of MILL, typed by hand. A line of 2.5 DESK is saved, then one of 2 US gallons of OIL, then one of 1.2345 litres of OIL.

**Answer.** The first is refused when it is saved: a desk has no decimals. The second is saved with 7.571 litres. The third is refused when it is saved,
because in the base unit nothing is rounded.

Rules 2, 51.

### EX-03-182 What an import of open bills may touch

MILL has an *opening* draft INV-1 of 100.00 and an ordinary draft INV-7. PAINTCO has an ordinary draft INV-8. NORTH has an ordinary draft whose reference is
PO-5. An import for suppliers brings, dated T−30: MILL inv-1 120.00; MILL INV-7 50.00; MILL INV-8 60.00; MILL INV-9 70.00 and once more MILL INV-9 80.00;
PAINTCO INV-9 55.00;
MILL INV-10 90.00 without a date. An import for customers brings NORTH PO-5 40.00.

**Answer.** INV-1 is 120.00 now. INV-7 is refused, because the ordinary draft has it. INV-8 is a new *opening* draft of MILL: the other one is
PAINTCO's. Both rows of MILL with INV-9 are refused, and no draft is made: nobody
knows which amount is right. PAINTCO's INV-9 is a new *opening* draft. INV-10 is refused. PO-5 is a new *opening* draft of NORTH, and the ordinary one is
as it was.

Rule 60.

### EX-03-183 A credit for goods that were never kept

5 DESK are bought from MILL with a stock movement, without an order, at 100.00, and billed: 500.00. A credit *price only* of 40.00 is posted. The movement is
reversed. A credit *with quantity* 2 is entered; in another case *Credit* is pressed on the bill.

**Answer.** *Billed, not here* 5. The credit for 2 is 460.00 × 2 ÷ 5 = 184.00, and 3 stay billed with 276.00. *Credit* drafts 5 for 460.00.

Rules 57, 70, 72.

### EX-03-184 Freight that is on the goods already

PAINTCO bills "Freight", 100.00, without goods. A credit *price only* of 20.00 on that line is posted. An added cost entry takes the line and puts 80.00
on a receipt. The credit is reversed; then the cost entry is reversed, and the credit again.

**Answer.** The reversal of the credit is refused while the entry names the line. After the entry is reversed it is posted, not dated before that
reversal. A new entry then puts 100.00 on the receipt.

Rule 76.

### EX-03-185 Back to a tax rate that is not in use any more

NORTH's order has a line with the rate S20 and is confirmed. S20 is made inactive, the order is reopened, and the line is given S10 by mistake and
saved. S20 is chosen again. In another case the order is confirmed with S10 and reopened, and then S20 is chosen.

**Answer.** S20 is accepted: it is the rate of the last Confirm. In the other case it is refused, because S10 is that rate now and S20 is inactive.

Rules 31, 53.

### EX-03-186 Credits from the older and the newer bill

NORTH's order for 10 DESK is delivered. 6 are billed at 180.00; then the price of the line is changed to 170.00 and confirmed, and the other 4 are billed at
that. 3 come back without a replacement. *Credit* on the older bill, then on the order. In another case 8 come back; *Credit* on the newer bill, then on the
order.

**Answer.** 3 at 180.00, 540.00; then nothing is left and that draft is named. In the other case 4 at 170.00, 680.00; then 4 at 180.00 from the older bill,
720.00, because the first draft holds all that is billed on the newer one.

Rules 57, 58.

### EX-03-187 A quantity without a unit

NORTH's order for 5 pails of GLUE at 25.00, 2.5 kg each, is delivered. A bill is written by hand: its line names the order line and has the
quantity 5 and no unit. 2 pails come back without a replacement. A credit is written by hand: its line names the line of the bill and has
the quantity 2 and no unit.

**Answer.** 5 pails, 12.5 kg, 125.00. The credit: 2 pails, 5 kg, 50.00.

Rules 51, 57.

### EX-03-188 A set cost while there is a price

An order for 10 DESK without a price is received on T−10. On T−5 it is reopened and confirmed at 100.00. A *set cost* of 90.00 for the
receipt is posted, dated T−3; then one dated T−7.

**Answer.** The first is refused: on T−3 the order line has a price, and the message says to reopen the order, correct the price and
confirm. The second is posted: the receipt is worth 0.00 through T−8, 900.00 on T−7 and T−6, and 1,000.00 from T−5 on.

Rules 74, 75.

### EX-03-189 What is typed on a cost entry

10 DESK are received without an order at 100.00 and billed. A freight bill has a line of 100.00, and a credit *price only* of 20.00 names
it. A new cost entry is saved without a kind. Then an *added cost* names the freight line and the receipt: with a cost of 5.00 typed beside
the receipt; with the amount 100.00; with the amount 50.00; with no amount.

**Answer.** Not saved: nobody has chosen a kind. Refused, refused, refused. With no amount it is posted, and Post writes 80.00: the receipt
is worth 1,080.00.

Rules 74, 76.

### EX-03-190 Freight taken back in the next month

5 January: 10 DESK are received without an order at 100.00 and billed. 6 January: a freight bill of 50.00. 7 January: a cost entry adds it
to the receipt. January is closed. 3 February: the cost entry is reversed. February is closed, and both months are exported.

**Answer.** The reversal is an entry of its own, *added cost*, 50.00, with the share 50.00 and the status *reversal*.

| | January | February |
|---|---|---|
| *Added cost* in the month in figures | 50.00 | −50.00 |
| Stock at the end | 1,050.00 | 1,000.00 |
| Journal: stock | debit 1,050.00 | credit 50.00 |
| Journal: freight | credit 50.00 | debit 50.00 |
| Journal: cost of goods | credit 1,000.00 | |

Rules 76, 89, 91.

### EX-03-191 A return taken back after the average has moved

10 DESK are received at 10.00 on T−10, and 4 of them delivered to NORTH for an order on T−8. On T−6 6 are received at 20.00, and 2 of the 4
come back. On T−3 that return is reversed.

**Answer.** The delivery −40.00 and the return 20.00: on T−6 14 in stock, worth 200.00. From T−3 on the return is worth the average of T−6
without it, (60.00 + 120.00) ÷ 12 = 15.00 each: +10.00, dated T−3. Its reversal leaves at −30.00. Left 12, worth 180.00.

Rules 73, 77, 78, 79.

### EX-03-192 Freight that is billed before the goods are here

The carrier's bill for 50.00 is dated 30 January. The goods, 10 DESK without an order at 100.00, are received and billed on 3 February. A
cost entry dated 30 January adds the freight to the receipt. Then January and February are closed and exported.

**Answer.** The added cost is dated 3 February: stock is worth 0.00 on 31 January and 1,050.00 on 3 February. The journal of January has no
rows, and the freight account stands at 50.00. The journal of February: debit stock 1,050.00, credit freight 50.00 and cost of goods
1,000.00. Freight then stands at 0.00.

Rules 73, 76, 91.

### EX-03-193 A rate entered in the morning

As case 3 of EX-03-113. The rate of 0.80 from 1 February is entered at nine in the morning of 11 February, and nothing else is posted.

**Answer.** The first run after nine o'clock values the receipt at 5,000.00, *expected*, and HOLZ's DESK leave *Costs missing*. Nobody waits
for the run of the night, and closing October is not refused for them any more.

Rule 88, *Upgrading*.

### EX-03-194 A replacement and the limit

NORTH's limit is 1,500.00. Its order for 10 DESK at 100.00 is delivered and billed, and 4 come back: a. with a replacement wanted; b.
without one. Another order is confirmed, once for 500.00 and once, instead of that, for 500.01. In case b the same is tried with the first
order closed; and, again instead of that, the 4 are credited and an order for 900.00 is confirmed.

**Answer.** a. 1,000.00 owed + 400.00 open − 400.00 billed above what NORTH has = 1,000.00: 500.00 is confirmed, 500.01 refused. b. Nothing
is open, so nothing is taken off: 1,000.00, and the same two answers, whether the first order is closed or not. After the credit NORTH
counts with 600.00, and 900.00 is confirmed.

Rule 85.

### EX-03-195 A cent between the order and the bill

SOUTH's tax rate is 7.25 percent. Two issues with the reason sale hand SOUTH 1 SCREW each, at the sales price of 1.00. What counts for the
limit, before and after one bill for both? In another case SOUTH's order for 2 DESK at 5.00 is delivered and billed, and 1 comes back with a
replacement wanted. In a third SOUTH's order for 2 SCREW at 1.00 has 1 delivered and not billed, and 1 open.

**Answer.** Each movement is taxed by itself: 1.07 + 1.07 = 2.14. The bill has 2.00 + 0.15 = 2.15 (0.145), and then 2.15 counts. In the
other case 10.73 is owed (10.00 + 0.725); 5.36 is open (5.00 + 0.3625); 5.37 is taken off, half of the bill's tax with it (5.00 + 0.365):
10.72. In the third what is to bill and what is open are taxed apart: 1.07 + 1.07 = 2.14.

Rules 53, 57, 85.

### EX-03-196 Credit approved before there was tax

A draft order of NORTH for 10 DESK at 100.00 is from before the tax. NORTH's tax rate is 20 percent and its limit 500.00. *Approve credit*,
then Confirm. In a second case the price is changed to 110.00 in between. In a third the customer is changed to SOUTH in between, whose
limit is 500.00 too.

**Answer.** Approved are 1,200.00, tax included, and the order is confirmed with that total. In the second case refused: 1,320.00 is more.
In the third refused: the approval was for NORTH.

Rule 85, *Upgrading*.

### EX-03-197 A statement that is printed later

NORTH owes 500.00. Somebody of Accounts presses *Statement* at ten o'clock. At eleven a payment of 200.00 is posted. The statement is
printed at twelve. The accounts manager looks for it. 31 days later the one who asked looks for it.

**Answer.** The print says 500.00 and that it was worked out at ten o'clock. The accounts manager does not see it and presses *Statement*
for one of their own, which says 300.00. After 31 days it is gone.

Rule 84, *Who may do what*.

### EX-03-198 Almost at the limit

NORTH's limit is 1,000.00. It owes 999.99, and SOUTH owes EUR 400.00. *Credit Limits* and *Ageing* are opened. Then NORTH is billed 0.01
more.

**Answer.** *Used* is below 100 % for NORTH, and 100 % after the last bill. *Ageing* is one table with a sum of 999.99 in USD and one of
400.00 in EUR, and no sum of both.

Rules 83, 85.

### EX-03-199 Ageing by the due date of today

NORTH has bill A, 300.00, dated T−40 and due T−20, and bill B, 200.00, dated T−20 and due T+10. Stock and accounts are closed through T−10.
*Change due date* sets A to T+5. *Ageing* is opened for T−5, for T and for T+15.

**Answer.** The due date is changed, although A is dated in a closed period.

| Day | Not due | 1 to 30 days |
|---|---|---|
| T−5 | 500.00 | 0.00 |
| T | 500.00 | 0.00 |
| T+15 | 0.00 | 500.00 |

On T−5 A was 15 days overdue before the change. For T+15 the window says that this is so if nothing is paid.

Rules 54, 83, 86.

### EX-03-200 What is posted today does not hold up last month

10 DESK were received for an order on T−8 and are valued. Stock is closed through T−5. Today 2 of them are delivered, and before the next
run accounts are closed through T−5. In another case 5 OIL were received on T−7 as well, the first ever. That receipt was posted today, then
stock was closed through T−5, then the 2 DESK were delivered, and no run has come since.

**Answer.** Closed: the delivery is dated after T−5. In the other case refused: OIL was never valued. After the next run it is closed.

Rules 73, 88.

### EX-03-201 Two months are closed, and one is exported

Today is 5 April. 5 January: 10 DESK are received without an order at 100.00 and billed. 20 January: 4 are delivered to NORTH for an order.
10 February: 3 more. January, February and March are closed. Exports are made through 31 January, through 28 February, through 31 March, and
through 6 April.

**Answer.**

| Export through | Documents | Cost journal |
|---|---|---|
| 31 January | the supplier's bill of 1,000.00 | January: debit stock 600.00 and *delivered, not billed* 400.00, credit cost of goods 1,000.00 |
| 28 February | none | February: credit stock 300.00, debit *delivered, not billed* 300.00 |
| 31 March | none | March has no change and no rows; the answer says that the export is empty, and it keeps that it took March |
| 6 April | refused: it lies after today | |

NORTH is billed for nothing: cost of goods stands at 0.00 after both, and *delivered, not billed* at 400.00 after the first and at 700.00
after the second.

Rules 90, 91.

### EX-03-202 A credit and a reversal in the spreadsheets

Bills A, 100.00, and B, 90.00, of NORTH are dated in January and exported through 31 January. On 3 February A is reversed; on 4 February a
credit *price only* of 30.00 names a line of B. An export is made through 28 February.

**Answer.** Bills: two rows, the reversal of A with −100.00, and the credit with 30.00, which says that it is a credit.

Rules 90, 91.

### EX-03-203 A price reduction on goods without a cost

As EX-03-99, and a credit *price only* of 20.00 names the line of the bill before the cost is set.

**Answer.** Both lines say *cost missing* and have no margin, and the total says that it leaves out two. After *Set cost* to 90.00 the bill
has 360.00 and the credit −20.00, together 340.00.

Rules 75, 82.

### EX-03-204 The role table, third part

A count has found 2 DESK that have no cost. There is a purchase order with a price, and an export. For each attempt a separate user holds
only the named set.

| Who | Attempt | Answer |
|---|---|---|
| Accounts manager | open the count and its lines; make a new count; post a *set cost* for its line | yes; no; yes |
| Accounts | open the count; read under *Costs missing* that 2 DESK of that count have no cost | no; yes |
| Purchasing | read the price on the purchase order; read the average of DESK; press *Where and at Which Cost* | yes; no; no |
| Purchasing | press *Statement* on a supplier | no |
| Stock manager | read the average of DESK; press *Where and at Which Cost*; read a margin | yes; yes; no |
| Accounts | download a file of the export; take the export back | yes; no |
| Sales | read a file of the export or its rows | no |

**Answer.** As in the table.

*Who may do what*.

### EX-03-205 Two hundred lines of one supplier

MILL has brought 200 lines of 1 DESK at 10.00, dated T−9, and PAINTCO 50 lines of 1 DESK at 20.00, dated T−2, all without an order, and
nothing is billed. *Received, not billed* is opened for T−1, then for the same day with PAINTCO.

**Answer.** The total is 3,000.00, MILL 2,000.00 and PAINTCO 1,000.00; the 200 lines below are all MILL's, because they are older. With
PAINTCO: 1,000.00 and its 50 lines.

*Screens*, rule 89.

### EX-03-206 A currency that is kept

SOUTH is billed in JPY. A draft bill for NORTH in USD has one saved line, "Delivery", 1 at 30.00. Through the API its customer is
changed to SOUTH. Then the currency JPY is sent for it, and then EUR. In another case the only line of a new draft bill for
NORTH in USD is deleted, and EUR is chosen.

**Answer.** The bill is SOUTH's and stays USD 30.00. JPY is answered as saved, the answer shows USD, and nothing has changed. EUR is
refused. In the other case EUR is refused too, and the message says that a new bill is the way; that one can be in EUR.

Rule 94.

### EX-03-207 An opening bill that waits for its number

NORTH owes 700.00 from the old system. An *opening* bill is entered without *Reference* and saved, and Post is pressed. 2026-0815 is
entered, and Post is pressed again. A row of an import of what is open has no number.

**Answer.** The draft is saved. Post is refused and asks for the number, then NORTH owes 700.00. The row is refused.

Rule 60.

### EX-03-208 Another customer, another address

NORTH's billing address is 1 North Street, SOUTH's is 2 South Road. On a draft bill for NORTH "Gate 4" is typed over the address, and the
note is changed. Then the customer is changed to SOUTH. In another case "Gate 9" is entered in the same save as SOUTH.

**Answer.** "Gate 4" stays when the note is changed. With SOUTH the address is SOUTH's, 2 South Road. In the other case it is "Gate 9".

*Documents*.

### EX-03-209 The role table, fourth part

A set of the customer's own, *Groups*, opens item groups for editing and names no field. Another, *Holds*, opens customers and names *on
hold* as editable. NORTH is on hold. For each attempt a separate user holds only what is named.

| Who | Attempt | Answer |
|---|---|---|
| Whoever administers the installation, with no position | write the account for sales of an item group; write the account for stock in Settings; take NORTH's hold off; change NORTH's credit limit | yes; yes; no; no |
| Stock clerk | read the account for sales of an item group; write it; take NORTH's hold off | yes; no; no |
| Stock clerk, with *Groups* | write the account for sales of an item group | yes |
| Master data, with *Groups* | write the account for sales of an item group | no |
| Stock clerk, with *Holds* | take NORTH's hold off | yes |
| *Holds* alone | take NORTH's hold off | no |

**Answer.** As in the table.

*Who may do what*.

### EX-03-210 Billed for what will not come

DESK is ordered from MILL, 100 at 11.80, and 60 are received. The order is closed. MILL bills 100 at 11.80; in a second case 60. In a third
the order is not closed, and MILL bills 100. In a fourth the bill for 100 was posted before the order is closed.

**Answer.** 60 came and nothing is still to come: the bill for 100 needs *Accept difference*, 40 too many. Accepted and posted, MILL is owed
1,180.00, and 40 are *billed, not here*, 472.00. The bill for 60 needs nobody: 708.00. In the third case 60 came and 40 are still to come:
it needs nobody. In the fourth the order is closed, the bill stays, and 40 are *billed, not here*.

Rules 70, 71.

### EX-03-211 Billed for what went back

DESK is ordered from MILL, 100 at 11.80, and received. 2 are sent back without a replacement. A bill for 98 is posted, then one for 1. In a
second case a replacement is wanted, nothing is billed yet, and MILL bills 100. In a third 100 were billed before the 2 went back. In a
fourth DESK may exceed its order by 10 percent, nothing has come yet and MILL bills 105; then 105 are received, and the bill is posted after
them.

**Answer.** The bill for 98 needs nobody: 1,156.40. The one for 1 needs *Accept difference*: 99 against 98. In the second case 98 are here
and 2 are still to come: nobody is needed. In the third the bill stays, and 2 are *billed, not here*. In the fourth the bill needs *Accept
difference* while nothing has come, 105 against 100, and nobody once 105 are here.

Rules 35, 70, 71.

### EX-03-212 How far an order is billed

DESK is ordered from MILL, 100 at 11.80, and 60 are received. They are billed, the order is closed, and it is reopened. In a second case
NORTH orders 10 DESK at 180.00; 10 are delivered and billed, 2 come back without a replacement, and they are credited. In a third 100 DESK
are ordered from MILL, and the order is closed with nothing received and nothing billed.

**Answer.** *Nothing*; after the bill, with 40 still to come, *partly*; closed: *all*; reopened: *partly*. In the second case *all* after
the bill and ever after: 10 against 8, then 8 against 8. In the third *nothing*, because nothing is billed.

*Documents*.

### EX-03-213 A number that is alike

FR-9001 of MILL is posted, 590.00. A second bill of MILL for 590.00 has the number FR9001, a third FR-9010. PAINTCO has an FR 9001. A credit
of MILL has the number FR9001. In another case FR-9001 was reversed. In one more the second bill has the number FR-9001 itself, and *Another
paper* is ticked.

**Answer.** Post refuses the second and names FR-9001 with its date and 590.00. *Another paper* is ticked and the number changed to FR/9001:
the tick is gone, and Post refuses again. Ticked once more it is posted. The third, PAINTCO's and the credit are posted: a credit is
compared with credits. In the other case the second is posted. In the last it is refused: the tick does not let the same number through.

Rule 69.

### EX-03-214 An approval that is used up

NORTH has the limit 100.00. An order for 5 DESK at 100.00 is approved, confirmed, delivered and billed. It is reopened, the price of the
line is set to 0.01, and a line of 4 more DESK at 120.00 is added. Confirm. *Approve credit*, Confirm. In a second case only the price is
changed, to 90.00. In a third 2 of the 5 were delivered and billed, and only a date is changed.

**Answer.** The order's total is 0.05 + 480.00 = 480.05. For the approval the 5 billed desks count at 100.00: 500.00 + 480.00 = 980.00,
above the 500.00 that were approved. Refused: NORTH owes 500.00, and 480.00 are open. Approved for 980.00, it is confirmed. In the second
case 500.00 count and it is confirmed. In the third 500.00 as before: confirmed.

Rule 85.

### EX-03-215 An approval taken back

NORTH has the limit 100.00 and is on hold. An order for 5 DESK at 100.00 is refused. It is approved and confirmed, and 2 are delivered.
*Take Approval Back*. The other 3 are to be delivered. The hold is taken off, and they are delivered. The order is reopened and confirmed.

**Answer.** The first refusal names NORTH and the hold, and neither 500.00 nor the limit. After *Take Approval Back* the delivery of 3 is
refused for the hold. Without the hold it is posted, because a delivery asks nothing about the limit. The last Confirm is refused for the
limit: 500.00 are *to bill*, and nobody approves them any more.

Rule 85.

### EX-03-216 Paid on the day of the bill

NORTH is billed 300.00 on T−3 and pays 300.00 the same day. On T−2 it is billed 200.00, is given a credit of 50.00, and pays 400.00. NORTH
has the limit 1,000.00. A statement from T−3 to T, and *Credit Limits*. In a second case NORTH owes 300.00 on one bill; on T 10.00 of it are
written off, and the write-off is undone. In a third NORTH owes 300.00 and pays 100.00 and then 50.00 on T, and the payment of 100.00 is
reversed on T. In a fourth a bill of 300.00 is of T−5, 10.00 of it were written off on T−2, and the bill is reversed on T. In a fifth it is
as in the fourth, but the 10.00 are written off on T as well, before the reversal. In a sixth a bill of 300.00 is of T−5 and a credit of
50.00 on it of T−3; on T the credit is reversed and then the bill.

**Answer.** Balance after each: bill 300.00, payment 0.00; bill 200.00, credit 150.00, payment −250.00. *Credit Limits* shows −250.00 of
1,000.00, *used* 0 %. In the second case 290.00 after the write-off, 300.00 after the Undo. In the third 200.00, 150.00, and 250.00 after
the reversal, which stands last. In the fourth 290.00 on T−2; on T 300.00 after the Undo, which the reversal makes, and 0.00 after the
reversal. In the fifth, all on T, 290.00, 300.00, 0.00. In the sixth 250.00 on T−3; on T 300.00 and then 0.00.

Rules 84, 85, *Screens*.

### EX-03-217 The role table, fifth part

A statement of NORTH was stored by Accounts. Stock is reserved for NORTH, who is on hold. A set of the customer's own, *Orders*, reads
orders and customers and sees neither credit nor what customers owe.

**Answer.** As in the table.

| Who | Attempt | Answer |
|---|---|---|
| Another person of Accounts | open the stored statement | no |
| Whoever administers the installation, with no position | open it; press *Statement* | yes; no |
| Sales; Accounts | *Take Approval Back* on an approved order | no; no |
| Accounts manager | the same | yes |
| Employee, with *Orders* | open the Sales overview | yes, without the list of stock reserved for customers on hold and without an error |

*Who may do what*, *Screens*.

### EX-03-218 The currency comes from the server

`OS_LOCALIZATION_CURRENCY` is USD and nothing is chosen in the settings. 10 DESK are received from MILL without an order at 14.00, and the
costing job runs.

**Answer.** DESK costs 14.00.

Rule 93.

### EX-03-219 Ordered in gallons, billed in litres

NORTH has the limit 100.00. An order for 1,000 US gallons of OIL at 7.00 is approved and confirmed. 2,000 litres are delivered, and a bill is
posted for them in litres, at the price that *Bill* gives. The order is reopened, the price of the line is set to 2.00, and a line of 50 DESK
at 100.00 is added. Confirm. In a second case only a date is changed.

**Answer.** Billed at 7.00 ÷ 3.78541 = 1.84921 a litre: 3,698.42. At 2.00 a gallon *Bill* would give 0.52834, which is lower, so the 2,000
litres count at 1.84921. The rest is 3,785.41 − 2,000 = 1,785.41 litres, 471.65565 gallons at 2.00, 943.31129. The line counts as
3,698.42 + 943.31129 = 4,641.73, and with the desks 9,641.73, above the 7,000.00 that were approved: refused. In the second case *Bill* would
give 1.84921 as before, so the line counts as the order has it, 7,000.00: confirmed.

Rules 51, 85.

### EX-03-220 Half a cent is rounded once

NORTH has the limit 0.10. An order for 2 SCREW at 0.117 is approved and confirmed, and 1 is delivered and billed. The order is reopened, the
price is set to 0.115, and it is confirmed.

**Answer.** Approved: 0.234, 0.23. Billed: 0.12. For the approval the billed one counts at 0.117 and the other at 0.115, together 0.232,
rounded once 0.23, not above what was approved: confirmed.

Rule 85.

## From the acceptance

Worked out for the acceptance of parts 3A and 3B before a test, the code or these examples were read, see [acceptance.md](acceptance.md). They stand here with one
step put right: in the second step of EX-03-222 the cent too much stands on the other bill, because the second bill has no room for it beside what is written off.
[What was written first](acceptance/new-examples.md) is kept. Dates in EX-03-226 are those of 2026, seen from the end of that December.

### EX-03-221 A bill with two rates is credited until nothing is left of one line

7 DESK at 213.45 less 3.5 % and 11 STOOL at 37.77, both with 8.875 % tax, and 3 LAMP at 59.99 with 4 %. All delivered, *Bill*, posted.

| | What | Answer |
|---|---|---|
| 1 | The bill | 1,441.85 + 415.47 + 179.97 = 2,037.29. Tax 164.84 (of 1,857.32) and 7.20. Total 2,209.33 |
| 2 | 2 DESK come back, not to be replaced. *Credit*, posted | 411.96, tax 36.56 (of the 127.97 that belong to the desks), together 448.52. Open 1,760.81 |
| 3 | *Credit* on the bill with *Price Only*, 100.00 for the desks | tax 8.88, together 108.88. Open 1,651.93 |
| 4 | the other 5 come back. *Credit*, posted | 929.89, tax 82.53, together 1,012.42. Open 639.51 = 415.47 + 36.87 + 179.97 + 7.20 |
| 5 | *Credit* once more on the order | nothing to credit |

Rules 53, 57, 58.

### EX-03-222 A payment with a credit and a discount comes back

A customer owes 412.35 (due T − 20), 1,268.90 (due T − 5) and 77.77 (due T + 10), and has a goodwill credit of 93.15. They pay 1,500.00. Lines in this order: 1,250.00 for the
second bill and 18.90 written off as *early payment discount*; 343.15 for the first bill; 93.15 of the credit.

| | What | Answer |
|---|---|---|
| 1 | Post | second bill 0.00, first 69.20, third 77.77, credit 0.00, nothing left of the payment. The credit went to the second bill: 93.15 of it, and 1,156.85 of the payment. Owed 146.97 |
| 2 | The same with 343.16 for the first bill | refused, the lines come to 1,500.01 |
| 3 | Reverse the payment | 412.35, 1,268.90, 77.77 and −93.15 are open again. Owed 1,665.87 |
| 4 | Statement | bills 1,759.02, credit −93.15, payment −1,500.00, written off −18.90, the last two once more with the other sign. End 1,665.87 |

(2 is tried before 1.)

Rules 57, 62 to 64, 68, 84.

### EX-03-223 A deposit for a bill, a part of a bill, and back

9 DESK at 155.55 with 7 % tax: 1,399.95 + 98.00 = 1,497.95. Deposit 40 %: 599.18. The customer pays 700.00: 599.18 for the order, the rest without a word.

| | What | Answer |
|---|---|---|
| 1 | 3 are delivered and billed | 466.65 + 32.67 = 499.32, open 0.00. Deposit left 99.86. The 100.82 without a word are not touched |
| 2 | 4 are delivered and billed, with freight 35.00 without tax | 622.20 + 43.55 + 35.00 = 700.75. The deposit goes in, open 600.89 |
| 3 | the order is closed, the second bill reversed | deposit −99.86 is open again and stands under *Deposits to Give Back* |
| 4 | 200.68 are paid back, for the deposit and for the 100.82 | nothing is open |

Rules 53, 59, 61 to 63, 67.

### EX-03-224 A paper in euros, three cents off, and too many

One USD buys 0.92 EUR. A supplier who bills in EUR: 40 PANEL at 12.345 less 2 %, tax 19 %. 25 are received.

| | What | Answer |
|---|---|---|
| 1 | *Bill* | 25, 302.45 + 57.47 = 359.92 |
| 2 | The paper has 30 and 431.93. The quantity is changed | 362.94 + 68.96 = 431.90. Post is refused, the paper has 431.93 |
| 3 | The amount of the line is typed as 362.97 | tax 68.96, together 431.93. Posted, nobody has to accept. 469.49 USD. 5 *billed, not here* |
| 4 | A second paper: 12, 145.18 + 27.58 = 172.76 | refused, 42 of 40. After *Accept Difference* by Purchasing it is posted. 17 *billed, not here* |
| 5 | 3 go back, no replacement. The order is closed. *Credit* | 20: 12 from the second bill, 145.18, and 8 from the first, 96.79. Tax 27.58 and 18.39. Together 287.94 |
| 6 | Posted | owed 316.75 EUR = 431.93 + 172.76 − 287.94. Billed 22, nothing *billed, not here* |

Rules 55, 57, 69 to 72.

### EX-03-225 To the cent of the limit

A customer has a limit of 5,000.00. One USD buys 0.92 EUR. They have an *opening* bill of 1,234.56 and one of 500.00 EUR (543.48), a confirmed order of 8 DESK at 210.00 with 7 % tax, of which 3 are
delivered and not billed (674.10) and 5 are open (1,123.50), and a deposit of 300.00 for it. Together 3,275.64.

| | What | Answer |
|---|---|---|
| 1 | Confirm a second order of 1 CABINET at 1,724.37 | refused: 5,000.01 |
| 2 | The price is lowered to 1,724.36 | confirmed: 5,000.00 is not above |
| 3 | *Credit Limits* | used 5,000.00, 100 % |
| 4 | The 3 are billed | still 5,000.00; the deposit is used by the bill |

Rule 85.

### EX-03-226 What was open at the end of November

Terms: 45 days from the end of the month. Bills without goods: F1 of 14 October 2026, 318.42; F2 of 31 August, 904.10; F3 of 1 September, 65.05, with 3 September typed as its due date. On 20 November the customer
pays 500.00 for F2.

| | What | Answer |
|---|---|---|
| 1 | Due | F1 15 December, F2 15 October, F3 3 September |
| 2 | *Ageing* on 30 November | not due 318.42; 31 to 60 days 404.10 (46 days); 61 to 90 days 65.05 (88 days). Together 787.57 |
| 3 | The match is undone today. *Ageing* on 30 November | as before |
| 4 | *Ageing* today (26 or 27 December) | 1 to 30: 318.42. 61 to 90: 904.10. More: 65.05. Not used yet −500.00. Together 787.57 |

Rules 54, 65, 66, 83.

### EX-03-227 What is set off first

Open: bills 250.50 (due T + 5) and 130.25 (due T − 3); a credit 61.10 of T − 1; 90.00 of T − 2 paid without a word; a deposit of 200.00, paid T − 4 for a confirmed order. All five are ticked, *Match*.

| | What | Answer |
|---|---|---|
| 1 | *Match* | 130.25 takes 90.00 and 40.25 of the credit. 250.50 takes 20.85 of the credit and 200.00 of the deposit: 29.65 stay open |
| 2 | Accounts writes off 4.65 of it as *small difference* | refused |
| 3 | the accounts manager does | 25.00 open |
| 4 | Accounts undoes the match with the deposit | 225.00 and −200.00 open |
| 5 | Accounts undoes the write-off | refused |

Rules 64 to 66.

### EX-03-228 Two bills and a credit in one payment, from a euro account

A supplier has bills of 640.20 and 215.15 and gave a credit of 96.35. Of the second bill nothing has come yet. All three are ticked, *Pay* from an account in EUR.

| | What | Answer |
|---|---|---|
| 1 | *Pay* | one draft of 759.00 USD with three lines. The answer names the goods of the second bill as not here |
| 2 | Post | refused, the amount in EUR is missing |
| 3 | with 698.28 EUR | posted, nothing is owed |
| 4 | A customer billed in JPY (one USD buys 151.37): 3 VASE at 1,234.5 less 7.5 %, tax 8 % | 3,426 + 274 = 3,700 JPY, 24.44 USD |
| 5 | An *opening* bill of 100.5 JPY for them | refused |

Rules 27, 55, 60, 62, 63, 70.

### EX-03-229 Two deliveries, a promise withdrawn

12 DESK at 48.25. 5 are delivered on T − 6 and 7 on T − 2.

| | What | Answer |
|---|---|---|
| 1 | *Bill*, 12, dated T − 4 | refused: 5 had been delivered by then |
| 2 | the same with 5, dated T − 4; then *Bill* again, dated T − 2 | 241.25, and 7 for 337.75 |
| 3 | 4 come back on T − 1, to be replaced. *Credit* | nothing to credit |
| 4 | The order is closed. *Credit* | 4 from the second bill, 193.00 |
| 5 | dated T − 2 | refused, they came back on T − 1. Dated T − 1 it is posted. Owed 386.00 |
| 6 | Reverse the second bill | refused, it has a credit |
| 7 | Reverse the credit, then the second bill | both possible. Billed 5, owed 241.25 |

Rules 52, 58, 59.

### EX-03-230 Seventeen people take the last of one bill

A bill of 1,000.00. Seventeen people each have a draft payment of 75.00 for it and post at the same moment.

**Answer.** Thirteen are posted, four refused. 25.00 are open. The payments posted have nothing left over.

Rule 63, *How it is posted*.

### EX-03-231 A payment above the amount

*Approve payments above* is 10,000.00 USD. One USD buys 0.92 EUR, and there is no rate for GBP. Accounts enters and posts, each as a draft of
its own. Every payment that takes money out settles what is open, for
its whole amount.

| | What | Answer |
|---|---|---|
| 1 | 10,000.00 USD to a supplier | posted |
| 2 | 10,000.01 USD to a supplier | refused: above 10,000.00, the accounts manager approves |
| 3 | 9,200.00 EUR to a supplier | posted, it is 10,000.00 |
| 4 | 9,200.01 EUR to a supplier | refused, it is 10,000.01 |
| 5 | 5.00 GBP paid back to a customer | refused, there is no rate |
| 6 | 12,000.00 USD paid back to a customer | refused |
| 7 | 50,000.00 USD received from a customer | posted |
| 8 | twice 6,000.00 USD to one supplier on one day | both posted |
| 9 | The amount in Settings is emptied. The drafts of 2, 4, 5 and 6 | all posted |

Rule 95.

### EX-03-232 In advance, and more than the order

*Approve payments above* is 10,000.00. Two purchase orders of 10 CHAIR at 59.00 with 10 % tax are confirmed, 649.00 each. Of the second, 4 are
received and billed, 259.60, and the bill is open.

| | What | Answer |
|---|---|---|
| 1 | 649.00 for the first order | posted |
| 2 | 0.01 more for the first order | refused, nothing is left to pay in advance |
| 3 | 389.41 for the second order | refused: 6 × 59.00 with tax are 389.40 |
| 4 | 649.00: the bill 259.60, the second order 389.40 | posted |
| 5 | 200.00 to the supplier, without a line | refused, it is money in advance that names no bill and no order |
| 6 | A third order like the first is billed in full, nothing has come. 0.01 for it | refused: 649.00 are open, and as much is billed and not here |
| 7 | The amount in Settings is emptied. The drafts of 2, 5 and 6 | posted |

Rules 62, 63, 70, 95.

### EX-03-233 A bill for something else than goods

*Approve bills without goods above* is 1,000.00. All in USD, and on each the total of the paper agrees.

| | What | Answer |
|---|---|---|
| 1 | Freight 909.09, tax 10 % | posted, 1,000.00 |
| 2 | Freight 910.00, tax 10 % | refused, 1,001.00 |
| 3 | The accounts manager approves it. It is changed to 909.50 | posted, 1,000.45: the approval was for 1,001.00 |
| 4 | Another of 910.00 is approved, changed to 920.00 and then to 909.50 | refused, 1,000.45: at 1,012.00 the approval was taken off |
| 5 | Goods of an order 5,000.00 as ordered, freight 100.00, no tax | posted |
| 6 | Rent 2,000.00, and −1,200.00 for a month that was paid twice, no tax | posted, 800.00 |
| 7 | A supplier's credit for rent, 2,000.00 | posted |
| 8 | *Opening*, 8,000.00, by the accounts manager | posted |

Rules 51, 60, 69, 95.

### EX-03-234 What an approval is for

*Approve payments above* is 10,000.00. A draft of 12,000.00 to Board Mill for a bill of 12,000.00.

| | What | Answer |
|---|---|---|
| 1 | Accounts presses *Approve* | refused, and nobody has approved |
| 2 | The accounts manager, who entered the draft, presses *Approve* | approved, with their name and 12,000.00 |
| 3 | Copy | the copy needs an approval |
| 4 | The amount is 11,000.00, that of the line too | still approved |
| 5 | The amount is 12,000.01 | needs an approval. Back to 12,000.00 it still needs one |
| 6 | Approved again. A line of 500.00 for an order of Board Mill is added, that of the bill is 11,500.00 | needs an approval |
| 7 | Approved again, *Take Approval Back*, Post | refused |
| 8 | Approved again, Post by Accounts | posted, and says who approved |
| 9 | *Approve* on a draft of 100.00 for a bill of 100.00 | it needs none, nothing is written |
| 10 | A draft of 12,000.00 for the same kind of bill is approved. The amount of its line is lowered to 11,000.00 | Post is refused: 1,000.00 are left over now, and none were when it was approved |
| 11 | Its amount is lowered to 11,000.00 too | posted, with the approval of row 10: nothing is left over |
| 12 | A draft of 100.00 for a bill of 100.00, with a credit of 50.00 used on it | needs an approval: 50.00 are left over |

Rule 95.

### EX-03-235 One of the ticked has nothing open

A customer has a bill of 50.00 and a credit of 30.00, both open, and a bill of 100.00 that is paid. All three are ticked, *Match*. Then the
first two only.

**Answer.** The first time it is refused and names the paid bill, and nothing is matched. The second time 20.00 stay open on the bill.

Rule 65.

### EX-03-236 A price smaller than five decimals can say

300,000 gallons of INK, whose base unit is the litre, are ordered at 0.00002 a gallon and received. One gallon is 3.78541 litres. The supplier
bills 1,000,000 litres.

| | What | Answer |
|---|---|---|
| 1 | at 0.00001 a litre | posted, 10.00. The order's price is 0.0000053 a litre, *Bill* would give 0.00001 |
| 2 | at 0.00002 a litre | refused, needs *Accept difference*: 0.00001 more than *Bill* would give |

Rules 51, 71.

### EX-03-237 Who undoes the match of a payment

*Approve payments above* is 10,000.00. All in USD. Every bill and credit is posted and open for its whole amount before it is paid.

| | What | Answer |
|---|---|---|
| 1 | Accounts pays a supplier's bill of 9,000.00 | posted, nothing is open |
| 2 | Accounts undoes the match | refused: the accounts manager does that. The bill stays paid |
| 3 | The accounts manager undoes it | 9,000.00 are open on the bill and −9,000.00 on the payment |
| 4 | Accounts matches the two with *Match*, and undoes that match | nothing is open; the Undo is refused |
| 5 | Accounts pays back a customer's credit of 9,000.00 and undoes the match of the credit with the payment | posted, then refused. Nothing is open |
| 6 | Accounts enters 9,000.00 received for a bill to a customer and undoes the match | posted, then undone: 9,000.00 are open on the bill and −9,000.00 on the payment |
| 7 | A purchase order of 10 CHAIR at 59.00 with 10 % tax, 649.00, is confirmed, and Accounts pays 649.00 for it. All 10 are received and billed, 649.00, and the bill uses the deposit (rule 67). Accounts undoes that match | the payment is posted. The Undo is refused, and nothing is open |
| 8 | A supplier's bill of 1,000.00 is paid with 995.00, and 5.00 are written off on the line as *bank charge*. Accounts undoes the write-off | 5.00 are open on the bill |
| 9 | A supplier's bill of 500.00 and a credit of 120.00 from the same supplier. Accounts pays 380.00, with a line for each. Accounts undoes the match of the bill with the credit, then that of the bill with the payment | posted, nothing is open. The first is undone: 120.00 are open on the bill and −120.00 on the credit. The second is refused |
| 10 | The amount in Settings is emptied. Accounts undoes the match of row 4 | undone: 9,000.00 are open on the bill and −9,000.00 on the payment |
| 11 | The amount in Settings is 0.00. Accounts undoes the match of row 5 | refused: zero is filled in too |

Rules 62 to 67, 95.

### EX-03-238 Who writes off money that a payment took out

*Approve payments above* is 10,000.00. All in USD. Every write-off has the reason *bank charge*. Every bill and credit is posted and open for its whole amount before it is paid or ticked.

| | What | Answer |
|---|---|---|
| 1 | A purchase order of 10 CHAIR at 59.00 with 10 % tax, 649.00, is confirmed, and Accounts pays 649.00 for it | posted: −649.00 are open on the deposit |
| 2 | All 10 are received and billed, 649.00, with *use deposits* switched off, and Accounts pays the bill in full | posted: nothing is open on the bill, −649.00 on the deposit |
| 3 | Accounts writes off the 649.00 with *Write off* | refused: the accounts manager does that. −649.00 stay open |
| 4 | A bill of 700.00 from the same supplier. Accounts ticks it and the deposit, *Write off* | refused in the same way, and nothing is written off: 700.00 stay open on the bill, −649.00 on the deposit |
| 5 | Accounts pays 100.00, with a line of 700.00 for that bill and a line that uses 600.00 of the deposit and writes off its other 49.00 | Post is refused for the same reason: 700.00 stay open on the bill, −649.00 on the deposit |
| 6 | The accounts manager writes off the 649.00 | nothing is open on the deposit |
| 7 | Accounts undoes that write-off | undone, by its reason: −649.00 are open on the deposit |
| 8 | The supplier sends 634.00 of the deposit back. Accounts enters 634.00 received back, with a line of 634.00 for the deposit that writes off its other 15.00 | Post is refused: the money comes in, but the write-off is on the deposit. −649.00 stay open |
| 9 | The accounts manager posts the draft of row 8 | posted: nothing is open on the deposit or on the payment |
| 10 | Accounts pays a supplier's bill of 1,000.00 with 995.00 and writes off 5.00 on its line | posted, nothing is open: the write-off is on the bill |
| 11 | The accounts manager approves a draft of 500.00 to a supplier that has no line, and Accounts posts it. Accounts writes off the 500.00 | posted: −500.00 are open on the payment. The write-off is refused, −500.00 stay open |
| 12 | A customer has a credit of 100.00. The accounts manager approves a draft of 105.00 paid back to them, with a line of 100.00 for the credit, and Accounts posts it. Accounts writes off the 5.00 that are open on the payment | posted: nothing is open on the credit, 5.00 on the payment. The write-off is refused: this payment took money out |
| 13 | A customer pays 5.00 too much for a bill. Accounts writes off the 5.00 on the payment | written off, nothing is open: the money came in |
| 14 | The amount in Settings is 0.00. Accounts writes off the 500.00 of row 11 | refused: zero is filled in too |
| 15 | The amount in Settings is emptied. Accounts writes off the 500.00 of row 11 | nothing is open on that payment |

Rules 62 to 64, 66, 67, 95.

### EX-03-239 An approval, and another payment for the same order after it

*Approve payments above* is 10,000.00. All in USD, no tax, one supplier. Every order is confirmed, and nothing of it
has come, is billed or is paid before the row that says so: A is 12,000.00, B 5,000.00, C 11,000.00, D 8,000.00, E 2,000.00, F 11,000.00 and
G 12,000.00. Every payment is a draft of its own, with one line for its whole amount where the row names no other.

| | What | Answer |
|---|---|---|
| 1 | The accounts manager approves 12,000.00 for order A | approved: the line is above what is left by 0.00 |
| 2 | Accounts posts 9,000.00 for order A | posted, no approval needed |
| 3 | Accounts posts the draft of row 1 | refused: 3,000.00 are left on order A, so the line is above by 9,000.00, and by 0.00 when it was approved |
| 4 | The accounts manager reverses the payment of row 2. Accounts posts the draft of row 1 | posted, with the approval of row 1 |
| 5 | The accounts manager approves 5,500.00 for order B | approved: above by 500.00 |
| 6 | Accounts posts 1,000.00 for order B, then the draft of row 5 | posted, then refused: above by 1,500.00 now, and by 500.00 when it was approved |
| 7 | The accounts manager presses *Approve* on the draft of row 5 again, and Accounts posts it | posted: 6,500.00 are paid on order B |
| 8 | The accounts manager approves 11,000.00 for order C. Half of C comes and is billed, 5,500.00. Accounts posts the draft | refused: 5,500.00 are left on order C, so the line is above by 5,500.00, and by 0.00 when it was approved |
| 9 | Accounts lowers the line for order C to 5,500.00, adds a line of 5,500.00 for the bill, and posts | posted, with the approval of row 8 |
| 10 | The accounts manager approves 6,500.00 with two lines, 4,000.00 for order D and 2,500.00 for order E | approved: above by 0.00 on D and by 500.00 on E |
| 11 | Accounts lowers the line for order E to 2,000.00 and the amount to 6,000.00, posts another 4,300.00 for order D, then the draft of row 10 | posted, then refused: 3,700.00 are left on order D, so its line is above by 300.00. The 500.00 of E do not cover it |
| 12 | The accounts manager approves 11,000.00 for order F. Purchasing closes the order. Accounts posts the draft | refused: nothing is left on order F, so the line is above by 11,000.00, and by 0.00 when it was approved |
| 13 | A draft of 12,000.00 for order G waits. Accounts posts another 9,000.00 for G, then the accounts manager presses *Approve* on the draft | posted, then approved: the answer says 12,000.00, that 3,000.00 are left on order G, and that the line is above by 9,000.00 |

Rules 62, 63, 68, 69, 95.

### EX-03-240 Closed through a day in between

All in company currency, and NORTH is billed for nothing. 5 January: 10 DESK received for an order at 100.00. 9: MILL bills all 10 at 100.00. 12: 4 delivered. 25: 2 delivered. 9 February: 1
delivered. January and February are closed and exported, each month before the next is closed. Then accounts and stock are opened again to 15 January. Before
each closing below, stock is closed through the same day, and each export is made through the day that was just closed. Each row goes on from the one before.

| | What | The journals of the export |
|---|---|---|
| 1 | January, then February, as above | 31 January: debit stock 400.00 and *delivered, not billed* 600.00, credit cost of goods 1,000.00. 28 February: credit stock 100.00, debit *delivered, not billed* 100.00 |
| 2 | Nothing is changed. Closed through 20 January and exported | 20 January: debit stock 600.00 and *delivered, not billed* 400.00, credit cost of goods 1,000.00. 31 January: the opposite |
| 3 | Closed through 31 January and exported | no rows |
| 4 | Closed through 10 February and exported | 10 February: credit stock 100.00, debit *delivered, not billed* 100.00. 28 February: the opposite |
| 5 | Closed through 28 February and exported | no rows |
| 6 | Accounts and stock are opened again to 15 January, 1 DESK is scrapped on 18 January. Closed through 20 January and exported | 20 January: credit stock 100.00, debit scrap 100.00, and nothing for a later day: 20 January had a journal |
| 7 | Closed through 31 January, 10 February and 28 February, each exported before the next | no rows |

After each of rows 2 to 5, the journals exported so far come to stock of 600.00 on 20 January, 400.00 on 31 January and 300.00 on 28 February, and from row 4
on to 300.00 on 10 February. After row 6 and after row 7 they come to 500.00, 300.00, 200.00 on 10 February and 200.00 on 28 February.

In another case everything is the same through the reopening, and 1 DESK is scrapped on 18 January before stock and accounts are closed through 20 January:

| | What | The journals of the export |
|---|---|---|
| 2 | Closed through 20 January and exported | 20 January: debit stock 500.00, scrap 100.00 and *delivered, not billed* 400.00, credit cost of goods 1,000.00. 31 January: the opposite |
| 3 | Closed through 28 February | refused: 31 January had a journal and is open, and is closed first |
| 4 | Closed through 31 January and exported | 31 January: credit stock 100.00, debit scrap 100.00 |
| 5 | Closed through 28 February and exported | no rows |

After row 2 the stock is 500.00 on 20 January, still 400.00 on 31 January and 300.00 on 28 February; after row 4 it is 300.00 on 31 January and 200.00 on 28
February.

In a third case the same scrap is there, accounts are closed through 20 January and then through 31 January, and one export is made for both. 20 January:
debit stock 500.00, scrap 100.00 and *delivered, not billed* 400.00, credit cost of goods 1,000.00. 31 January, for the closing through 20 January: the
opposite. 31 January, for its own closing: credit stock 100.00, debit scrap 100.00. The export is taken back and made again: the same rows.

In a fourth case January and February are closed in one step and exported. 28 February: debit stock 300.00 and *delivered, not billed* 700.00, credit cost of
goods 1,000.00. Opened again to 15 January, nothing is changed, closed through 20 January and exported. 20 January: debit stock 600.00 and *delivered, not billed*
400.00, credit cost of goods 1,000.00. 28 February: the opposite.

Rules 73, 87, 89, 91.

### EX-03-241 Which way a write-off goes

All in USD, each written off as *bank charge* and exported.

| | What | The amount in the export |
|---|---|---|
| 1 | 5.00 that are open on a customer's bill | 5.00 |
| 2 | 5.00 that a customer paid too much, open on the payment | −5.00 |
| 3 | 5.00 of a customer's credit of 30.00 | −5.00, while the credit itself stands with 30.00 |
| 4 | 60.00 of an *opening* item of +60.00 of a customer | 60.00 |
| 5 | 40.00 of an *opening* item of −40.00 of the same customer | −40.00 |
| 6 | 5.00 that are open on a supplier's bill | 5.00 |
| 7 | 49.00 of a deposit that was paid to a supplier | −49.00 |
| 8 | The write-off of row 1 is undone in the next month | −5.00, marked as an Undo |
| 9 | The write-off of row 5 is undone in the next month | 40.00, marked as an Undo |

Rules 64, 66, 91.

### EX-03-242 Opened after it was closed

NORTH is billed 100.00 of delivery without tax, dated 8 January. There are no other documents. Stock is closed through 30 January before the first row, and
nothing is exported.

| | What | Answer |
|---|---|---|
| 1 | Accounts are closed through 10 January and opened again to 5 January. The bill is posted. Closed through 30 January, opened again to 10 January, and closed through 30 January once more | the last closing runs from the beginning through 30 January, with 100.00 billed: accounts were opened to 5 January after the first one |
| 2 | *Close Accounts* through 30 January again | nothing is stored, and the answer says that they are closed through that day already |
| 3 | In another case the bill is posted in the same way, and accounts are closed through 10 January again, then through 30 January | the second closing has the 100.00. The last one runs from 11 January, with 0.00 billed |
| 4 | In a third case accounts are closed through 5 January, the bill is posted, they are closed through 30 January, opened again to 5 January, and closed through 30 January once more | the last closing runs from 6 January, with 100.00 billed: the closing through 5 January still counts, because accounts were opened to its last day and not to a day before it |

Rules 87, 89.

### EX-03-243 What is left to pay in advance, and an approval over another

*Approve payments above* is 10,000.00. All in USD, no tax, one supplier. Every order is confirmed, and nothing of it has come or is billed.

| | What | Answer |
|---|---|---|
| 1 | Order H is 5,000.00. Accounts pays 3,000.00 for it and matches the deposit with a bill of 3,000.00 for something else. Then Accounts pays 5,000.00 for order H | all posted: 5,000.00 were left on order H |
| 2 | Order K has two lines, 3,000.00 and 2,000.00. It is reopened, the second line is deleted, and nobody confirms. Accounts posts 5,000.00 for order K | refused: 3,000.00 are left on it |
| 3 | A draft of 12,000.00 for a bill of 12,000.00 is approved. The line and then the amount are lowered to 11,000.00, and another accounts manager presses *Approve* | approved, with their name and 11,000.00 |
| 4 | The amount and the line of that draft are raised to 11,500.00 | needs an approval: it was for 11,000.00 |
| 5 | Order L is 5,000.00. Accounts pays 5,000.00 for it and matches the deposit with a bill of 10.00 for something else. Then Accounts posts 10.01 for order L | posted, then refused: 4,990.00 of the deposit are still open, so 10.00 are left |
| 6 | Order M has two lines, 3,000.00 and 2,000.00. It is reopened, the second line is set to 1,000.00, a third line of 4,000.00 is added, and nobody confirms. Accounts posts 5,000.00 for order M, then 0.01 more | posted, then refused: the order counts as last confirmed, 5,000.00 |
| 7 | A draft of 12,000.00 for another bill of 12,000.00 is approved, lowered to 11,000.00 and raised to 11,500.00, and nobody presses *Approve* in between | still approved: it was for 12,000.00 |

*Approve bills without goods above* is 50.00. A bill has goods of an order for 99.99 and freight of 50.05, both with 10 % tax: tax 15.00, of which 5.00 is on the
freight. It needs an approval, for 55.05, and gets it. The goods line is deleted: the freight alone has tax of 5.01, so it comes to 55.06, and the approval is
taken off.

Rules 53, 62, 65, 95.

### EX-03-244 Two ticked, and one of them refused

*Approve payments above* is 10,000.00. A supplier's bill of 500.00 is matched with a credit of 120.00 and with a payment of 380.00. Accounts ticks both matches
and presses *Undo*. Then the accounts manager ticks both and presses *Undo*. In another case Accounts ticks the two entries of the match with the credit.

**Answer.** Refused: the accounts manager undoes the match with the payment. Neither is undone, and nothing is open on the bill. For the accounts manager both
are undone: 500.00 are open on the bill, −120.00 on the credit and −380.00 on the payment. In the other case that match is undone once: 120.00 are open on the
bill and −120.00 on the credit.

Rules 65, 66.

### EX-03-245 The account was changed after the export

10 DESK were received without an order at 100.00 and billed in December, and December is closed and exported. The category *freight* has the account 6000. MILL's
bill of 50.00 for freight, dated 10 January, is posted and exported through 10 January. The account becomes 6100. On 12 January the 50.00 are added to the 10
DESK. January is closed and exported.

In another case nothing is added to the DESK, and that bill is reversed in February. In a third case nothing is added either, MILL credits 20.00 of it *price
only* in February, and the credit names its line. Both are exported. In a fourth case nothing is added either; *cost of goods* has the account 5000 until
December is exported and 5100 after that, the bill for the 10 DESK is reversed, dated 15 January, and January is closed and exported. In a fifth case, after the
first one, the cost entry is reversed on 5 February, MILL's next bill for freight, 20.00 and dated 5 February, is added to the 10 DESK on 6 February, and
February is closed and exported.

**Answer.** The journal of 31 January: debit stock 50.00, credit 6000 50.00. With the bill, 6000 stands at 0.00, and nothing is on 6100. MILL's next bill for
freight is exported on 6100. In the other case the reversal stands with −50.00 on 6000, which is at 0.00 again. In the third case the credit stands with 20.00
on 6000, which is left with 30.00, and nothing is on 6100. In the fourth case the reversal stands with −1,000.00 on 5100. The journal of 31 January: credit
*received, not billed* 1,000.00, debit 5100 1,000.00; 5000 and 5100 both stand at 0.00. In the fifth case the journal of 28 February: debit 6000 50.00, credit
6100 20.00 and stock 30.00; 6000 stands at 50.00 again, and 6100 at 0.00.

Rules 75, 76, 90, 91.

### EX-03-246 The bill's own row

MILL's bill is the one of EX-03-147, 100.00 of freight with a rate of 7.25 percent that counts as cost. NORTH's is the one of 100.00 of delivery. MILL's bill is
reversed in the next month.

**Answer.** On the row of MILL's bill the amount is 107.25, the tax 0.00 and the total 107.25; on that of NORTH's 100.00, 7.25 and 107.25. On the row of the
reversal −107.25, 0.00 and −107.25.

Rule 91.

### EX-03-247 An export that stopped

January is closed. The export through 31 January stops with an error, because the storage for files is full.

| | What | Answer |
|---|---|---|
| 1 | Its page is opened | *being made*, with what stopped it. Its files are not offered |
| 2 | Accounts presses *Make Export* | refused: that export is being made |
| 3 | The accounts manager presses *Take Back* on it | it is taken back |
| 4 | There is room again. Accounts makes the export through 31 January | made, with the same documents and the journal of 31 January |
| 5 | In another case there is room again after row 1, and nobody presses anything | the app goes on with it by itself, and it is made |

Rules 90, 91.

### EX-03-248 What the draft says before it is approved

*Approve payments above* is 10,000.00. All in USD, no tax, one supplier. Order N is 12,000.00 and confirmed, and nothing of it has come or is billed.

| | What | Answer |
|---|---|---|
| 1 | Accounts saves a draft of 12,000.00 for order N and opens it | it needs an approval, and its page says that 12,000.00 are left on order N, that the line is above by 0.00, and that nothing is left over |
| 2 | Accounts posts another 9,000.00 for order N. The accounts manager opens the draft | the page says, before anything is pressed, that 3,000.00 are left and that the line is above by 9,000.00 |
| 3 | They press *Approve* | approved: the answer says 12,000.00, and the same 3,000.00 and 9,000.00 |
| 4 | In another case the accounts manager has the page of row 1 open while Accounts posts the 9,000.00, and presses *Approve* there | the page says 12,000.00 left and above by 0.00. It is approved, and the answer says that 3,000.00 are left and that the line is above by 9,000.00 |
| 5 | A draft of 500.00 without a line, opened by the accounts manager | the page says that 500.00 are left over |

Rule 95.

### EX-03-249 Opened again while an export had stopped

No tax, all in USD. On 5 January 10 DESK are received for an order at 100.00 each. Nothing else happens in January, and nothing was exported
before. January is closed for stock and accounts.

| | What | Answer |
|---|---|---|
| 1 | Accounts makes the export through 31 January. It has collected everything, and stops before its journals are made | *being made*, with what stopped it |
| 2 | The accounts manager opens accounts and stock again to 15 January. MILL's bill of 1,000.00 for the 10 DESK is posted, dated 20 January | posted |
| 3 | The app goes on with the export | made. It has neither the bill nor a journal of 31 January: the closing counts no more |
| 4 | January is closed again, and exported through 31 January | the export has the bill, and a journal of 31 January: stock 1,000.00 debit, cost of goods 1,000.00 credit |

Rules 89, 90, 91.

### EX-03-250 The page says more than the state

As EX-03-239 after row 2: the draft of 12,000.00 for order A was approved, and then 9,000.00 were posted for A.

| | What | Answer |
|---|---|---|
| 1 | The accounts manager opens the draft | it still says *given*. Its page says that 3,000.00 are left on order A and that the line is above by 9,000.00 |
| 2 | Somebody who reads payments and sees no purchase prices opens it | the page says that nothing is left over, and nothing of order A |
| 3 | *Approve payments above* is emptied, and the accounts manager opens it again | the page says nothing of all this |

Rule 95.

### EX-03-251 The mark on what is not goods

In one month MILL credits three amounts, all *price only*, and the bookkeeper ticks *for goods sent back* on each: 100.00 on a bill line of 5
DESK, 40.00 on a bill line of TRANSPORT, a service, and 30.00 on a line that names no bill line, with the category freight.

**Answer.** After saving only the line of DESK has the mark. Credited by suppliers 170.00, of that for goods 100.00.

Rules 72, 89.

### EX-03-252 The total of the order, in advance

*Approve payments above* is 10,000.00. All in USD, no tax. A roll of cable holds 30.455 m, and the item is kept in m with 2 decimals. Two purchase
orders of 0.8 roll at 1,000.00 are confirmed: 800.00 each, for 24.36 m. Of the second, 12.18 m have come and are billed, 399.93, and the bill is
open.

| | What | Answer |
|---|---|---|
| 1 | 800.01 for the first order | refused: 800.00 are left on it, so the line is above by 0.01 |
| 2 | 800.00 for the first order | posted |
| 3 | 400.00 for the second order | posted: 800.00 × 12.18 ÷ 24.36 are left on it |

In another case a roll holds 30.457 m, so the first order is for 24.37 m. 800.00 are left on it, not 800.14.

Rule 95.

### EX-03-253 Sent back and delivered on one day

EX-03-90, and on T−3, the day of the return, 10 DESK are delivered too.

**Answer.** The return −66.67. It is taken off first: 25 are left, worth 600.00. The delivery −240.00. Left 15, worth 360.00. The answer is the
same whichever of the two was posted first.

Rule 77.

### EX-03-254 The last goods go back

EX-03-90, and 25 DESK are delivered on T−4, so that the return on T−3 takes the last 5.

**Answer.** The delivery −555.56, the return −111.11: all that is left, at the average, so that no value stays without goods. On T−4 the delivery was −583.33; +27.77 is dated T−3. Left 0, worth 0.00.
The 5 had come in at 66.67, and the cost journal has the 44.44 on the line for goods sent back.

Rules 77, 91.

### EX-03-255 Hardly any value is left

EX-03-90, but the 10 DESK of T−4 come at another cost, and 24 DESK are delivered on T−4. 6 are left before the return, and 1 after it. The return
came in at 66.67 in each case.

| Cost of the 10 on T−4 | The 6 are worth | The return | The piece that stays |
|---|---|---|---|
| 7.00 | 67.33 | −66.67: the 6 are worth more | 0.66 |
| 6.60 | 66.53 | −55.44, at the average: the 6 are worth less | 11.09 |
| 1.00 | 55.33 | −46.11, at the average | 9.22 |

So 0.80 less in stock leaves the last piece 10.43 dearer. That step is meant.

Rule 77.

### EX-03-256 Two returns of one receipt line

EX-03-90, but 2 of the 10 are sent back on T−3 and 3 more on T−2.

**Answer.** On T−3 the first return is −28.89: without the 2 there are 18, worth 260.00. From T−2 on 5 have gone back, and they came in at 66.67
together: the first return is −26.67, by a row of 2.22 dated T−2, and the second −40.00. Left 25, worth 600.00.

Rules 77, 78.

### EX-03-257 The return to the supplier was a mistake

EX-03-90, and on T−2 the return is reversed, and with it the credit.

**Answer.** From T−2 on the return no longer goes back: nothing of the receipt was returned, so the 10 are worth 200.00 again. The return leaves at
the average, −116.67, by a row of −50.00 dated T−2, and its reversal comes in at 116.67. Left 30, worth 700.00.

Rules 77, 78, 79.

### EX-03-258 The price changes after the return

EX-03-90. On T−1 MILL's bill and its credit are reversed, and MILL bills the 5 DESK that were kept at 22.00.

**Answer.** On T−1 the 5 that stay cost 110.00. Without the 5 that went back there are 15 on T−5, worth 210.00, so these came in at 70.00. The
return is −70.00, by a row of −3.33 dated T−1. Left 25, worth 610.00.

Rules 73, 77, 78.

### EX-03-259 A customer's return was entered by mistake

T−9: 10 DESK are received at 10.00. T−8: 6 are delivered. T−7: 4 are received at 25.00. T−6: 3 of the 6 come back. T−4: 9 are received at 30.00.
T−2: the return is reversed.

**Answer.** The delivery −60.00. The return 30.00, and from T−2 on 52.50: 3 at the average of T−6 without them, 140.00 for 8. Its reversal −52.50.
Left 17, worth 410.00: what the 4, the 4 and the 9 cost.

Rules 77, 78, 79.

### EX-03-260 Sent back after it was billed

10 DESK were received at 106.00 and billed in December, which is closed and exported. SOUTH orders 10 DESK. In January 10 are delivered and billed, 1,800.00. On 30 January 2 come back. SOUTH is credited for them on
5 February. January and February are closed and exported. Nothing else moves.

**Answer.** On 31 January *came back, still billed* is 212.00. January has debit cost of goods 1,060.00, credit stock 848.00 and *delivered, not
billed* 212.00: SOUTH is still billed for 10. February has debit *delivered, not billed* 212.00, credit cost of goods 212.00. When SOUTH gets 2
others in February instead of the credit, February has debit *delivered, not billed* 212.00, credit stock 212.00.

Rules 82, 89, 91.

### EX-03-261 Billed and not billed at two costs

4 DESK were received at 100.00 and billed in December, which is closed and exported. In January the 4 are delivered to NORTH for an order of 10 and
billed. In February 6 are received at 110.00, billed by MILL and delivered; NORTH is not billed for them. Both months are closed and exported.

**Answer.** January: credit stock 400.00, debit cost of goods 400.00. February: debit *delivered, not billed* 636.00, credit cost of goods 636.00; with
MILL's bill of 660.00 cost of goods has 24.00 more. The part that was billed costs 424.00 now, as in the margin of NORTH's bill.

Rules 82, 89, 91.

### EX-03-262 Delivered and never billed

4 DESK were received at 100.00 and billed in December, which is closed and exported. In January they are delivered to NORTH, and the order is closed. Nobody bills them. In March the accounts manager posts
a document *settled outside* for the 4.

**Answer.** January: credit stock 400.00, debit *delivered, not billed* 400.00. February has no rows: Close of an order takes nothing off. March:
debit cost of goods 400.00, credit *delivered, not billed* 400.00.

Rule 91.

### EX-03-263 The first journal after the update

A company exported January with the version from before. In January 10 DESK had come and were billed at 100.00, 4 were delivered, and none of the 4
billed: debit stock 600.00, credit cost of goods 600.00. After the update February is closed and exported. In February the 4 are neither billed nor
returned, and nothing moves.

**Answer.** February: debit *delivered, not billed* 400.00, credit cost of goods 400.00. The journal of January is not touched. When the 4 are billed
in February instead, February has no rows.

Rule 91, *Upgrading*.

### EX-03-264 The last piece becomes dear

T−9: 10 DESK are received for an order at 10.00. T−7: 10 are received for another at 40.00. T−6: 10 are delivered. T−3: 9 of the first 10 are sent
back. In another case DESK is new: 10 are received at 20.00 on T−9 and 4 delivered on T−8; on T−6 the right receipt, 10 at 20.00, is entered and the
first one reversed. In a third case the right receipt is dated T−9.

**Answer.** The delivery −250.00, the return −90.00. Left 1, worth 160.00. In the other case the first receipt, its reversal and the delivery are 0.00
from T−6 on; left 6, worth 200.00. In the third the delivery is −80.00 and the reversal −200.00; left 6, worth 120.00.

Rules 77, 78.

### EX-03-265 The last known cost after a return

EX-03-90, and on T−3 the other 25 DESK are delivered. On T−1 a count finds 1.

**Answer.** The return −66.67, the delivery −600.00. The DESK that was found comes in at 24.00. Found on T−3 instead, it comes in at 22.22.

Rules 77, 78.

### EX-03-266 No delivery before the deposit

*Deliver only after the deposit* is on. NORTH's order is that of EX-03-29: 10 DESK, 2,160.00 with tax, deposit 648.00. All 10 are in stock.

| | What | Answer |
|---|---|---|
| 1 | A delivery of 4 is posted | refused: the deposit of the order is not in yet, and the accounts manager lets it through. The message has no amount |
| 2 | NORTH pays 700.00, and the payment names no order. The delivery is posted again | refused |
| 3 | NORTH pays 600.00 for the order. The delivery is posted again | refused. The page of the order says that 48.00 are missing |
| 4 | NORTH pays 48.00 more for the order. The delivery is posted again | posted |
| 5 | The 4 are billed, 864.00, with *use deposits*. A delivery of the other 6 is posted | posted: the bill has used 648.00, and that still counts |

In another case the payment of 600.00 is reversed between rows 4 and 5. The bill of row 5 uses 48.00, and the delivery of the 6 is refused. The 4 stay
delivered, and a return of 1 of them is posted.

Rules 61, 61a, 67.

### EX-03-267 Let through without the deposit

*Deliver only after the deposit* is on. NORTH's order is that of EX-03-29, and nothing is paid. The accounts manager presses *Deliver without Deposit*.

| | What | Answer |
|---|---|---|
| 1 | A delivery of 4 is posted | posted |
| 2 | The order is reopened, set to 8 DESK and confirmed. A delivery of 2 is posted | posted: the deposit is 518.40, no more than when it was let through |
| 3 | The order is reopened, set to 12 DESK and confirmed. A delivery of 2 is posted | refused: the deposit is 777.60 |
| 4 | The accounts manager presses *Deliver without Deposit* again, and the delivery is posted again | posted |
| 5 | The accounts manager presses *Ask for the Deposit Again*. A delivery of 2 is posted | refused |

Sales, Accounts and a stock clerk have none of the two buttons.

Rules 26, 61a.

### EX-03-268 Payments to a supplier are on hold

*Approve payments above* is empty. 500.00 are owed to MILL and 200.00 to PAINTCO. The accounts manager puts payments to MILL on hold.

| | What | Answer |
|---|---|---|
| 1 | The hold is saved without a reason | refused |
| 2 | It is saved with the reason "Two desks were broken" | saved. *Payables due* marks MILL's 500.00 and shows the reason |
| 3 | Accounts ticks both amounts and presses *Pay* | one draft of 200.00 for PAINTCO. The answer says that MILL was passed over, with the reason |
| 4 | Accounts enters a payment of 500.00 to MILL and posts it | refused: MILL, "Two desks were broken", and that the accounts manager takes the hold off or approves the payment |
| 5 | The accounts manager presses *Approve* on it, and Accounts posts it | posted |
| 6 | MILL sends a bill of 100.00, and pays 50.00 back | both posted |

Rules 95, 95a.

### EX-03-269 Approved before the hold

*Approve payments above* is 1,000.00. A payment of 1,500.00 to MILL, for a bill of 1,500.00, is approved. Then payments to MILL are put on hold.

| | What | Answer |
|---|---|---|
| 1 | The payment is posted | refused: the approval was given before the hold |
| 2 | The hold is taken off, and the payment is posted | posted: the approval holds as before |

In another case the hold stays, and the accounts manager approves the payment once more: posted. In a third the payment is
approved while the hold is on, and the hold is taken off and set again before it is posted: refused, as in row 1.

Rules 95, 95a.

### EX-03-270 The rate was corrected before the reversal

In place of EX-03-174. A bill of EUR 133.33 is posted on T−5, when one USD is EUR 0.80. Then the rate of T−5 is corrected to 0.90, and there is no day
left with 0.80. The bill is reversed.

**Answer.** The bill has the company amount 166.66, and its reversal −166.66 with the rate 0.80. No rate has to be entered for
it.

Rules 55, 59.

### EX-03-271 A can that holds more

OIL is kept in litres and can be handled in cans of 1 litre. An order for 10 litres at 10.00 is delivered. On the draft bill the
line is changed to 2 cans. Then the can is corrected to 5 litres, and the bill is posted. The line is saved with 2 cans once
more, and the bill is posted.

**Answer.** The first time it is refused and names 1 and 5 litres. Then the line is 10 litres at 50.00 a can, and the bill is
posted with 100.00.

Rules 51; 3 of stage 1.

### EX-03-272 Which bill is the newest

On T−4 5 DESK are delivered on one order line. Two are billed with the date T, and that bill is posted first and has the lower
number. The other 3 are billed with the date T−3. On T 3 DESK come back without a replacement. *Credit* is pressed on the order.

**Answer.** 2 are credited on the bill dated T and 1 on the bill dated T−3.

Rule 58.

### EX-03-273 The first receipt was a mistake

DESK is new. T−9: 10 are received at 20.00. T−8: 4 are delivered. T−6: the right receipt, 10 at 20.00, is entered with the date
T−6, and the first one is reversed. In another case the right receipt has the date T−9.

**Answer.** *Reverse* is done, and its answer says that DESK has left since and that the right receipt belongs on T−9. In the
other case it says nothing of this.

Rule 77.

### EX-03-274 A customer with overdue bills orders again

NORTH has a credit limit of 10,000.00 and nothing else open but two bills: 3,000.00, due 75 days ago, and 1,500.00, due 20 days
ago, of which 500.00 is paid. An order of 3,000.00 with tax is confirmed by Sales.

**Answer.** It is confirmed, because 4,000.00 + 3,000.00 is not above the limit. The answer says that 4,000.00 is overdue, the
longest for 75 days. The page of the draft said so before. Without a credit limit it is the same. With the two bills due today
instead, nothing is said.

Rules 83, 85, 85a.

### EX-03-275 Overdue in two currencies, and money nobody has matched

The company currency is USD. SOUTH has a bill of USD 800.00, due 10 days ago, a bill of EUR 600.00, due 40 days ago, and a
payment of EUR 600.00 that is not matched with anything. An order in USD is confirmed.

In a second case the payment is matched with the bill in EUR first. In a third, whoever confirms may confirm orders and does not
hold the right to see what customers owe.

**Answer.** The order is confirmed each time. In the first case there are two lines: USD 800.00 overdue, the longest for 10
days; EUR 600.00 overdue, the longest for 40 days, and EUR 600.00 not used yet. In the second only the line in USD is there. In
the third nothing is said.

Rules 83, 85a.

### EX-03-276 The goods became another item

A draft receipt has 10 DESK without a unit cost. A draft *set cost* names its line with 5.00. Then the line of the receipt is
changed to 10 SCREW, the receipt is posted, and *Post* is pressed on the *set cost*. Then the line is saved with 0.05, and *Post*
is pressed again.

**Answer.** The first time it is refused and names the line, DESK and SCREW. The second time it is posted, and the 10 SCREW are
worth 0.50.

Rule 75.

### EX-03-277 A payment changed after the page was read

*Approve payments above* is 1,000.00. A draft of a payment to a supplier has 1,500.00. The accounts manager opens it; then its amount is set
to 1,900.00. The manager presses *Approve* on the page that is still open, then reads the draft again and presses.

**Answer.** The first press is refused and nothing is approved. The second approves 1,900.00.

Rule 95.

### EX-03-278 Who does not see costs

10 DESK are ordered at 100.00, confirmed and received. The costing job runs. A set of the customer's own opens *Expected Cost*, item costs
and the value ledger for reading and does not give *Sees costs*. Somebody who holds this set alone opens the three lists, then presses
*Where and at Which Cost*. Then the set gives *Sees costs* too.

In a second case another set opens cost entries for reading and entering, and exports with their files and rows, and gives the right to make one,
but not *Sees costs*. There is an export with a cost journal. Its holder saves a cost entry with an amount, opens the rows of the cost journal,
downloads *Suppliers' Bills* and looks for the same on *Cost Journal*, and presses *Make Export*.

**Answer.** Each list shows its row of DESK, *ordered* 10 and quantity 10, and no amount. The button is refused. Afterwards the amounts are
there, 1,000.00 in each of the three, and the button answers. In the second case the cost entry is refused; the rows of the journal show no
debit and no credit; *Suppliers' Bills* is downloaded as before, and *Cost Journal* offers no download; *Make Export* is refused.

*Who may do what*.

### EX-03-279 Found after everything was sent back

DESK is new. On T−3 10 are received for an order at 12.50, and on T−2 all 10 go back to the supplier. On T a count finds 3. Then *Set cost*
gives the count line 12.50. In a second case the receipt is reversed on T−2 and not sent back. In a third the 10 were bought at 0.00, as goods
that are supplied free of charge, and delivered to a customer on T−2. In a fourth 10 are received again on T−1 and go back again on the
same day.

**Answer.** In the first two cases the 3 come in at 0.00 and DESK is listed under *Costs missing*; after *Set cost* they are worth 37.50, and it
is listed no more. In the third the 3 come in at 0.00 and nothing is listed, because 0.00 is what they cost. The
fourth is like the first.

Rules 75, 78.

### EX-03-280 A cost set for goods that all went back

10 DESK are in stock at 5.00 since T−9. On T−5 a receipt for an order line without a price brings 10 more, and on T−3 all 10 go back by a
return that names that receipt. A *Set cost* of 50.00, dated T, names the receipt line. Then the return is reversed, dated T−2, and the same
cost entry is posted again.

**Answer.** The first is refused, because the line keeps nothing from T−3 on. After the reversal it is accepted, and the 20 DESK in stock are
worth 550.00.

Rule 75.

### EX-03-284 An approval on an order that is over

NORTH has no limit. The credit of two confirmed orders, A and B, is approved. A is cancelled and B is closed. On both *Take Approval Back* is
pressed, and then *Approve credit*.

**Answer.**

| Order | *Take Approval Back* | *Approve credit* |
|---|---|---|
| A, cancelled | refused: A is cancelled, and it keeps its approval | refused: A is cancelled |
| B, closed | done, B has no approval any more | refused: B is closed, reopen it first |

Rule 85.

### EX-03-285 A cost set before the goods went back

10 DESK are in stock at 5.00 since T−9. On T−8 a receipt for an order line without a price brings 10 more, and a *Set cost* of 50.00 for them is
posted, dated T−8. 4 DESK are issued on T−6. All 10 of the receipt go back on T−4 by a return that names it, and on T−1 that return is reversed.

**Answer.**

| At the end of | DESK in stock | Worth |
|---|---|---|
| T−5 | 16 | 440.00 |
| T−4 to T−2 | 6 | 30.00 |
| T−1 | 16 | 440.00 |

While the line keeps nothing, the cost that was set for it gives none, and the 4 count at 5.00 from T−4 on. From the reversal on it holds again.

Rules 75, 77, 78, 79.

### EX-03-286 A cost set after the goods went back, for the days before

10 DESK are in stock at 5.00 since T−20, as opening stock, for which no bill comes. On T−10 a receipt for an order line without a price brings 10
more, 8 are issued on T−7, and on T−5 all 10 of the receipt go back by a return that names it. Afterwards *Set cost* names the receipt line with
50.00, in three entries: dated T−5, dated T, and dated T−8. Then the return is reversed, dated T−3.

**Answer.** Without an entry the receipt is worth 50.00, the issue −40.00 and the return −50.00, and nothing is under *Costs missing*. The entries
dated T−5 and T are refused: the line keeps nothing from T−5 on. The one dated T−8 is posted, holds from T−8 to T−6, and the
answer of Post says so.

| At the end of | DESK in stock | Worth | Received, not billed | Receipt | Issue | Return | Its reversal |
|---|---|---|---|---|---|---|---|
| T−6, before the entry | 12 | 60.00 | 50.00 | 50.00 | −40.00 | | |
| T−6 | 12 | 330.00 | 500.00 | 500.00 | −220.00 | | |
| T−5, before the entry and after it | 2 | 10.00 | 0.00 | 50.00 | −40.00 | −50.00 | |
| T−3, the return is reversed | 12 | 330.00 | 500.00 | 500.00 | −220.00 | −275.00 | 275.00 |

What the entry changed is taken back dated T−5: −450.00 on the receipt and 180.00 on the issue. From T−3 on the set cost holds again.

Rules 73, 75, 77, 78, 79.

## Costs, closing, the export and approvals: examples from the acceptance

Worked out from the design for the [acceptance](acceptance-costs.md) of parts 3C and 3D, before a test, the code or the text of an example here was
read. **D** is the day of the run, and D−20 twenty days before it. The company currency is USD. EX-03-290 to EX-03-294 are one company, in this order.

### EX-03-290 A receipt that is entered late

BOLT, without orders. On D−40 7 are opening stock at 1.37. On D−30 5 are bought at 1.90 without a supplier; the same day 4 go out for own use, and then 3 are
sold without a customer. On D−20 the last 5 are scrapped. The job runs. Then a purchase of 2 at 3.005 from a supplier is posted, dated D−35, and the job
runs again.

**Answer.** First own use is 6.36, the sale 4.77 and the scrap 7.96, and stock 0 is worth 0.00. With the late receipt, worth 6.01, own use is 7.17, the sale
5.38, the scrap 8.96, and the 2 that are left are worth 3.59.

Rules 73, 77, 80.

*Worked:* 9.59 + 9.50 = 19.09; 19.09 × 4 ÷ 12 = 6.36, 12.73 × 3 ÷ 8 = 4.77. Then 25.10 × 4 ÷ 14 = 7.17, 17.93 × 3 ÷ 10 = 5.38, 12.55 × 5 ÷ 7 = 8.96.

### EX-03-291 In euros, dearer, with tax that is a cost, a price reduction and freight

One USD buys 0.90 EUR from D−60 and 0.92 EUR from D−6. A tax rate of 4 % counts as cost. 30 KNOB are ordered from a supplier in EUR at 2.30, confirmed on D.
On D−12 20 are received. On D−11 8 are sold without a customer. On D−8 the 20 are billed at 2.36, after *Accept Difference*. On D−5 5.00 EUR are credited *price only*, tax 0.20.
On D−3 a carrier bills 7.77 without tax, and the whole line is an *added cost* of the receipt.

**Answer.** After each step the 20 received, the 8 sold and the 12 left are worth:

| | 20 received | 8 sold | 12 left |
|---|---|---|---|
| received, expected | 52.00 | 20.80 | 31.20 |
| billed | 54.54 | 21.82 | 32.72 |
| credited | 48.76 | 19.50 | 29.26 |
| with the freight | 56.53 | 22.61 | 33.92 |

An added cost of 5.00 for the line of 7.77 is refused.

Rules 55, 57, 74, 76.

*Worked:* (69.00 + 2.76) × 20 ÷ 30 = 47.84 EUR, ÷ 0.92 = 52.00. The bill is 47.20 + 1.89 EUR, 52.44 + 2.10. The credit takes 52.44 × 5.00 ÷ 47.20 = 5.56 and 2.10 × 5.00 ÷ 47.20 = 0.22
off the cost, while its own amounts in USD are 5.43 and 0.22.

### EX-03-292 Two deliveries at two costs, two bills and two credits

LAMP: 10 on D−25 as opening stock at 4.00, 10 bought on D−20 at 5.00. A customer orders 12 at 9.99 less 5 %, tax 7.25 %. 4 are delivered on D−22 and 8 on D−18. On D−17
a bill for 5 and one for 7 are posted. On D−15 3 of the second delivery come back. On D−12 they are credited on the bill of 7, without a replacement, and 2.50 are credited *price only*
on the bill of 5.

**Answer.** Before the return the margins are 47.45 − 22.08 = 25.37 and 66.43 − 30.92 = 35.51. Afterwards 11 LAMP are worth 50.88, and the margins are:

| | Amount | Cost | Margin |
|---|---|---|---|
| bill of 5 | 47.45 | 21.73 | 25.72 |
| bill of 7 | 66.43 | 30.43 | 36.00 |
| credit of 3 | −28.47 | −13.04 | −15.43 |
| credit, price only | −2.50 | none | −2.50 |

Rules 53, 57, 58, 79, 82.

*Worked:* 4 left at 16.00, 8 at 74.00 × 8 ÷ 16 = 37.00; 53.00 × 5 ÷ 12 = 22.08. 3 come back at 37.00 × 3 ÷ 8 = 13.88, so 9 have cost 39.12.

### EX-03-293 Found, and a cost only later

GLUE has never been here. On D−14 3 are found and entered by a receipt with the reason *found*. On D−13 2 go out as samples. Then *Set cost* gives the receipt 2.225 each, dated D−9.

**Answer.** Before *Set cost* all of it is worth 0.00, and GLUE is under *Costs missing*. After it, through D−10 all of it is still worth 0.00; from D−9 on the 3 are worth 6.68, the samples
4.45, and 1 is left at 2.23. GLUE is listed no more.

Rules 75, 78.

### EX-03-294 The books of these four, closed three times and opened once

*Approve payments above* is 40.00, *Approve bills without goods above* 7.00. On D−2 the customer pays 88.00: 40.71 for the bill of 7 and 47.29 for the bill of 5, whose last 0.92 is written off as a discount. The same
day the supplier in EUR is paid 43.89 EUR, 47.71 USD at the bank. Stock is closed through D−1, and then accounts through D−16, D−4 and D−1.

Then the paper of the late receipt of EX-03-290 comes, dated D−4: 2 BOLT at 3.10. Accounts are opened again through D−10, and the bill is posted.

**Answer.** Accounts can post neither the payment to the supplier nor the carrier's bill before the accounts manager has approved them. The *Month in Figures* of the three closings:

| | D−16 | D−4 | D−1 |
|---|---|---|---|
| start | 0.00 | 40.59 | 85.96 |
| opening stock | 49.59 | | |
| bought | 65.51 | 48.76 | |
| added cost | | | 7.77 |
| sold | −58.38 | −5.62 | −3.11 |
| own use | −7.17 | | |
| samples | | −4.45 | |
| scrap | −8.96 | | |
| counts | | 6.68 | |
| end | 40.59 | 85.96 | 90.62 |
| received, not billed | 6.01 | 6.01 | 6.01 |

After the late paper a closing through D−1 is refused and names D−4. The one through D−4 starts with 40.59 on D−15 and ends with 85.98: bought 48.95, own use −0.06, sold −5.66, samples −4.45, scrap −0.07,
counts 6.68, and nothing is received and not billed. The one through D−1 ends with 90.64.

Rules 87 to 91, 95.

*Worked:* bought through D−16 is 9.50 + 6.01 of BOLT and 50.00 of LAMP, sold 5.38 + 53.00. The late paper makes own use 7.23, the sale 5.42, the scrap 9.03, and leaves 3.61.

### EX-03-295 Money in advance that was approved, and more money after it

*Approve payments above* is 40.00. 10 are ordered at 6.35 with 7.25 % tax, 68.10 in all. An advance of 50.00 is approved and posted. A second draft, of 20.00, is approved while 18.10 is left. Then a third of 5.00 is
posted. Then *Post* is pressed on the second.

**Answer.** The second needs an approval because it is 1.90 above what is left. The third is posted without anybody being asked. Then *Post* on the second is refused: 13.10 is left, it is 6.90 above, and 1.90 were approved.
Approved once more, it is posted. One cent more in advance needs an approval.

Rule 95.

### EX-03-296 Material that comes back from a work order in two parts

STEEL: 10 on D−20 at 3.33. On D−15 a work order takes 7. On D−14 5 are bought at 6.00. On D−10 2 come back from the order, and on D−9 1 more.

**Answer.** The 7 are worth 23.31. The 2 come back at 6.66 and the 1 at 3.33. STEEL is worth 9.99 after D−15, 39.99 after D−14, 46.65 after D−10 and 49.98 after D−9.

Rules 78, 79.

*Worked:* 23.31 × 2 ÷ 7 = 6.66, not the average of that day; then 23.31 less 6.66 for the 5 still out, ÷ 5.

## What the fifteenth batch adds

### EX-03-297 Freight on goods that all went back

DESK is new. On T−3 10 are received for an order at 12.50, and a cost entry of that day adds 20.00 for freight to the line. On
T−2 all 10 go back to the supplier. On T a count finds 3. In a second case 5 DESK are bought at 10.00 on T−4, the 10 and their
freight come on T−3, 4 are issued on T−2, and the 10 go back on T−1. Nothing is counted then.

**Answer.** The 3 come in at 0.00, and not at 6.00, and DESK is listed under *Costs missing*. The 20.00 are taken off, dated
T−2, and the cost entry stands under *Added to goods that are gone*. In the second case the issue is 52.00 through T−2, and
40.00 from T−1 on. The 10 go back at 100.00, and 1 DESK worth 10.00 is left.

Rules 73, 76, 77, 78.

### EX-03-281 What comes back of goods that tell no cost

DESK is new. On T−4 10 are received for an order at 12.50, on T−3 3 are delivered, and on T−2 the customer brings the 3 back by
a return that names the delivery. The receipt is reversed on T−1. On T a count finds 3 more. In a second case DESK and NEW are
new. On T−4 10 DESK are received for an order at 12.50, and on T−3 10 DESK → 10 NEW. On T−2 20 other DESK are received at 14.00,
and the first receipt is reversed. On T a count finds 3 more NEW.

**Answer.** In the first case the 3 come in at 0.00, and DESK is listed under *Costs missing*. In the second the 3 NEW come in
at 0.00, and NEW is listed.

Rules 78, 79; 364 of stage 7.

### EX-03-282 Accept Difference shows what it accepts

PO 1 has 10 DESK at 100.00, received. A supplier's bill for them has the price 110.00. Somebody whose set posts suppliers' bills
and does not give *Sees costs* presses Post, then the bookkeeper. Purchasing presses *Accept Difference*. While the window is
open the bookkeeper sets the price to 120.00; then Purchasing confirms the window, opens it anew and confirms it.

**Answer.** Both presses of Post are refused. The first message names the line and PO 1 and no price of the order; the
bookkeeper's also has 100.00 and 110.00. The window names the line, PO 1, 100.00 and 110.00. Confirmed after the change it is
refused as *just changed*, and nothing is accepted. The new one shows 100.00 and 120.00, and accepts that.

Rule 71.

### EX-03-283 Let through as it was read

*Deliver only after the deposit* is on. An order of 1,000.00 with a deposit of 30 percent is confirmed, and nothing is
collected. The accounts manager opens it. Then Sales reopens it, sets the deposit to 50 percent and confirms it again. The
manager presses *Deliver without Deposit* on the page that is still open, then reads the order again and presses.

**Answer.** The first press is refused as *just changed*. The second lets it through and keeps 500.00 as the deposit asked for.

Rule 61a.

### EX-03-298 Made of something that never had a cost

PART and LAMP are new. On T−3 a count finds 1 PART. An order for 5 LAMP takes 1 PART in all when reported, has no minutes, is released on T−3 and reports 5 on
T−2. The job runs. On T−1 a count finds 3 more LAMP, and the job runs. On T *Set cost*, dated T, gives the line of PART 10.00, the order is
finished, and the job runs.

**Answer.** Through T−1 the 5 and the 3 LAMP are worth 0.00. PART and LAMP are both listed under *Costs missing*, and the order says that its expected
cost misses a value. From T on the 5 LAMP are worth 10.00 and the 3 found 6.00, and neither item is listed any more.

Rules 75, 78; 130 and 131 of stage 4.

### EX-03-299 A box that holds less, and the credit limit

NORTH has a limit of 1,000.10 and owes nothing. An order of 100 boxes of SCREW at 10.00 without tax, box = 600, is confirmed. Then box is set to 500. A
second order of NORTH, for 1 SCREW at 0.05, is confirmed.

**Answer.** It is refused. 1,000.25 count: 0.05, and 1,000.20 for the first order, because *Bill* would ask for 60,000 SCREW at 0.01667. Had box stayed
as it was, 1,000.05 would count, and the second order would go through.

Rules 36, 51, 85.

### EX-03-300 A rate that is corrected while a bill is posted

The company currency is USD. A bill in EUR has two lines of 50.00 without tax. One USD buys 0.90 EUR on its date. While Post is at work somebody corrects
the rate to 0.80.

**Answer.** One of three things, and nothing between them. The bill is 111.11 and each line 55.56. Or the bill is 125.00 and each line 62.50. Or Post is
refused, nothing is posted, and the message asks to try again.

Rule 55.

### EX-03-301 A payment that was drafted in the wrong currency

A customer pays in JPY. A draft payment of 3,000 JPY without lines is saved. The currency is changed to USD, and the draft is saved and posted.

**Answer.** The payment is 3,000.00 USD, and 3,000.00 USD are open on it.

Rules 63, 94.

### EX-03-302 Nothing to accept

An order of 10 DESK at 50.00 is confirmed, and 10 are received. A draft bill names its line with 10 at 48.00. *Accept
Difference* is pressed and confirmed. Then the price on the bill is changed to 55.00, and it is pressed again and
confirmed.

**Answer.** The first press is refused, because nothing on the bill needs accepting: a lower price needs nobody. The
bill keeps no acceptance. The second shows the line with the order's 50.00 and the bill's 55.00, and the bill keeps who
accepted 5.00 more.

Rule 71.
