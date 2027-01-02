# Stage 1: worked examples

The numbers stage 1 must produce, worked out by hand from the rules in [`design.md`](design.md) before any code. A test names the
example it checks. An example is never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs; T−5 is five days before. Where no date is given, documents are dated T. Each example starts with
empty stock and no closing. "On hand" is what the balance holds, and after every example the balance equals the sum of the ledger
for each item, warehouse and batch.

Items used, unless an example says otherwise:

| Item | Base unit | Decimals | Batches | Other units |
|---|---|---|---|---|
| DESK | piece | 0 | no | |
| SCREW | piece | 0 | no | box = 200 pieces |
| OIL | litre | 3 | no | US gallon = 3.78541 litres |
| GLUE | kilogram | 3 | yes | |

Warehouses: MAIN and SHOP.

## Receiving and issuing

### EX-01-01 A receipt and an issue

Receive 50 DESK into MAIN. Issue 12.

**Answer.** On hand 38. The ledger has two rows, +50 and −12.

Rules 2, 5.

### EX-01-02 An issue larger than the stock

38 DESK in MAIN. Issue 40.

**Answer.** Refused. The message names DESK, MAIN, 40 asked and 38 on hand. On hand 38, no new ledger row, the document is still a
draft.

Rules 5, 6.

### EX-01-03 One line of several cannot be posted

MAIN holds 10 DESK and 100 SCREW. One issue with two lines: 3 DESK, 150 SCREW.

**Answer.** Refused as a whole. On hand 10 DESK and 100 SCREW, no new ledger row.

Rule 5.

### EX-01-04 The same item on two lines

MAIN holds 10 DESK. One issue with two lines: 6 DESK and 5 DESK. It is refused; the second line is changed to 4 and it is posted
again.

**Answer.** The first attempt is refused because 11 are asked and 10 are there. The second leaves on hand 0 and writes two ledger
rows, −6 and −4.

Rule 7.

### EX-01-05 Forty people at once

MAIN holds 50 DESK. Forty users each post their own issue of 3 DESK at the same moment.

**Answer.** Exactly 16 are posted and 24 refused. On hand 2. The issue rows add up to −48.

Rules 5, 6. 16 × 3 = 48, and a seventeenth would need 51.

### EX-01-06 A new item received by many at once

DESK has never been in MAIN. Thirty users each post a receipt of 1 DESK into MAIN at the same moment.

**Answer.** All 30 are posted. On hand 30, in one balance row. Thirty ledger rows.

Rule 5.

### EX-01-07 One draft posted by two people

A draft receipt of 5 DESK into MAIN. Two users press Post at the same moment.

**Answer.** One succeeds and the other is told that the document is already posted. On hand 5, one ledger row.

Rule 8.

## Units and rounding

### EX-01-08 Boxes and pieces

Receive two lines of SCREW into MAIN: 3 boxes and 50 pieces. Issue 1.5 boxes. Then try to issue 0.333 box.

**Answer.** After the receipt 650, after the issue 350. The last one is refused: 0.333 × 200 = 66.6 is not a whole number of pieces.
On hand 350.

Rule 2.

### EX-01-09 Rounding each line

Receive OIL into MAIN on one document with three lines of 1 US gallon each. On a second document, receive one line of 3 US gallons.

**Answer.** The first adds 11.355 litres (3.78541 rounds to 3.785, three times). The second adds 11.356 (11.35623 rounded). On hand
22.711.

Rule 2.

### EX-01-10 Small amounts leave no crumbs

Receive 0.1 litre of OIL into MAIN on ten documents. Issue 1 litre.

**Answer.** After the ten receipts on hand is exactly 1. After the issue it is exactly 0, and the on-hand list does not show OIL.

Rule 2.

### EX-01-11 A unit changes what it holds

Receive 2 boxes of SCREW into MAIN. The box is then changed from 200 to 100 pieces. Receive 1 box.

**Answer.** On hand 500: 400 from the first receipt, 100 from the second.

Rule 3.

### EX-01-12 An item that has moved cannot change its base unit

DESK has one posted receipt. Change its base unit, then its decimals, then turn on batches, then change its name.

**Answer.** The first three are refused. The name changes.

Rule 4.

## Transfers

### EX-01-13 Moving goods

MAIN holds 20 DESK and SHOP none. Transfer 8 from MAIN to SHOP.

**Answer.** MAIN 12, SHOP 8, together still 20. Two new ledger rows, −8 in MAIN and +8 in SHOP.

Rule 9.

### EX-01-14 Transfers that are refused

