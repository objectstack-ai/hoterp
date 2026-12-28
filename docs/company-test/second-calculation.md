# Second calculation of the company test, March 2027

By a session that had the steps of [`story.md`](story.md) without any answer, and did not see the first calculation. It differed in one pair of numbers and was
right: the freight of CT-25 also counts on 10 March for the 2 tops that went back, so *bought* is 425.08 and *sent back* 41.08, not 423.38 and 39.38.
Every other number that both have is the same. What it found unclear in the last section has been answered in the story since.

Worked out from the steps and the rules in the stage designs only. "R" = rule. Amounts in USD. A script was used only as a calculator.
Assumed: every document is dated the day of its step; the jobs (reservations R43, costs R80, plan R262) have run between the steps.

## 1. Monday 1 March

**CT-01** Possible (stock manager; opening stock is a correction). SCREW 1,000 = 50.00; TOP 2 = 36.00. Not inspected (R202).

**CT-02** Possible.

| Line | Net | Tax |
|---|---|---|
| 10 DESK x 300.00 | 3,000.00 | |
| 1 box SCREW | 15.00 | |
| 1 DELIVERY | 50.00 | |
| Total | 3,065.00 | 306.50 |

With tax 3,371.50. Deposit 30 % = 1,011.45. Reserved: SCREW 200 (free 800), DESK 0, all 10 wait.

**CT-03** Possible. 4 x 320.00 x 0.95 = 1,216.00; tax 121.60; total 1,337.60. Reserved 0, all 4 wait.

**CT-04** Four suggestions, none late, no messages, nothing under *could not be planned* or *Late for customers*.

| Item | Working | Kind | Quantity | Needed on | Start / order on | Ready on |
|---|---|---|---|---|---|---|
| DESK | 10 (19 Mar) + 4 (22 Mar), one window of 7 days, up to a multiple of 5 | make | 15 | 19 Mar | start 15 Mar | 19 Mar |
| FRAME | 15 | make | 15 | 15 Mar | start 8 Mar | 15 Mar |
| TOP | 15 - 2 in stock | order, MILL | 13 | 15 Mar | order 10 Mar | 15 Mar |
| TUBE | 15 x 2.4 x 1.05 = 37.8, multiple of 10 | order, METALCO | 40.0 | 8 Mar | order 5 Mar | 8 Mar |

SCREW is planned by level, so the plan does not look at it (R251). COATING is a service.

**CT-05** Two draft purchase orders:

| Supplier | Line | Net | Tax | Total | Expected on | Terms |
|---|---|---|---|---|---|---|
| MILL | 13 TOP x 20.00 | 260.00 | 26.00 | 286.00 | 15 Mar | 30 days |
| METALCO | 40 m TUBE x 3.00 | 120.00 | 12.00 | 132.00 | 8 Mar | 14 days |

**CT-06** Two draft work orders, no costs yet:

| Order | Start | Due | Planned materials | Planned minutes |
|---|---|---|---|---|
| 15 FRAME | 8 Mar | 15 Mar | TUBE 37.8 | Weld 100, Coat 0 |
| 15 DESK | 15 Mar | 19 Mar | FRAME 15, TOP 15, SCREW 126 | Assemble 470 |

## 2. The steps CT-07 to CT-45

### 3 March

**CT-07** Possible. Deposit open 1,011.45 (receivable -1,011.45). Money in needs no approval.

**CT-08** Possible. Both orders confirmed. Open: TOP 13, TUBE 40.0.

**CT-09** Possible. The draft holds 1 box SCREW (200) **and also the 1 DELIVERY**: a service goes on the first draft that has a line of its order (R36).
No DESK, because none is there. After posting: SCREW on hand 800, nothing reserved. SO-1 *partly* delivered; open 10 DESK. Worth 200 x 0.05 = 10.00.

### 8 March

**CT-10** Possible. TUBE T1 on hand 40.0, worth 120.00 (expected). Order all received.

