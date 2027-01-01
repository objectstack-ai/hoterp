# New examples for costs, margins, closing, the export and approvals

Worked out by hand from [`design.md`](../../design.md) on commit `41129ef`, before a test, the code or the text of an example of `examples.md` was
opened. Seen before: the headings of `examples.md` and the story of the company test. `D−20` is twenty days before the day of the run. All in USD unless
said. None of them has goods that go back to a supplier or a receipt that is reversed, and at every closing everything that was delivered to a
customer is billed: so none of the numbers depends on the two rules of [#796](https://github.com/objectstack-ai/hoterp/issues/796).

NEW-J to NEW-N are one company, in this order. NEW-O and NEW-P stand apart.

## NEW-J A receipt that is entered late (rules 73, 77, 80)

BOLT, without orders. D−40 opening stock 7 at 1.37. D−30 a purchase of 5 at 1.90, no supplier named; the same day 4 for own use, then 3 sold, no customer
named. D−20 the last 5 are scrapped.

| | Value |
|---|---|
| opening, bought | 9.59, 9.50 |
| own use | 19.09 × 4 ÷ 12 = 6.36 |
| sold | 12.73 × 3 ÷ 8 = 4.77 |
| scrapped | all that is left, 7.96; stock 0 is worth 0.00 |

Then a purchase of 2 at 3.005 from MILL, dated D−35, is posted: 6.01. Own use 25.10 × 4 ÷ 14 = 7.17; sold 17.93 × 3 ÷ 10 = 5.38; scrapped 12.55 × 5 ÷ 7 = 8.96; left
2 worth 3.59.

## NEW-K In euros, dearer, with tax that is a cost, a price reduction and freight (rules 55, 57, 74, 76)

One USD buys 0.90 EUR from D−60 and 0.92 EUR from D−6. A tax rate of 4 % counts as cost. KNOB is ordered from a supplier in EUR: 30 at 2.30, confirmed today.

| Day | What | Received 20 are worth | 8 sold | 12 left |
|---|---|---|---|---|
| D−12 | 20 come | (69.00 + 2.76) × 20 ÷ 30 = 47.84 EUR ÷ 0.92 = 52.00, expected | | |
| D−11 | 8 are sold, no customer named | 52.00 | 20.80 | 31.20 |
| D−8 | bill of the 20 at 2.36, *Accept difference*: 47.20 + 1.89 EUR | 52.44 + 2.10 = 54.54, final | 21.82 | 32.72 |
| D−5 | credit *price only* of 5.00 EUR, tax 0.20 | 54.54 − 5.56 − 0.22 = 48.76 | 19.50 | 29.26 |
| D−3 | a carrier's bill of 7.77 without tax; added cost of that line, by value | 56.53 | 22.61 | 33.92 |

The credit is 5.00 ÷ 0.92 = 5.43 and 0.22 tax in its own company amounts, but it takes 52.44 × 5.00 ÷ 47.20 = 5.56 and 2.10 × 5.00 ÷ 47.20 = 0.22 off the cost.

## NEW-L Two deliveries at two costs, two bills and two credits (rules 53, 57, 58, 79, 82)

LAMP: D−25 opening stock 10 at 4.00; D−20 a purchase of 10 at 5.00, no supplier named. A customer orders 12 at 9.99 less 5 %, tax 7.25 %. D−22 4 are delivered: 16.00. D−18 8 are
delivered: 74.00 × 8 ÷ 16 = 37.00. D−17 two bills, of 5 and of 7.

| | Amount | Tax | Cost | Margin |
|---|---|---|---|---|
| 5 | 47.45 | 3.44 | 53.00 × 5 ÷ 12 = 22.08 | 25.37 |
| 7 | 66.43 | 4.82 | 30.92 | 35.51 |

D−15 3 of the second delivery come back: 37.00 × 3 ÷ 8 = 13.88. Stock: 11 worth 50.88. D−12 they are credited, no replacement, on the bill of 7: 66.43 × 3 ÷ 7 = 28.47, tax
4.82 × 28.47 ÷ 66.43 = 2.07. The same day 2.50 are credited *price only* on the bill of 5, tax 0.18. The cost of one is now 39.12 ÷ 9:

| | Amount | Cost | Margin |
|---|---|---|---|
| 5 | 47.45 | 21.73 | 25.72 |
| 7 | 66.43 | 30.43 | 36.00 |
| credit of 3 | −28.47 | −13.04 | −15.43 |
| credit, price only | −2.50 | none | −2.50 |
| together | 82.91 | 39.12 | 43.79 |

## NEW-M Found, and nobody knows what it costs (rules 75, 78)

GLUE has never been here. D−14 3 are found (receipt, reason *found*): worth 0.00, listed under *Costs missing*. D−13 2 go out as samples: 0.00. A set cost of 2.225 each, dated D−9:
3 × 2.225 = 6.68. From D−9 on the samples cost 6.68 × 2 ÷ 3 = 4.45 and 1 is left at 2.23. On D−10 all of it is still worth 0.00. GLUE is not listed any more.

## NEW-N The books of these four, closed three times (rules 87 to 91, 95)

Settings: approve payments above 40.00, approve bills without goods above 7.00. D−2 the customer of NEW-L pays 88.00: 40.71 for the bill of 7, 47.29 for the bill of 5, whose last 0.92 is
written off as early payment discount. D−2 the supplier in EUR is paid 43.89 EUR from the account in USD, 47.71 as the bank shows it. Accounts can post neither that payment (47.71 is above
40.00) nor the carrier's bill (7.77 is above 7.00) before the accounts manager has approved; for the customer's payment nobody is asked.

Closed for stock through D−1, then for accounts through D−16, D−4 and D−1:

| | through D−16 | through D−4 | through D−1 |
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
| billed, not here; delivered, not billed | 0.00 | 0.00 | 0.00 |
| billed to customers, tax | 113.88, 8.26 | −30.97, −2.25 | 0.00 |
| billed by suppliers, tax | 0.00 | 47.01, 1.88 | 7.77 |
| receivables | 122.14 | 88.92 | 0.00 |
| payables | 0.00 | 43.89 EUR | 7.77 |
| money received, paid (account in USD) | | | 88.00, 47.71 |
| written off, discount | | | 0.92 |

(Bought through D−16: 9.50 + 6.01 of BOLT and 50.00 of LAMP. Sold: 5.38 + 53.00.)

**Export through D−4**, made after the second closing: 2 bills and 2 credits to customers, 1 bill and 1 credit from a supplier, no payment, 3 matches, no write-off, and two cost journals:

| | D−16 | D−4 |
|---|---|---|
| Stock | 40.59 debit | 45.37 debit |
| Own use, samples, scrap | 7.17, –, 8.96 debit | –, 4.45, – debit |
| Counts | | 6.68 credit |
| Opening stock | 49.59 credit | |
| Received, not billed | 6.01 credit | |
| Exchange rate of a credit | | 0.13 debit |
| Cost of goods | 1.12 credit | 43.27 credit |

By hand from the other side: 58.38 sold less 59.50 of purchases that no bill will ever come for in the app (9.50 and 50.00), and 5.62 sold less what the supplier's bill and credit book on
cost of goods, 54.54 − 5.65 = 48.89.

**Export through D−1**, after the third: 1 bill of a supplier, 2 payments, 3 matches, 1 write-off, and a journal: stock 4.66 debit, the account of freight 7.77 credit, cost of goods 3.11 debit.

**Then the paper of MILL comes**, dated D−4: 2 BOLT at 3.10 = 6.20 (the receipt said 6.01, so *Accept difference*). Its date is closed, so accounts are opened again through D−10; the two later closings count no
more. After the bill and the job: own use 7.23, sold 5.42, scrapped 9.03, left 3.61. Closing through D−1 is refused and names D−4. Through D−4, from D−15 on:
start 40.59, bought 48.95, own use −0.06, sold −5.66, samples −4.45, scrap −0.07, counts 6.68, end 85.98; received, not billed 0.00. Then through D−1: start 85.98, end 90.64. The next export has 1 bill of a
supplier, and for D−4 a journal of one entry: stock 0.02, own use 0.06, scrap 0.07 and received, not billed 6.01 debit, cost of goods 6.16 credit. That for D−1 has no rows.

## NEW-O Money in advance that was approved, and more money after it (rule 95)

Approve payments above 40.00. A purchase order of 10 at 6.35, tax 7.25 %: 63.50 + 4.60 = 68.10. An advance of 50.00 for it needs an approval because of its size; it is approved and posted. A second
draft of 20.00 for the order: 18.10 is left, so it is 1.90 above, needs an approval, and gets it. A third of 5.00 is posted without anybody being asked. Now 13.10 is left, and the second is above
by 6.90, more than the 1.90 that were approved: Post is refused, names the order, 13.10, 6.90 and 1.90, and the draft says *needed*. Approved once more, it is posted. Nothing is left on the order; one cent
more needs an approval.

## NEW-P Material that comes back from a work order (rules 78, 79)

STEEL: D−20 opening stock 10 at 3.33 = 33.30. A work order takes 7 on D−15: 23.31, 9.99 is left. D−14 5 are bought at 6.00: 8 worth 39.99. D−10 2 come back from the order: at what they left
at, 23.31 × 2 ÷ 7 = 6.66, not at the average of that day; 10 worth 46.65. D−9 1 more comes back: 23.31 less 6.66 = 16.65 for the 5 still out, so 3.33; 11 worth 49.98. What is made of it is worth 0.00 and stands under *Costs missing*, until
part 4C.

# What is made, and what others did for it (parts 4C and 5C)

Worked out on 29 December 2026 from rules 129 to 133 of stage 4 and 291 to 293 of stage 5, before their code was there. D is the day of the trial.

## NEW-Q A table of frames, and one table is sold before anything is finished (rules 129 to 132, 73, 77, 89)

Opening stock on D−20: 100 STEEL at 1.37 = 137.00 and 3 TOP at 18.25 = 54.75. FRAME: 4 STEEL, taken when reported; *Weld*, 7 minutes a piece, 47.00 an hour. TABLE: 1 FRAME and 1 TOP, taken when reported,
no operation. Order W1 is for 6 FRAME. The job runs after the Release: expected 24 × 1.37 = 32.88 and 42 minutes = 32.90.

| Day | Report on W1 | Takes | Minutes | Valued at |
|---|---|---|---|---|
| D−10 | 4 good, 1 scrapped | 20 STEEL, 27.40 | 40 = 31.33 | 32.88 × 4 ÷ 6 = 21.92 and 32.90 × 4 ÷ 6 = 21.93 |
| D−8 | 1 good | 4 STEEL, 5.48 | 9 = 7.05 | 5.48 and 5.48 |

The job runs. W2 for 2 TABLE is released and the job runs again: 5 FRAME are worth 54.81, so 2 of them 21.92; with the TOP 36.50 that is 58.42. Work 0.00. W2 reports 2 on D−9: 2 of the 4 FRAME there leave
at 43.85 ÷ 2 = 21.93, the TOP at 36.50. The TABLE come in at 58.42. One is sold on D−5: 29.21.

Work in progress now: W1 has cost 71.26, its output is valued at 54.81, so 16.45. W2 58.43 less 58.42 = 0.01.

Closed through D−1: start 0.00, opening stock 191.75, production 21.92 (113.23 made, 91.31 used), sold −29.21, end 184.46.

W1 and W2 are finished on D. W1 cost 32.88 and 38.38 for 5 good pieces: the first report is to carry 26.30 and 30.70, the last 6.58 and 7.68. Added, all dated D: 4.38 and 8.77; 1.10 and 2.20.
So from D on the 2 FRAME of D−9 are worth 57.00 ÷ 2 = 28.50, W2 cost 65.00, the TABLE 65.00 and the one that was sold 32.50. On D−1 all of it stands as before. Work in progress and losses are empty.
Left: 76 STEEL 104.12, 3 FRAME 42.76, 1 TOP 18.25, 1 TABLE 32.50, together 197.63. In the running period: start 184.46, production 16.46, sold −3.29.

## NEW-R Everything was scrap, and then one is made after all (rules 129 to 132, 79)

10 CLOTH at 2.15 on D−12. LAMP: 3 CLOTH by hand; *Sew*, 8 minutes a piece, 33.00 an hour. An order for 3. D−10 7 CLOTH are issued, 15.05. D−9 3 are scrapped in 25 minutes, 13.75. D−8 2 CLOTH come back,
15.05 × 2 ÷ 7 = 4.30. Before Finish the work in progress is 10.75 + 13.75 = 24.50. After Finish it is a loss in production of 24.50.

The order is reopened and released, 1 good in 10 minutes, 5.50. Expected for 3: 9 × 2.15 = 19.35, and 24 minutes = 13.20. The lamp comes in at 6.45 and 4.40. Finish: the order cost 10.75 and 19.25, all of it on the one
good lamp: 4.30 and 14.85 are added, it is worth 30.00. No loss is listed any more.

## NEW-S Lamps that are made again (rule 133)

D−10: 5 LAMP at 40.00 and 10 SOCKET at 1.15. An order for 2 LAMP, made without a bill, has 2 LAMP and 2 SOCKET as its materials, the LAMP issued by hand and the SOCKET taken when reported; *Repair*, 5 minutes a piece, 30.00 an hour. It is released, the job runs: expected 82.30 and 5.00.
On D−4 one LAMP is bought at 46.00, 2 are issued, then 2 are reported in 12 minutes. The two that went in are valued at the average of the evening before, 80.00, not at one with the purchase in it. The two that came out: 87.30.
Six are worth 120.00 + 46.00 + 87.30 = 253.30. On D−2 one is sold: 42.22.

Finish on D: it cost 82.30 and 6.00, so 1.00 of work is added, dated D. From D on the one sold is worth 254.30 ÷ 6 = 42.38. Left 5 LAMP worth 211.92 and 8 SOCKET worth 9.20.

## NEW-T Coated outside, in another currency, paid scrap, a dearer bill and a credit (rules 291 to 293, 74)

7 FRAME: *Weld* takes 3 TUBE a piece, 0.77 each; *Coat* is done outside; then *Pack*. No work center has a rate. The euro is at 1.095. *Weld* 7: 21 TUBE, 16.17. 7 COATING are ordered at 1.85 EUR, 12.95 EUR = 14.18.
The job runs: expected material 16.17, outside 14.18. All are sent. 4 good and 1 paid scrap come back: 14.18 × 5 ÷ 7 = 10.13. Then 2 good: 4.05.

| | *Pack* 4 | *Pack* 2 |
|---|---|---|
| expected, material and outside | 9.24, 8.10 | 4.62, 4.05 |
| after Finish | 10.78, 9.45 | 5.39, 4.73 |
| after the bill, 7 at 2.05 EUR = 15.71 | 10.78, 10.47 | 5.39, 5.24 |
| after a credit of 1.00 EUR, *price only* = 1.09 | 10.78, 9.75 | 5.39, 4.87 |

*Outside work received, not billed*: 14.18, after the bill 0.00. The six frames are worth 30.35 after Finish, 31.88 after the bill and 30.79 at the end. If the scrapped piece is not paid, 4 are kept and not 5: 14.18 × 4 ÷ 7 = 8.10.

## NEW-U A report is reversed after Finish (rules 130, 131)

20 BOARD at 6.10. TABLE: 2 BOARD, taken when reported; *Assemble*, 8 minutes a piece, 24.00 an hour. An order for 5: expected 61.00 and 16.00. D−6: 3 in 20 minutes, 36.60 and 9.60. D−5: 2 in 15 minutes, 24.40 and 6.40.
Finish: work cost 8.00 + 6.00 = 14.00, so −1.20 and −0.80 are added: 45.00 and 30.00.

The order is reopened, the report of D−6 reversed on D, the order released and finished. It cost 24.40 and 6.00. The report of D−5 gets 0.40 and is worth 30.40. The reversed report and its reversal are worth nothing
together, and their value rows add up to 3 and to −3 pieces. Left: 2 TABLE worth 30.40, 16 BOARD worth 97.60.