MAIN holds 5 DESK. Transfer 6 to SHOP. Transfer 2 from MAIN to MAIN.

**Answer.** Both are refused. MAIN 5, SHOP 0.

Rules 6, 9.

## Batches

### EX-01-15 Stock is kept by batch

Receive GLUE into MAIN: 5 kg of batch L1 and 7 kg of batch L2. Try to receive 1 kg without a batch. Try to issue 6 kg of L1. Issue 6
kg of L2.

**Answer.** The receipt without a batch is refused. The issue of L1 is refused: L1 holds 5, though there are 12 in all. At the end
L1 has 5 and L2 has 1.

Rules 6, 15.

### EX-01-16 The last day of a batch

Batch L1 expires on T, batch L2 expired on T−1. MAIN holds 5 kg of each. Issue 1 kg of each with the reason *own use*, on separate
documents. Issue 2 kg of L2 with the reason *scrap*. Transfer 1 kg of L2 to SHOP.

**Answer.** L1 can be issued: 4 left. L2 for own use is refused. The scrap and the transfer are posted: L2 has 2 in MAIN and 1 in
SHOP.

Rule 16.

### EX-01-17 Filling in batches

MAIN holds GLUE: L1 5 kg expiring T+30, L2 4 kg expiring T+10, L3 10 kg without expiry, L4 6 kg expired on T−1. A draft issue has
one line of 12 kg without a batch. Fill in batches. On another draft do the same for 20 kg.

**Answer.** 12 kg becomes L2 4, L1 5, L3 3. 20 kg becomes L2 4, L1 5, L3 10 and a line of 1 kg without a batch, and posting that
document is refused. Filling in changes no balance.

Rule 17.

## Dates

### EX-01-18 An issue dated back

Into MAIN: receive 10 DESK on T−10, issue 8 on T−5, receive 20 on T−3. Now post an issue of 5 dated T−4. Then the same dated T−3.

**Answer.** On hand is 22 before. The issue on T−4 is refused: that day ended with 2. The one on T−3 is posted: that day then ends
with 17, and on hand is 17.

Rules 12, 14.

### EX-01-19 A gap further on

Into MAIN: receive 10 DESK on T−10, issue 7 on T−2, receive 30 on T−1. Post an issue of 4 dated T−8.

**Answer.** Refused. T−8 would end with 6, but T−2 would end with −1. On hand stays 33.

Rule 14.

### EX-01-20 Tomorrow

Post a receipt of 1 DESK dated T+1.

**Answer.** Refused.

Rule 12.

### EX-01-21 A closed period

A manager closes through T−7. Post receipts of 1 DESK into MAIN dated T−7 and T−6. The manager adds a closing through T−9. Post
receipts of 1 DESK dated T−8 and T−9.

**Answer.** T−7 is refused, T−6 is posted, T−8 is posted, T−9 is refused. On hand 2.

Rule 13.

## Reversing

### EX-01-22 Reversing an issue

Receive 50 DESK into MAIN, issue 12, reverse the issue. Try to reverse it again, and to reverse the reversing movement.

**Answer.** On hand 38, then 50. The issue has the status *reversed*, the new movement *reversal*. Of the movements with the status
*posted*, receipts add up to 50 and issues to 0. Three ledger rows: +50, −12, +12, and the last names the second. Both further
attempts are refused.

Rule 18.

### EX-01-23 Reversing a receipt whose goods are gone

Receive 50 DESK into MAIN, issue 45, reverse the receipt.

**Answer.** Refused: 50 are needed and 5 are on hand. The receipt stays posted.

Rules 6, 18.

## Counting

### EX-01-24 Goods leave after they were counted

MAIN holds 100 DESK, 400 SCREW, 4 litres of OIL and 9 kg of GLUE in batch L1. Load stock into a count. The clerk enters 97 DESK, 400
SCREW, 0 OIL and leaves GLUE empty. Then 10 DESK are issued. A manager posts the count.

**Answer.** DESK 87 (90 on hand, and 3 were missing), SCREW 400, OIL 0, GLUE 9. The count writes two ledger rows, −3 DESK and −4
OIL.

Rules 20, 21.

### EX-01-25 Goods found that the system does not know

MAIN holds 10 DESK. Load stock into a count, enter 10 for DESK, and add a line for SCREW by hand with 35 counted. Post.

**Answer.** DESK 10, SCREW 35. One ledger row, +35 SCREW.

Rules 19, 21.

### EX-01-26 A count that no longer fits

