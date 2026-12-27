# New examples of the acceptance

Worked out by hand, with a pocket calculator's help for the products, from [`design.md`](../design.md) and the user manual, before any test or any code of bills and
payments was opened and before HotERP was started. Of `examples.md` only the headings, the examples 1 to 6 and the last two had been seen, by accident while looking for how it is
written. The answers are not touched afterwards: where the app gives another number, the record says so.

**T** is today. The company currency is USD, no tax and no terms unless named, documents dated T unless a day is given. Every example has a customer or supplier of its own.

## NEW-A A bill with two rates is credited until nothing is left of one line (rules 53, 57, 58)

7 DESK at 213.45 less 3.5 % and 11 STOOL at 37.77, both with 8.875 % tax, and 3 LAMP at 59.99 with 4 %. All delivered, *Bill*, posted.

| | What | Answer |
|---|---|---|
| 1 | The bill | 1,441.85 + 415.47 + 179.97 = 2,037.29. Tax 164.84 (of 1,857.32) and 7.20. Total 2,209.33 |
| 2 | 2 DESK come back, not to be replaced. *Credit*, posted | 411.96, tax 36.56 (of the 127.97 that belong to the desks), together 448.52. Open 1,760.81 |
| 3 | *Credit* on the bill with *Price Only*, 100.00 for the desks | tax 8.88, together 108.88. Open 1,651.93 |
| 4 | the other 5 come back. *Credit*, posted | 929.89, tax 82.53, together 1,012.42. Open 639.51 = 415.47 + 36.87 + 179.97 + 7.20 |
| 5 | *Credit* once more on the order | nothing to credit |

## NEW-B A payment with a credit and a discount comes back (rules 57, 62 to 64, 68, 84)

A customer owes 412.35 (due T − 20), 1,268.90 (due T − 5) and 77.77 (due T + 10), and has a goodwill credit of 93.15. They pay 1,500.00. Lines in this order: 1,250.00 for the
second bill and 18.90 written off as *early payment discount*; 343.15 for the first bill; 93.15 of the credit.

| | What | Answer |
|---|---|---|
| 1 | Post | second bill 0.00, first 69.20, third 77.77, credit 0.00, nothing left of the payment. The credit went to the second bill: 93.15 of it, and 1,156.85 of the payment. Owed 146.97 |
| 2 | The same with 1,250.01 on the first line | refused, the lines come to 1,500.01 |
| 3 | Reverse the payment | 412.35, 1,268.90, 77.77 and −93.15 are open again. Owed 1,665.87 |
| 4 | Statement | bills 1,759.02, credit −93.15, payment −1,500.00, written off −18.90, the last two once more with the other sign. End 1,665.87 |

(2 is tried before 1.)

## NEW-C A deposit for a bill, a part of a bill, and back (rules 53, 59, 61 to 63, 67)

9 DESK at 155.55 with 7 % tax: 1,399.95 + 98.00 = 1,497.95. Deposit 40 %: 599.18. The customer pays 700.00: 599.18 for the order, the rest without a word.

| | What | Answer |
|---|---|---|
| 1 | 3 are delivered and billed | 466.65 + 32.67 = 499.32, open 0.00. Deposit left 99.86. The 100.82 without a word are not touched |
| 2 | 4 are delivered and billed, with freight 35.00 without tax | 622.20 + 43.55 + 35.00 = 700.75. The deposit goes in, open 600.89 |
| 3 | the order is closed, the second bill reversed | deposit −99.86 is open again and stands under *Deposits to Give Back* |
| 4 | 200.68 are paid back, for the deposit and for the 100.82 | nothing is open |

## NEW-D A paper in euros, three cents off, and too many (rules 55, 57, 69 to 72)

One USD buys 0.92 EUR. A supplier who bills in EUR: 40 PANEL at 12.345 less 2 %, tax 19 %. 25 are received.