**CT-11** Possible. To make 15, required TUBE 37.8, reserved 37.8. Coat: to order 15.

**CT-12** Possible. The draft has 37.8 without a batch. Posted: on hand 2.2, issued 37.8, worth 113.40 that day (117.18 after CT-19).

### 10 March

**CT-13** Possible. Weld: good 15, scrapped 1. Work 105 x 60 / 60 = 105.00. Coat ready 15.
Side effect: *needed* TUBE is now 37.8 x 16 / 15 = 40.32, so 40.4; still needed 2.6. The job may reserve the 2.2 in stock.

**CT-14** Possible. Order to COATCO: 15 COATING x 6.00 = 90.00 + 9.00 = 99.00; expected 15 March (due date of the order, last operation). On order 15.

**CT-15** Possible. One draft with 15 pieces and no materials. Sent 15, at the supplier 15. No stock moves.

**CT-16** Possible. TOP on hand 15, waiting 13, usable 2.

**CT-17** Possible only with a note on each row that is not OK (R206, R207).

| Row | Result |
|---|---|
| 25.0 | OK |
| 25.5 | OK, the limit is included |
| 24.4 | not OK |
| scratches | not OK |

Accepted 11, rejected 2. On hand 15, held 2, usable 13.

**CT-18** Possible. Return of 2 TOP. On hand 13, held 0, waiting 0. MILL's order: delivered 13, returned 2, to be replaced 2, open 2.
Worth 39.38 that day, both in and out (R78): (36 + 220) / 13 x 2. After the freight of CT-25 it is 41.08: (36 + 220 + 11) / 13 x 2.

**CT-19** 124.00 + 12.40 = 136.40. Post is refused first (3.10 is above 3.00, R71), possible after Purchasing accepts. Due 24 March. Owed to METALCO 136.40.
The tube receipt becomes 124.00; the issue 37.8 x 3.10 = 117.18; left 2.2 = 6.82.

### 15 March

**CT-20** Possible. *Receive* offers 15; the clerk types 14 good and 1 scrapped with the reason. FRAME on hand 14. COATCO's line: delivered 14, open 1.
At the supplier 0. Work order: made 14, open 1. Outside work 14 x 6.00 = 84.00 (expected).

**CT-21** Possible. *Return* offers 37.8, lowered to 1.8. TUBE on hand 4.0. Worth 117.18 x 1.8 / 37.8 = 5.58.

**CT-22** Possible, with 1 piece not made. The answer names COATCO's order, which still has 1 open. Material 111.60 + work 105.00 + outside 84.00 = **300.60**.

**CT-23** Possible. Open 0.

**CT-24** Possible. The inspection has 2 measured rows, not 3 (R205: not more than the quantity), and the scratches row.
TOP on hand 15, all usable. MILL's order: delivered 15, returned 2, net 13, open 0.

**CT-25** Possible. 260.00 + 13.00 = 273.00; tax 27.30; total 300.30; due 14 April. No *Accept difference*.
Freight by value on what is kept: first receipt (11 kept, 220.00) 11.00; second (2, 40.00) 2.00. TOP stock 256.00 + 40.00 + 13.00 = 309.00 for 15.

**CT-26** Possible. State: FRAME 14, TOP 15, TUBE 4.0, SCREW 800; no purchase or FRAME order open; DESK draft 14, due 19 March.
**0 suggestions, 0 messages**, nothing late:
- the draft covers 10 on 19 March and 4 on 22 March; FRAME 14 of 14 and TOP 14 of 15 come from stock;
- no *less needed*: what it covers, raised to a multiple of 5, is 15, not below 14;
- no *still a draft*: 19 March less 4 days is 15 March, which is today and not before it.

**CT-27** Possible, nothing short. Required and reserved: FRAME 14, TOP 14, SCREW 14 x 8 x 1.05 = 117.6, so 118. Planned minutes 440.
Expected cost: material 594.90, work 330.00.

### 17 March