MAIN holds 10 DESK. Load stock into a count and enter 5. Then 9 DESK are issued. Post the count. The clerk empties the quantity,
saves, counts again, enters 1, and the count is posted again.

**Answer.** The first posting is refused, naming DESK: 5 are missing and only 1 is on hand. The second is posted without a ledger
row. On hand 1.

Rules 20, 21, 23.

### EX-01-30 Goods leave between loading and counting

MAIN holds 100 DESK. Load stock into a count. Then 10 DESK are issued. The clerk counts and enters 88. Post the count.

**Answer.** On hand 88. The system held 90 when 88 was entered, so the ledger row is −2.

Rules 20, 21.

### EX-01-31 A count written on paper

MAIN holds 100 DESK. The clerk counts 97 and writes it down. An hour later 10 DESK are issued. After that the clerk loads stock into
a count, sets *counted at* to the time of the counting and enters 97. Post the count.

**Answer.** On hand 87. The system held 100 at counting time, so the ledger row is −3.

Rules 20, 21.

### EX-01-32 Two counts of the same goods

MAIN holds 100 DESK. Two clerks each start a count, add a line for DESK by hand and enter 97. A manager posts the first count, then
the second.

**Answer.** The first writes −3. The second is refused, naming DESK, because the first count has corrected it since. On hand 97.

Rule 22.

## Running low

### EX-01-27 Below the minimum

DESK in MAIN has minimum 20 and target 60. Run the check with 20 on hand, then with 19.

**Answer.** At 20 it is not low. At 19 it is low and the suggestion is 41.

Rule 24.

### EX-01-28 Expired goods do not count

GLUE in MAIN has minimum 20 and target 60. MAIN holds 15 kg of a batch without expiry and 10 kg of a batch that expired on T−1. Run
the check.

**Answer.** Usable 15, low, suggestion 45. On hand is still 25.

Rule 24.

### EX-01-29 One notice for each time it runs low

DESK in MAIN has minimum 20 and target 60, and MAIN has a keeper. The hourly check runs with these quantities on hand, in this
order: 30, 19, 18, 18, 25, 19.

**Answer.** Two notices, at the first 19 and at the last 19.

Rule 25.

## Purchases, sales and costs without orders

### EX-01-33 Bought by the box, sold by the piece

A stock manager receives 2 boxes of SCREW into MAIN with the reason *purchase*, a supplier, the supplier's delivery note number and
a unit cost of 12.00. The box is then changed from 200 to 100 pieces. A clerk issues 30 pieces with the reason *sale* to a customer.

**Answer.** On hand 370. The receipt line keeps 200 base units per unit, base quantity 400 and 12.00 per box. The clerk sees the
receipt line without its cost.

Rules 2, 3, and the role table.

## More on quantities

### EX-01-34 Exactly half

OIL has another unit, *can*, that holds 1.0005 litres. Receive 1 can into MAIN.

**Answer.** On hand 1.001. Computed in floating point it would come out as 1.000.

Rule 2.

### EX-01-35 Quantities that are refused

Try to receive into MAIN, each on its own document: 0 DESK, −1 DESK, 1.0005 litres of OIL, 0.123456 US gallon of OIL, 0.0001 US
gallon of OIL.

**Answer.** All five are refused: not above zero, not above zero, more decimals than the item has, more than 5 decimals, rounds to
zero (0.000378541 litre). On hand 0.

Rules 1, 2.

### EX-01-36 Five hundred lines

An import creates a draft receipt with 501 lines. Post it, delete one line, post again. Separately, MAIN holds 750 combinations of
item and batch. Load stock into a new count, then into a second one.

**Answer.** The draft with 501 lines is refused and stays a draft; with 500 it is posted. The first count gets 500 lines, the second
the other 250.

Rules 10, 19.

### EX-01-37 Inactive items and warehouses

MAIN holds 10 DESK, SHOP holds 1. DESK is made inactive. Receive 1 DESK into MAIN. Issue 4 from MAIN. Make SHOP inactive. Issue the
1 DESK from SHOP, make SHOP inactive, then transfer 1 DESK from MAIN to SHOP.

**Answer.** The receipt is refused, the issue is posted. SHOP cannot be made inactive while it holds 1; after the issue it can. The
transfer is refused. MAIN 6, SHOP 0.

Rule 11.

## Two people at once

### EX-01-38 One movement reversed by two people

50 DESK are received into MAIN and 12 issued. Two managers press Reverse on the issue at the same moment.

**Answer.** One succeeds and the other is told that it has already been reversed. On hand 50, three ledger rows.

Rules 8, 18.

### EX-01-39 Two counts posted at once