| | What | Answer |
|---|---|---|
| 1 | *Bill* | 25, 302.45 + 57.47 = 359.92 |
| 2 | The paper has 30 and 431.93. The quantity is changed | 362.94 + 68.96 = 431.90. Post is refused, the paper has 431.93 |
| 3 | The amount of the line is typed as 362.97 | tax 68.96, together 431.93. Posted, nobody has to accept. 469.49 USD. 5 *billed, not here* |
| 4 | A second paper: 12, 145.18 + 27.58 = 172.76 | refused, 42 of 40. After *Accept Difference* by Purchasing it is posted. 17 *billed, not here* |
| 5 | 3 go back, no replacement. The order is closed. *Credit* | 20: 12 from the second bill, 145.18, and 8 from the first, 96.79. Tax 27.58 and 18.39. Together 287.94 |
| 6 | Posted | owed 316.75 EUR = 431.93 + 172.76 − 287.94. Billed 22, nothing *billed, not here* |

## NEW-E To the cent of the limit (rule 85)

A customer has a limit of 5,000.00. One USD buys 0.92 EUR. They have an *opening* bill of 1,234.56 and one of 500.00 EUR (543.48), a confirmed order of 8 DESK at 210.00 with 7 % tax, of which 3 are
delivered and not billed (674.10) and 5 are open (1,123.50), and a deposit of 300.00 for it. Together 3,275.64.

| | What | Answer |
|---|---|---|
| 1 | Confirm a second order of 1 CABINET at 1,724.37 | refused: 5,000.01 |
| 2 | The price is lowered to 1,724.36 | confirmed: 5,000.00 is not above |
| 3 | *Credit Limits* | used 5,000.00, 100 % |
| 4 | The 3 are billed | still 5,000.00; the deposit is used by the bill |

## NEW-F What was open at the end of November (rules 54, 65, 66, 83)

Terms: 45 days from the end of the month. Bills without goods: F1 of 14 October 2026, 318.42; F2 of 31 August, 904.10; F3 of 1 September, 65.05, with 3 September typed as its due date. On 20 November the customer
pays 500.00 for F2.

| | What | Answer |
|---|---|---|
| 1 | Due | F1 15 December, F2 15 October, F3 3 September |
| 2 | *Ageing* on 30 November | not due 318.42; 31 to 60 days 404.10 (46 days); 61 to 90 days 65.05 (88 days). Together 787.57 |
| 3 | The match is undone today. *Ageing* on 30 November | as before |
| 4 | *Ageing* today (26 or 27 December) | 1 to 30: 318.42. 61 to 90: 904.10. More: 65.05. Not used yet −500.00. Together 787.57 |

## NEW-G What is set off first (rules 64 to 66)

Open: bills 250.50 (due T + 5) and 130.25 (due T − 3); a credit 61.10 of T − 1; 90.00 of T − 2 paid without a word; a deposit of 200.00, paid T − 4 for a confirmed order. All five are ticked, *Match*.

| | What | Answer |
|---|---|---|
| 1 | *Match* | 130.25 takes 90.00 and 40.25 of the credit. 250.50 takes 20.85 of the credit and 200.00 of the deposit: 29.65 stay open |
| 2 | Accounts writes off 4.65 of it as *small difference* | refused |
| 3 | the accounts manager does | 25.00 open |
| 4 | Accounts undoes the match with the deposit | 225.00 and −200.00 open |
| 5 | Accounts undoes the write-off | refused |

## NEW-H Two bills and a credit in one payment, from a euro account (rules 27, 55, 60, 62, 63, 70)

A supplier has bills of 640.20 and 215.15 and gave a credit of 96.35. Of the second bill nothing has come yet. All three are ticked, *Pay* from an account in EUR.

| | What | Answer |
|---|---|---|
| 1 | *Pay* | one draft of 759.00 USD with three lines. The answer names the goods of the second bill as not here |
| 2 | Post | refused, the amount in EUR is missing |
| 3 | with 698.28 EUR | posted, nothing is owed |
| 4 | A customer billed in JPY (one USD buys 151.37): 3 VASE at 1,234.5 less 7.5 %, tax 8 % | 3,426 + 274 = 3,700 JPY, 24.44 USD |
| 5 | An *opening* bill of 100.5 JPY for them | refused |

## NEW-I Two deliveries, a promise withdrawn (rules 52, 58, 59)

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

## NEW-J Seventeen people take the last of one bill (rule 63, *How it is posted*)

A bill of 1,000.00. Seventeen people each have a draft payment of 75.00 for it and post at the same moment.

**Answer.** Thirteen are posted, four refused. 25.00 are open. The payments posted have nothing left over.