**CT-28** Possible. Takes FRAME 10, TOP 10, SCREW 118 x 10 / 14 = 84.3, so 85. Left: FRAME 4, TOP 5, SCREW 715. Work 240.00.
10 desks wait at the operation; none in stock.

**CT-29** Possible. 9 DESK into stock, 1 held at the operation.

**CT-30** Possible. The 1 passes; DESK on hand 10, held 0.

**CT-31** Possible. Takes FRAME 4, TOP 4, SCREW 33. Left: FRAME 0, TOP 1, SCREW 682. Work 86.25. DESK on hand 14.
After the job: 10 reserved for SO-1, 4 for SO-2.

**CT-32** Possible. Made 14, open 0. Material: FRAME 300.60 + TOP 288.40 + SCREW 5.90 = 594.90. Work 326.25. **921.15**.

### 19 March

**CT-33** Possible. After the delivery DESK 10; after the reversal 14, SO-2 open 4 again. The reversal gives back no reservation (R40); the job takes the 4 again.

**CT-34** Possible. The draft offers 10, lowered to 6. DESK on hand 8. SO-1: delivered 6, open 4, reserved 4. SO-2: reserved 4.

**CT-35** Possible. 1,800.00 + 15.00 + 50.00 = 1,865.00; tax 186.50; total 2,051.50; due 18 April. Deposit 1,011.45 used, 0 left. Open **1,040.05**.

### 22 March

**CT-36** Possible. DESK on hand 4, then 0. Both orders all delivered.

**CT-37** Possible.

| Bill | Net | Tax | Total | Due |
|---|---|---|---|---|
| SO-1, 4 DESK | 1,200.00 | 120.00 | 1,320.00 | 21 April |
| SO-2, 4 DESK | 1,216.00 | 121.60 | 1,337.60 | 21 April |

**CT-38** Possible after *Accept difference* (6.50 above 6.00); the closed order may be billed. 100.10, due 21 April.
FRAME order 300.60 + 7.00 = **307.60**; DESK order 921.15 + 7.00 = **928.15**, dated 22 March.

### 24 March

**CT-39** Possible. DESK on hand 1, waiting 1, usable 0. SO-2: delivered 4, returned 1, open 0. Worth 265.18 / 4 = 66.295, so 66.30.

**CT-40** Possible. Held 1, then scrapped; DESK on hand 0. Worth 66.30. *Scrap* needs no note (R213).

**CT-41** Possible. To credit 1: 1,216.00 / 4 = 304.00; tax 30.40; total 334.40. Matched with the bill, which has 1,003.20 open.

**CT-42** Possible. NORTH: 1,040.05 + 1,320.00 = 2,360.05, open 0. SOUTH: 1,003.20 - 1,000.00 = **3.20** open.

**CT-43** Possible, no approval (136.40 is not above 250.00). METALCO open 0.

**CT-44** Possible as told. 294.29 is above 250.00, so Post waits for the approval. 294.29 + 6.01 = 300.30; MILL open 0. Accounts may write off this reason on a bill (R64).

### 26 March

**CT-45** Possible. System 682, counted 680, difference -2, worth 34.10 x 2 / 682 = 0.10. SCREW 680 = 34.00.

### 1 April

**CT-46** Refused: stock is not closed through 31 March (R87). Nothing is stored.

**CT-47** Possible in this order, when the costing job has run since the last posting (R88).

**CT-48** Refused when posted: 30 March is in the closed period (R13). The draft can be saved.

**CT-49** Possible.

## 3. Stock value

Value at the end of the day, from the documents dated through that day (R73).