As EX-01-32, but two managers post the two counts at the same moment.

**Answer.** One is posted, the other refused, naming DESK. On hand 97.

Rules 8, 22.

### EX-01-40 Two issues dated back at once

Into MAIN: receive 10 DESK on T−10 and 8 on T. At the same moment one user posts an issue of 5 dated T−4 and another an issue of 8
dated T−6.

**Answer.** One of the two is posted and the other refused, whichever comes first. On hand 13 if the 5 were posted, 10 if the 8
were. No day ends below zero.

Rule 14. Together they would leave −3 on T−4.

### EX-01-41 A line changed while its document is posted

MAIN holds 100 DESK. A draft issue has one line of 5. At the same moment one user posts it and another changes the line to 50.

**Answer.** The document is posted. Either the change is refused, the line says 5 and on hand is 95, or the change comes first, the
line says 50 and on hand is 50. Never one number on the document and another in the ledger.

Rule 8.

## More on counting

### EX-01-42 A movement entered late

MAIN has held 100 DESK since T−5 in the system, but 10 left yesterday and nobody entered it. The clerk counts and enters 90. Then
the issue of 10, dated T−1, is posted. A manager posts the count. The clerk empties the quantity, saves, counts again, enters 90,
and the count is posted again.

**Answer.** The first posting is refused, naming DESK. The second is posted without a ledger row. On hand 90. Without the refusal it
would be 80.

Rules 20, 22.

### EX-01-43 Broken goods written off between counting and posting

MAIN holds 100 DESK. The clerk counts and enters 97. A manager finds the 3 broken ones and posts an issue of 3 with the reason
*scrap*. Then the count is posted.

**Answer.** Refused, naming DESK. On hand 97.

Rule 22.

### EX-01-49 A paper count and a movement entered late

MAIN has held 100 DESK since T−5 in the system. 10 left on the morning of T−1 and nobody entered it. That evening the clerk counted
90 and wrote it down. On T the issue of 10, dated T−1, is posted. The clerk then enters the count with *counted at* on the evening
of T−1 and 90 DESK. The count is posted.

**Answer.** Refused, naming DESK. On hand 90. Without the refusal it would be 80.

Rule 22.

### EX-01-50 The reason is changed while a clerk posts

MAIN holds 10 DESK. A clerk's draft issue of 1 has the reason *sale*. At the same moment the clerk presses Post and, in a second
window, saves the reason *scrap*.

**Answer.** Either the document is posted as a sale and the change is refused, on hand 9, or the change comes first and posting is
refused, on hand 10. A clerk's posted scrap never exists.

Rule 8, and the role table.

### EX-01-44 A typing mistake in a count

MAIN holds 100 DESK. The clerk enters 79. Then 10 DESK are issued with the reason *sale*, dated T. The clerk sees the mistake and
corrects 79 to 97. The count is posted.

**Answer.** On hand 87. The correction keeps the counting time, when the system held 100, so the ledger row is −3.

Rules 20, 21.

### EX-01-51 Two counts that disagree

MAIN holds 100 DESK. Two clerks each start a count and add a line for DESK by hand; one enters 100, the other 97. A manager posts
the 100, then the 97. Separately, from the same start, the 97 is posted first.

**Answer.** First case: both are posted, one ledger row, −3. Second case: the 97 writes −3 and the 100 is refused, naming DESK. On
hand 97 in both.

Rules 21, 22.

## More on dates, batches and reversing

### EX-01-45 Reversing after things have changed

Receive 2 boxes of SCREW into MAIN. The box is changed from 200 to 100 pieces. Reverse the receipt. Separately, MAIN holds 20 DESK;
transfer 8 to SHOP, issue 3 from SHOP, and reverse the transfer.

**Answer.** The receipt's reversal takes out 400 and leaves 0 SCREW. The transfer's reversal is refused, because it needs 8 in SHOP
and 5 are there. DESK: MAIN 12, SHOP 5.

Rules 3, 6, 18.

### EX-01-46 Batches with the same expiry

MAIN holds GLUE: L7 3 kg received on T−3 and L5 3 kg received on T−2, both expiring T+30. A draft transfer to SHOP has one line of 4
kg without a batch. Fill in batches.

**Answer.** L7 3, L5 1.

Rule 17.

### EX-01-52 Filling in several lines

GLUE has another unit, *pail*, that holds 2.5 kg. L5, 3 kg, was received into SHOP on T−9 and transferred to MAIN on T−1. L7, 3 kg,
was received into MAIN on T−3. Both expire on T+30. A draft issue from MAIN has three lines: 1 kg of L7, 2 pails without a batch, 1
pail without a batch. Fill in batches.

**Answer.** Four lines: L7 1 kg, L5 3 kg, L7 2 kg, and 1 pail without a batch, unchanged.

Rule 17.

### EX-01-47 Closing and counting

MAIN holds 10 DESK. A manager tries to close through T+1, then closes through T. A clerk counts and enters 9, and the count is
posted. The manager adds a closing through T−1, and the count is posted again.

**Answer.** Closing through T+1 is refused. The count is refused while T is closed and stays a draft. After the second closing it is
posted: on hand 9.

Rules 12, 13, 23.

## Who may do what

### EX-01-48 The role table

MAIN holds 10 DESK. For each attempt a separate user holds only the named set.

| Who | Attempt | Answer |
|---|---|---|
| Employee | open the on-hand list; open the ledger; create a movement | yes; no; no |
| Stock clerk | post an issue of 1, reason *sale*; post an issue of 1, reason *scrap*; post a receipt of 1, reason *found* | yes; no; no |
| Stock clerk | reverse the posted issue; post a count; read the system's quantity on a count line | no; no; no |
| Stock clerk | edit a balance or a ledger row; set a draft's status to posted | no; no |
| Stock manager | post the scrap issue; reverse the clerk's issue; add a closing | yes; yes; yes |
| Stock manager | create an item; edit a balance | no; no |
| Master data | create an item; create a movement | yes; no |
| Administrator | edit a ledger row or a balance | no |

**Answer.** As in the table. On hand 9 at the end: 10, −1 sold, −1 scrapped, +1 reversed.

The role table.

## Before the first release

Added on 2026-12-24, after the second analysis of the design.

### EX-01-53 A movement reversed after the count

Receive 100 DESK into MAIN. A second receipt, of 10 DESK, is posted for goods that never came. A clerk counts and enters 100, and a manager posts the
count. Then the manager reverses the second receipt. Afterwards DESK is counted again, 100 is entered and the count is posted.

**Answer.** After the first count 100 on hand. The reversal is posted, on hand 90; its answer names the count, and DESK in MAIN is to
be counted again. The second count writes +10: on hand 100, and nothing is to be counted again. Ledger: +100, +10, −10, −10, +10.

Rules 18, 21, 22a.

### EX-01-54 A movement entered late after the count

MAIN has held 100 DESK since T−5. A clerk counts and enters 90, and the count is posted. Then an issue of 5, dated T, is posted, and
after it an issue of 10, dated T−1.

**Answer.** On hand 90, 85, 75. After the first issue nothing is to be counted again; the second marks DESK in MAIN and its answer
names the count.

Rules 14, 21, 22a.

### EX-01-55 A count posted the next day

MAIN has held 100 DESK since T−5. On T−1 a clerk enters 97 on a count, and after that an issue of 10 DESK, dated T−1, is
posted on the same day. On T a manager posts the count. Separately, the manager closes through T−1 before posting the count.

**Answer.** On hand 87. The ledger row of the count is −3, dated T−1, and the stock on T−1 is 87. With the closing the count is
refused and on hand stays 90.

Rules 13, 20, 23.

### EX-01-56 The differences before posting

MAIN holds 100 DESK and 400 SCREW. A clerk enters 1000 DESK and 398 SCREW. A manager presses Work Out Differences. The clerk corrects
DESK to 100, and the manager posts the count.

**Answer.** Before posting the manager reads: DESK 100 in the system, difference +900; SCREW 400 and −2. The clerk sees neither
number, the ledger has no new row, and on hand is unchanged. Posting writes one row, −2 SCREW. On hand 100 DESK and 398 SCREW.

Rules 20, 21, and the role table.

### EX-01-57 Other is a correction

MAIN holds 100 DESK. A clerk enters 103 on a count. The clerk posts a receipt of 3 DESK with the reason *other* and a note. A manager
posts the same receipt, first without the note, then with it. Then the manager posts the count.

**Answer.** The clerk is refused, and so is the manager without the note. With the note it is posted, on hand 103. The count is
refused, naming DESK. On hand 103.

Rule 22, the reasons, and the role table.

### EX-01-58 Made in the workshop

MAIN holds 100 SCREW. A clerk posts a receipt of 4 DESK with the reason *made* and an issue of 64 SCREW with the reason *used in
making*.

**Answer.** Both are posted. On hand 4 DESK and 36 SCREW, and the two ledger rows carry the two reasons.

The reasons, and the role table.

### EX-01-59 An expired batch and yesterday's date