| March | SCREW | TOP | TUBE | FRAME | DESK | Total |
|---|---|---|---|---|---|---|
| 1 | 50.00 | 36.00 | 0 | 0 | 0 | 86.00 |
| 3 | 40.00 | 36.00 | 0 | 0 | 0 | 76.00 |
| 8 | 40.00 | 36.00 | 6.60 | 0 | 0 | 82.60 |
| 10 | 40.00 | 256.00 | 6.82 | 0 | 0 | 302.82 |
| 15 | 40.00 | 309.00 | 12.40 | 300.60 | 0 | 662.00 |
| 17 | 34.10 | 20.60 | 12.40 | 0 | 921.15 | 988.25 |
| 19 | 34.10 | 20.60 | 12.40 | 0 | 526.37 | 593.47 |
| 22 | 34.10 | 20.60 | 12.40 | 0 | 0 | 67.10 |
| 24 | 34.10 | 20.60 | 12.40 | 0 | 0 | 67.10 |
| 26 | 34.00 | 20.60 | 12.40 | 0 | 0 | 67.00 |

Quantities on 26 March: SCREW 680, TOP 1, TUBE 4.0.

**Cost of the work orders**

| Order | | Material | Work | Outside | Total |
|---|---|---|---|---|---|
| FRAME (14) | 17 March | 111.60 | 105.00 | 84.00 | 300.60 |
| | 22 March | 111.60 | 105.00 | 91.00 | 307.60 |
| DESK (14) | 17 March | 594.90 | 326.25 | 0 | 921.15 |
| | 22 March | 601.90 | 326.25 | 0 | 928.15 |

The coating is inside the DESK order's material, because it came with the FRAME. Work of DESK: 320 min = 240.00 and 115 min = 86.25 at 45.00.

**What each movement is worth at the end of the month**

| Movement | Working | Value |
|---|---|---|
| 3 Mar, 200 SCREW | 200 x 0.05 | 10.00 |
| 19 Mar, 4 DESK by mistake | out, and the same back in | 265.19 and 265.19 |
| 19 Mar, 6 DESK, SO-1 | 928.15 x 6 / 14 | 397.78 (530.37 left) |
| 22 Mar, 4 DESK, SO-1 | 530.37 x 4 / 8 = 265.185 | 265.19 |
| 22 Mar, 4 DESK, SO-2 | the rest | 265.18 |
| 24 Mar, return of 1 | 265.18 / 4 = 66.295 | 66.30 |
| 24 Mar, scrap of 1 | | 66.30 |

On 19 March itself, before COATCO's bill, the first two were worth 263.19 and 394.78.

## 4. Margins (R82)

SO-1 DESK line: (397.78 + 265.19) / 10 = 66.297 each. SO-2 DESK line: (265.18 - 66.30) / 3 = 66.2933 each.

| Line | Net | Cost | Margin |
|---|---|---|---|
| Bill 1, 6 DESK | 1,800.00 | 397.78 | 1,402.22 |
| Bill 1, 1 box SCREW | 15.00 | 10.00 | 5.00 |
| Bill 1, DELIVERY | 50.00 | 0.00 | 50.00 |
| Bill 2, 4 DESK | 1,200.00 | 265.19 | 934.81 |
| Bill 3, 4 DESK (SO-2) | 1,216.00 | 265.17 | 950.83 |
| Credit, 1 DESK | -304.00 | -66.29 | -237.71 |
| **Total** | **3,977.00** | **871.85** | **3,105.15** |

## 5. March closed

### Month in figures (R89), from the beginning through 31 March

| Line | Amount | Working |
|---|---|---|
| Stock at the start | 0.00 | |
| Opening stock | 86.00 | 50.00 + 36.00 |
| Bought | 425.08 | TUBE 124.00; TOP 220.00 + 41.08 + 40.00 |
| Sent back to suppliers | -41.08 | see ambiguity 24 |
| Added cost | 13.00 | |
| Sold | -871.85 | 10.00 + 928.15 - 66.30 |
| Scrap | -66.30 | |
| Counts | -0.10 | |
| Production | 522.25 | made 307.60 + 928.15, used 111.60 + 601.90 |
| Own use, samples, other, brought back | 0.00 | |
| **Stock at the end** | **67.00** | |

Check of production: work 105.00 + 326.25 and outside work 91.00 = 522.25.