T−1 is the last good day of batch L2, and MAIN has held 5 kg of it since T−5. A clerk posts an issue of 1 kg with the reason *sale*, dated T−1. A
manager posts the same issue. The clerk then posts an issue of 1 kg with the reason *returned to supplier*, dated T.

**Answer.** The clerk's sale is refused, 5 kg. The manager's is posted, 4 kg. The return is posted, 3 kg.

Rule 16.

### EX-01-60 A receipt reversed after more arrived

Receive 50 DESK into MAIN, issue 45, receive 45, and reverse the first receipt.

**Answer.** Posted. On hand 0. Ledger: +50, −45, +45, −50.

Rules 6, 18.

### EX-01-61 Gallons out of litres

Receive 3 US gallons of OIL into MAIN on one line. Issue 1 US gallon three times.

**Answer.** 11.356 litres come in and 3.785 go out each time. On hand 0.001 litre.

Rule 2.

### EX-01-62 A count that takes two days

MAIN has held 100 DESK and 400 SCREW since T−5. On T−1 a clerk enters 97 DESK on a count, and on T, in the same count, 398 SCREW. On
T a manager posts the count.

**Answer.** On hand 97 DESK and 398 SCREW. Two ledger rows: −3 DESK dated T−1 and −2 SCREW dated T. The stock on T−1 is 97 DESK and 400
SCREW.

Rules 20, 23.

### EX-01-63 The paper's time is corrected

MAIN holds 100 DESK. At 8:00 a clerk counts 97 and writes it down. At 12:00 an issue of 10 DESK is posted. The count is entered with
*counted at* 13:00, and a manager presses Work Out Differences. The manager then corrects *counted at* to 8:00, presses Work Out
Differences again and posts the count.

**Answer.** First 90 in the system and a difference of +7. With the new time both are empty again, then 100 and −3. Posting writes −3.
On hand 87.

Rules 20, 21.

### EX-01-64 Material that comes back

MAIN holds 100 SCREW. A clerk posts an issue of 64 SCREW with the reason *used in making*. 10 are left over, and the clerk posts a
receipt of 10 SCREW with the reason *brought back*.

**Answer.** Both are posted. On hand 46. Ledger: +100, −64, +10.

The reasons, and the role table.

### EX-01-65 An old count entered after a newer one

MAIN has held 100 DESK since T−5. On T−2 a clerk counts 97 and writes it down. On T−1 the desks are counted again, 100 is entered on
a count, and a manager posts it. On T the paper is entered on another count, with *counted at* on T−2, and the manager posts that.

**Answer.** The first count is posted without a ledger row. The second is refused, naming DESK. On hand 100.

Rules 20, 22.

### EX-01-66 A closed day and a line that agrees

MAIN has held 100 DESK and 400 SCREW since T−5. On T−1 a clerk enters 100 DESK and 398 SCREW on a count. On T a manager closes
through T−1, presses Work Out Differences and posts the count. Then the clerk empties SCREW, counts again and enters 398, and the
manager posts the count again.

**Answer.** Work Out Differences writes 100 and 0 for DESK, 400 and −2 for SCREW, and names SCREW. The first posting is refused,
naming SCREW, and on hand is unchanged. The second is posted with one ledger row, −2 SCREW dated T. On hand 100 DESK and 398 SCREW.

Rules 13, 20, 23.

## From the acceptance

Worked out for the acceptance of this stage from the design and the manual alone, before HotERP was started
([record](acceptance.md)); in EX-01-74 the first reversal was moved forward afterwards, for the reason given there. Several rules
meet in each. *Now* is what is on hand.

### EX-01-67 Half a gram, a changed can, and taking it back

VARNISH is kept in kg with 3 decimals; a can holds 1.005 kg. Receive into MAIN, on one receipt: line 1: 1.5 cans; line 2: 2.5 cans.
The can now holds 1.2 kg. Issue 1 can. Reverse the receipt. Reverse the issue, then reverse the receipt again.

**Answer.** Line 1 is 1.5075, exactly half: 1.508. Line 2 is 2.5125: 2.513. Now 4.021; 4 cans on one line would have been 4.020. The
issue takes 1.200: now 2.821. The first reversal of the receipt is refused: 4.021 asked, 2.821 on hand. After the issue is reversed
the receipt can be reversed; its lines take 1.508 and 2.513 back although a can holds 1.2 now. Now 0.

Rules 2, 3, 6, 18.

### EX-01-68 Quantities that are refused beside a good line

PAD is kept in pieces with 0 decimals; a bag holds 7.5. ROPE is kept in metres with 1 decimal; a roll holds 30.5. A receipt into MAIN
has the line 2 rolls of ROPE and one of these: (a) 3 bags of PAD; (b) 0.04 m of ROPE; (c) 2.25 m of ROPE; (d) 0.001 roll of ROPE;
(e) 4 bags of PAD.

**Answer.** (a) is 22.5 pieces: refused. (b) and (c) have more decimals than ROPE: refused. (d) is 0.0305 m and rounds to 0.0: refused.
In (a) to (d) nothing of the receipt is posted, the two rolls neither. (e) is posted: 30 PAD and 61.0 m of ROPE.

Rules 1, 2, 5.

### EX-01-69 A late entry is held to every day since

BOARD is kept in pieces. Posted in this order: receipt 84 into MAIN, T−9; transfer 37 from MAIN to SHOP, T−6; issue 29 from SHOP,
T−4; receipt 15 into MAIN, T−2. Now MAIN 62, SHOP 8. Then, one after the other: (a) issue 48 from MAIN, T−7. (b) issue 47 from MAIN,
T−7. (c) issue 9 from SHOP, T−5. (d) issue 8 from SHOP, T−6. (e) transfer 5 from MAIN to SHOP, T−8. (f) transfer 15 from MAIN to
SHOP, T−2. (g) reverse the receipt of 84.

**Answer.** (a) Refused although 62 are there: T−6 would end with 84 − 48 − 37 = −1. (b) Posted, T−6 ends with 0; now MAIN 15.
(c) Refused, 8 there. (d) Posted, on the day the boards came: SHOP ends T−6 with 29 and T−4 with 0; now SHOP 0. (e) Refused although
15 are there: T−6 would end with −5. (f) Posted, on the day the 15 came; now MAIN 0, SHOP 15. (g) Refused.

| End of | MAIN | SHOP |
|---|---|---|
| T−8 | 84 | 0 |
| T−7 | 37 | 0 |
| T−6 | 0 | 29 |
| T−4 | 0 | 0 |
| T−2 and T | 0 | 15 |

Rules 6, 9, 14, 18.

### EX-01-70 Filling in batches from two lines, and an expired batch

RESIN is kept in kg with 2 decimals, in batches; a tin holds 1.35 kg. On hand in MAIN:

| Batch | Expires | On hand | How it came |
|---|---|---|---|
| P | T+11 | 3.40 | received into MAIN, T−10 |
| Q | T+11 | 2.05 | received into SHOP, T−20; transferred to MAIN, T−5 |
| R | never | 6.00 | received into MAIN, T−30 |
| S | T−1 | 9.00 | received into MAIN, T−40 |
| U | T+40 | 1.10 | received into MAIN, T−3 |

A draft issue from MAIN, reason *sale*: line 1: 8 tins, no batch; line 2: 0.40 kg of U; line 3: 3.50 kg, no batch. Press Fill in
Batches, then Post. Delete the line that has no batch, and post.

Then for S: a clerk and a manager each try a sale of 1.00 dated T. A clerk posts 1.00 as *returned to supplier*. A clerk, then the
manager, posts a sale of 2.00 dated T−2. A clerk, then the manager, posts 0.50 as *scrap*. A clerk transfers 1.50 to SHOP.

**Answer.** The order is Q, which first came on T−20 though to the shop, then P, U, R; S has expired. Line 1 is 10.80 kg.

| Line | Batch | kg |
|---|---|---|
| 1 | Q | 2.05 |
| 2 | U | 0.40, unchanged |
| 3 | R | 1.35 |
| 4 | P | 3.40 |
| 5 | U | 0.70 |
| 6 | R | 4.65 |
| 7 | none | 2.15 |

The first posting is refused. Without line 7 it is posted, and only S is left, 9.00. Both sales dated T are refused. After the return
8.00. The late sale is refused to the clerk and posted by the manager: 6.00. So is the scrap: 5.50. After the transfer MAIN has 4.00
and SHOP 1.50.

Rules 2, 15, 16, 17, and the role table.

### EX-01-71 A count while people work, and what overtakes it

FILTER is kept in pieces. MAIN receives 113 as *opening stock*, T−3.

1. A clerk enters 108 on count K1. Afterwards a sale of 17 and a purchase of 6 are posted.
2. The manager presses Work Out Differences, then Post.
3. A sale of 4 is posted, dated T−1.
4. The manager posts 2 as *scrap*.
5. Count K2: 91 entered, posted.
6. The manager reverses the sale of 17.
7. Count K3: 90 entered. The manager posts 1 as *found*. Post K3. The quantity is emptied, saved, entered as 91 and saved. Post K3.