| Line | Amount |
|---|---|
| Received, not billed / billed, not here | 0.00 / 0.00 |
| Outside work received, not billed / billed, not received | 0.00 / 0.00 |
| Delivered, not billed, at cost / at price | 0.00 / 0.00 |
| Billed to customers, less credits | 3,977.00 (4,281.00 - 304.00) |
| Tax of customers, 10 % | 397.70 (428.10 - 30.40) |
| Billed by suppliers | 488.00 (124.00 + 273.00 + 91.00) |
| Tax of suppliers, 10 % | 48.80 (12.40 + 27.30 + 9.10) |
| Credited by suppliers for goods | 0.00 |
| Opening items; settled outside | 0.00; 0.00 |
| Money received | 4,371.50 (1,011.45 + 2,360.05 + 1,000.00) |
| Money paid | 430.69 (136.40 + 294.29) |
| Write-offs, early payment discount, USD | 6.01 (a supplier's bill) |
| Receivables at the end | 3.20 |
| Payables at the end | 100.10 |
| Deposits of customers / to suppliers | 0.00 / 0.00 |

Loss in production and work in progress: 0.00.

### Who owes what, and ageing

| Party | Open | Due | On 31 March | On 30 April |
|---|---|---|---|---|
| SOUTH owes us | 3.20 | 21 April | not due | 1 to 30 days (9 days) |
| We owe COATCO | 100.10 | 21 April | not due | 1 to 30 days (9 days) |

NORTH, METALCO and MILL: 0.00.

### Cost journal (R91), dated 31 March

| Entry | Debit | Credit |
|---|---|---|
| Stock | 67.00 | |
| Scrap | 66.30 | |
| Count differences | 0.10 | |
| Cost of goods (the rest) | 487.85 | |
| Opening stock | | 86.00 |
| Production | | 522.25 |
| Added cost, on the account of the freight line | | 13.00 |
| **Total** | **621.25** | **621.25** |

No change of *received, not billed* or *billed, not here*. Goods sent back: 41.08 less 41.08 = 0.00, so nothing on that line.
Checks: goods bills 384.00 + 487.85 = 871.85, the cost of what was sold. Freight 13.00 - 13.00 = 0.
Production 91.00 (COATCO's bill) - 522.25 = -431.25, the work, set against wages.

### The export

| What | How many |
|---|---|
| Bills to customers | 3 |
| Bills from suppliers | 3 |
| Credits | 1 (to a customer) |
| Payments | 5 (3 received, 2 paid) |
| Matches | 7: deposit with bill 1; credit with SOUTH's bill; NORTH's payment with 2 bills; SOUTH's payment; METALCO; MILL |
| Write-offs | 1 (6.01) |
| Cost journals | 1 |
| Customers / suppliers named | 2 / 3 |

## 6. Where the story is ambiguous, contradicts a rule or needs something it does not name

**Would stop or change a step**

1. **CT-17, notes.** Finish is refused while a row that is not OK has no note (R206, R207). Two rows need one; the story names none.
2. **CT-09, the service.** *Deliver* also puts the DELIVERY on this draft (R36). The story speaks of screws only. The 2,360.05 of CT-42 fits only if the service is delivered and billed.
3. **FRAME bill, "supplier COATCO".** A bill of materials has no supplier for an operation (R271). It comes from the work center of *Coat*, or is typed on the work order. The story names no work center for *Coat*. Without a supplier CT-11 is refused.
4. **CT-19, CT-25, CT-38, supplier's number.** Post needs the supplier's bill number (R69); none is named.
5. **CT-42, SOUTH.** The story does not say that the 1,000.00 names the bill. Without a line it stays open as money not used (R63): ageing then shows 1,003.20 and -1,000.00, and there are 6 matches.
6. **CT-46 is refused** (R87), and the story does not say so.
7. **CT-48 is refused** (R13), and the story does not say so, nor which kind of receipt it is. The draft can be saved. A receipt for an order would also find nothing open (R35).
8. **CT-26 to CT-47, the jobs.** Results need the jobs to run between steps: reservations (R43), costs (R80, R88), plan (R262). CT-47 is refused until the costing job has run after the last posting. The story does not say that time passes.

**Settings and data the story does not name**

9. Main warehouse for planning (R252); without it nothing is planned. Also *we get it by* on each planned item (R251).
10. Preferred supplier of TOP and TUBE, and supplier prices for TOP, TUBE and COATING (R28, R263). "Bought from" is read as both.
11. Prices of the sales lines, or a price list (R28). Without a price Confirm is refused.
12. A money account for CT-07 and CT-42 to CT-44, and a bill category with an account for the freight of CT-25 (R91).
13. *Approve bills without goods above* (R95) must stay empty; at a limit of 14.29 or less the freight, 14.30 with tax, would need approval.
14. Where the 10 % is set (R53). If only on items, the freight line has no tax, and 300.30 does not come out. It has to be on MILL or typed.
15. DELIVERY has to be in another item group than COATING, which has the account of production (R293).
16. The bench and the welding place need their rates before the reports are posted (R129).

**Unclear, but the figures stand**

17. **CT-02.** "Promised on 19 March" may mean all lines or DESK only. No figure changes: SCREW and services are not planned.
18. **CT-13, scrap raises the need.** After it 2.6 m TUBE are still needed (5.1 after CT-20, 6.9 after CT-21) and only 2.2 are in stock. The nightly plan before CT-22 would suggest 10 m TUBE, late (R254, R262). It is gone at CT-26.
19. **CT-13 and CT-21, metres.** 16 frames at 2.4 m use 38.4 m, but 37.8 were issued and 1.8 come back. No rule refuses it, since TUBE is issued by hand; in a real shop it cannot be.
20. **CT-20, scrap not paid.** The story relies on *scrapped pieces are paid* being off, the default (R272, R276). Otherwise delivered is 15 and nothing is open to close in CT-23.
21. **CT-20, CT-21 and CT-34, lowered drafts.** The drafts offer 15, 37.8 and 10. The story says "lowered" only for CT-34.
22. **CT-24, "all rows OK".** There are 2 measured rows, not the plan's 3 (R205).
23. **CT-25, freight "on both receipts, by value".** The value is that of what each receipt still keeps: 11 and 2 pieces, not 13 and 2 (R76). This gives 11.00 and 2.00. The date of the cost entry is not named; 15 March is assumed.
24. **CT-18, value of the goods sent back.** By R78 they come in and leave at the average without them: 39.38, and 41.08 once the freight is there. Read simply, one would expect 40.00 or 39.47. This moves *bought* and *sent back* by the same amount; stock and journal stay.
25. **CT-30, "after repair".** No minutes are reported for the repair, so it costs nothing (R213).
26. **CT-33, reservation.** The reversal does not give SO-2 its reservation back (R40). Until the job has run SO-2 holds nothing; the stock is enough either way.
27. **CT-36 and CT-38, same day.** COATCO's bill is dated the day the last desks leave, so its 7.00 is in the cost of what was sold (R73, R131). Dated later, the figures of 22 March would be lower.
28. **CT-40, "transport damage".** The reason in the rules is *damaged on the way*. "Noted" can mean the text *what is wrong*; *Scrap* itself needs no note (R213).
29. **CT-45.** Only SCREW is counted. If *Load stock* is used, TOP and TUBE stay empty and are skipped (R21).

**Roles.** I found no step given to a role that may not do it. The closest cases, all allowed: Sales presses *Deliver* and the clerk posts (CT-09); Production makes drafts of issue, *Send* and return and the clerk posts (CT-12, CT-15, CT-21); the clerk posts the return to MILL (CT-18) and SOUTH's return (CT-39); Accounts posts the added cost (CT-25) and writes off the discount (CT-44); Accounts makes the export (CT-49).