**Answer.**

1. Now 102.
2. In the system 113, difference −5. Now 97. The ledger row is −5, dated T.
3. Now 93. The answer names FILTER and K1, and FILTER is to be counted again.
4. Now 91, still to be counted again.
5. In the system 91, difference 0, no ledger row. No longer to be counted again.
6. Now 108. The answer names K2, and FILTER is to be counted again.
7. After the find 109. K3 is refused and names FILTER. After the new entry the system held 109 and the difference is −18. Now 91, and no
   longer to be counted again.

Rules 20, 21, 22, 22a.

### EX-01-72 More is missing than is left, and a paper's time changed and changed back

(a) MAIN holds 52 HINGE. 40 are entered on a count. 45 are sold. Post the count.

(b) MAIN holds 26 KNOB at the moment M. Then 9 are received. A count gets M as *counted at* and 24 as the quantity. Work Out
Differences. *Counted at* is changed to the present moment, Work Out Differences again, then back to M, then Post.

**Answer.** (a) The difference is −12 and 7 are left: refused, naming HINGE. Now 7. (b) First 26 and −2. When *counted at* changes both
are emptied; for the present moment they are 35 and −11. Back at M, Post writes 26 and −2. Now 33.

Rules 20, 23.

### EX-01-73 Taking back a transfer that only one of two counts has seen

MAIN holds 60 BRACKET, SHOP 3. SHOP is counted: 3, posted. 14 are transferred from MAIN to SHOP. MAIN is counted: 45, posted. The
transfer is reversed.

**Answer.** The count of SHOP finds no difference. After the transfer MAIN 46, SHOP 17. The count of MAIN takes 1 off: 45. After the
reversal MAIN 59, SHOP 3. Only MAIN is to be counted again: when SHOP was counted, the transfer had not been posted.

Rules 9, 18, 22a.

### EX-01-74 Closing and reopening

MAIN receives 70 TAPE, T−12. The manager closes through T−5 and reverses the receipt with the date T−12. Issue 5 dated T−5; issue 5
dated T−4. The manager adds a closing through T−8. Issue 6 dated T−7; issue 6 dated T−8. Reverse the receipt with the date T. A closing
through T+1.

**Answer.** The reversal is refused for its date alone, since all 70 are there. The first issue is refused, the second posted: 65. After
the earlier closing the issue dated T−7 is posted: 59. The one dated T−8 is refused. The reversal dated T is refused, because 59 are
less than 70. A closing after today is refused.

Rules 6, 12, 13, 18.

### EX-01-75 The last day of a batch, and what runs low

LACQUER is kept in kg with 1 decimal, in batches. MAIN holds 7.5 of batch U, which expires on T, and 9.0 of batch V, which expired on
T−1. The minimum is 10, the target 26. The hourly check runs. 2.5 of a batch without expiry are received, and the check runs. 0.1 of U
is issued, and the check runs.

**Answer.** 7.5 can be used: low, suggested 18.5, one notice to the keeper. Then exactly 10.0: not low, no suggestion. Then 9.9: low,
suggested 16.1, a second notice.

Rules 16, 24, 25.

### EX-01-76 Many issues of the same goods at once

MAIN holds 100 CASTOR. 40 people post an issue of 7 each at the same moment.

**Answer.** 14 are posted, 26 are refused because there is not enough, 2 are left.

Rules 6, 8.

### EX-01-77 The barcode has another owner by now

The item BOLT has the barcode 4001 and is deleted. The item NUT gets the barcode 4001. The owner of the installation restores
BOLT from the recycle bin. Then the barcode of NUT is emptied, and BOLT is restored once more.

**Answer.** The first time it is refused: 4001 belongs to NUT. The second time BOLT comes back with its barcode.

Rule 25a.

### EX-01-78 A counted line comes back

A draft count of MAIN has one line, 5 TAPE counted. The line is deleted, and the count is given the warehouse SHOP. The owner
restores the line. Then the count is given MAIN again, and the line is restored once more.

**Answer.** The first time it is refused, because the 5 were counted in MAIN. The second time the line is back with 5.

Rules 19, 25a.

### EX-01-79 A line whose document goes at the same moment

A draft movement of MAIN has two lines, 5 TAPE and 3 NUT. The line of TAPE is deleted. The owner restores it at the moment at
which somebody deletes the draft.

**Answer.** Either the line is back and the draft is deleted with it, or the line is refused because its document is gone. A
line without a document is never left.

Rule 25a.
