# Second calculation of the company test, March 2027

By a session that had the steps of [`story.md`](story.md) without any answer, and saw no other calculation. All numbers are those of the story, in both sets. An
earlier session had done the same with the first draft; it found that the freight of CT-25 also counts for the 2 tops that went back (41.08, not 39.38).
What the last section calls unclear is answered in the story now, or changes no number.

Worked out only from the steps and the numbered rules. No design, source, test or earlier calculation was read. Amounts in USD.
*Rule 73 days*: the value on a day is what the documents dated through that day give.

Taken as given: orders reserve *when confirmed*; percentages *may exceed* and *may make more by* are 0; *reserve at most n days ahead* is empty; the jobs of rules 43, 80 and 262 run between the steps; COATING, DESK (bill) and the other settings are as the steps say.

## 1. CT-01 to CT-06

**CT-01** Allowed: opening stock is a correction, for the stock manager. SCREW 1,000 = 50.00, TOP 2 = 36.00. The 2 TOP are not inspected (rule 202).

**CT-02** Net 3,000.00 + 15.00 + 50.00 = 3,065.00; tax 306.50; total 3,371.50; deposit 30 % = 1,011.45. Reserved: 200 SCREW; DESK 0 (none there); services never.

**CT-03** 4 × 320 × 0.95 = 1,216.00; tax 121.60; total 1,337.60. Reserved 0. No deposit.

**CT-04** Production may press *Calculate*. Today is 1 March.

| Item | Need | Suggestion |
|---|---|---|
| DESK | 10 on 19 March, 4 on 22 March (inside 7 days) = 14 | **make 15** (multiple of 5), needed 19 March, start 15 March, ready 19 March |
| FRAME | 15 on 15 March | **make 15**, needed 15 March, start 8 March, ready 15 March |
| TOP | 15 on 15 March, 2 in stock | **order 13** from MILL, needed 15 March, order 10 March, ready 15 March |
| TUBE | 15 × 2.4 × 1.05 = 37.8 on 8 March | **order 40** (multiple of 10) from METALCO, needed 8 March, order 5 March, ready 8 March |

SCREW is planned by level and COATING is a service: nothing. None late, none *for the minimum only*. **Messages: none** (nothing is on order). *Late for customers*: none. *Could not be planned*: none.

**CT-05** Two draft purchase orders, dated 1 March:

| Order | Line | Net | Tax | Total | Expected on |
|---|---|---|---|---|---|
| MILL | 13 TOP at 20.00 | 260.00 | 26.00 | 286.00 | 15 March |
| METALCO | 40 m TUBE at 3.00 | 120.00 | 12.00 | 132.00 | 8 March |

**CT-06** Two draft work orders, warehouse MAIN, without a link to an order or to each other:

| Order | Start / due | Planned materials | Planned minutes |
|---|---|---|---|
| 15 DESK | 15 / 19 March | FRAME 15, TOP 15, SCREW 126 | Assemble 470 |
| 15 FRAME | 8 / 15 March | TUBE 37.8 | Weld 100, Coat 0 |

## 2. CT-07 to CT-53

"Yes" = the role may and the step works.

| Step | May / result | Numbers after it |
|---|---|---|
| CT-07 | Yes (rules 61 to 63) | deposit of NORTH 1,011.45 open |
| CT-08 | Yes | open: TOP 13, TUBE 40; cost rows 260.00 and 120.00 (rule 74) |
| CT-09 | Yes. Sales makes the draft, the clerk posts. By rule 36 the service DELIVERY goes on the same draft, so **both** 1 box SCREW and 1 DELIVERY are delivered | SCREW 800 on hand, 0 reserved for SO-1; SO-1 *partly*, 10 DESK open |
| CT-10 | Yes; a clerk may create the batch | TUBE 40.0 (T1), METALCO order open 0 |
| CT-11 | Yes | to make 15, TUBE required 37.8, reserved 37.8 |
| CT-12 | Yes: Production drafts, the clerk posts | issued 37.8; TUBE 2.2 |
| CT-13 | Yes | Weld good 15, scrapped 1; TUBE needed 37.8 × 16/15 = 40.32, up to 40.4, so still needed 2.6; the job reserves the 2.2 |
| CT-14 | Yes, Purchasing | 15 COATING at 6.00: 90.00 + 9.00 = 99.00; expected 15 March; on order 15 |
| CT-15 | Yes: Production drafts, the clerk posts. Pieces only, no line (rule 274) | sent 15, at the supplier 15 |
| CT-16 | Yes | TOP 15 on hand, **13 waiting**, usable 2; one inspection of 13; MILL order open 0 |
| CT-17 | Yes. 25.5 is OK (limit included); 24.4 and the scratches are not | accepted 11, **held 2**; usable 13 |
| CT-18 | Yes. Quality manager makes the draft, the clerk posts | TOP 13, held 0, hold decided; returned 2, to be replaced 2, **open 2** |
| CT-19 | First Post **refused, rule 71** (3.10 above 3.00). Purchasing accepts, Accounts posts | 124.00 + 12.40 = 136.40, due 24 March (14 days) |
| CT-20 | Yes. The receipt posts the report (rule 276) | FRAME 14 on hand; Coat good 14, scrapped 1; at the supplier 0; COATCO delivered 14, open 1; TUBE needed 42.9 |
| CT-21 | Yes: Production drafts (37.8 offered), the clerk posts 1.8 | TUBE 4.0; used 36.0 |
| CT-22 | Yes, without *Finish anyway* (nothing owed, some tube used). The answer names COATCO's order, 1 open | made 14 of 15; reservations free; Coat: 1 *not needed* |
| CT-23 | Yes | COATCO open 0, on order 0 |
| CT-24 | Yes. Thickness has 2 rows, not 3 (rule 205) | TOP 15 on hand, 2 waiting, then usable 15; MILL order received 15, returned 2, open 0 |
| CT-25 | Yes; no acceptance, no approval (that setting is empty). Accounts may post an added cost | 273.00 + 27.30 = 300.30, due 14 April; freight shares **11.00** (on 220.00) and **2.00** (on 40.00) |
| CT-26 | Yes | **no suggestions, no messages**, see below |
| CT-27 | Yes | required FRAME 14, TOP 14, SCREW 117.6, up to 118; all reserved |
| CT-28 | Yes | takes FRAME 10, TOP 10, SCREW 118 × 10/14 = 84.3, up to **85**. FRAME 4, TOP 5, SCREW 715; 10 DESK wait at the operation, 0 in stock |
| CT-29 | Yes | 9 DESK in stock (reserved for SO-1), 1 held |
| CT-30 | Yes | 10 DESK, all reserved for SO-1 |
| CT-31 | Yes | takes FRAME 4, TOP 4, SCREW 33. DESK 14 (10 for SO-1, 4 for SO-2), FRAME 0, TOP 1, SCREW 682 |
| CT-32 | Yes | made 14, open 0 |
| CT-33 | Yes, both. The reversal is dated 19 March | DESK 10, then 14. The reversal restores no reservation (rule 40); the job of rule 43 gives SO-2 its 4 again |
| CT-34 | Yes; *Deliver* offers 10 | DESK 8 (4 for SO-1, 4 for SO-2); SO-1 open 4 |
| CT-35 | Yes | 6 DESK 1,800.00 + SCREW 15.00 + DELIVERY 50.00 = 1,865.00 + 186.50 = **2,051.50**, due 18 April; deposit 1,011.45 used up; **open 1,040.05** |
| CT-36 | Yes | DESK 0; both orders delivered in full |
| CT-37 | Yes, one draft per customer | SO-1: 1,200.00 + 120.00 = **1,320.00**; SO-2: 1,216.00 + 121.60 = **1,337.60**; both due 21 April |
| CT-38 | Refused without acceptance (rule 71), then yes; a closed order can be billed | 91.00 + 9.10 = 100.10, due 21 April |
| CT-39 | Yes | DESK 1 on hand, waiting 1; SO-2 returned 1, open 0 |
| CT-40 | Yes. *Scrap* needs a note (rule 213) | held 1, then DESK 0 |
| CT-41 | Yes | 1,216.00 ÷ 4 = 304.00 + 30.40 = **334.40**, matched; SO-2's bill open 1,003.20 |
| CT-42 | Yes; only the accounts manager reverses | NORTH −1,000.00, then 0 |
| CT-43 | Yes | 1,040.05 + 1,320.00 = 2,360.05, NORTH owes 0; **SOUTH owes 3.20** |
| CT-44 | Yes, 136.40 is not above 250.00 | METALCO 0 |
| CT-45 | First Post **refused, rule 95** (294.29 above 250.00), then yes. Accounts may write off with this reason on a bill (rule 64) | 294.29 + 6.01 = 300.30; MILL 0 |
| CT-46 | Yes; only the manager posts a count | system 682, difference −2; SCREW 680 |
| CT-47 | Yes | 24.00 + 2.40 = 26.40; SCREW 1,080 |
| CT-48 | Yes | 15.00 + 1.50 = 16.50; 200 reserved, delivered; SCREW 880 |
| CT-49 | **Refused, rule 87**: stock is not closed through 31 March | nothing stored |
| CT-50 | Yes, both, once the costs are worked out (rule 88) | figures in section 5 |
| CT-51 | The role may, but **refused, rule 13**: 30 March is closed | nothing changes |
| CT-52 | Yes, Accounts may make an export | section 5 |
| CT-53 | Yes, 1 April is open. No acceptance needed | METALCO 26.40 due 15 April; NORTH 16.50 due 1 May |

**CT-26** The draft of 14 DESK, due 19 March, covers 10 + 4. It needs 14 FRAME (14 there) and 14 TOP (15 there). The FRAME order is finished, so TUBE is not needed. *Less needed* does not come: 14 raised to a multiple of 5 is 15, not less than 14. *Still a draft* does not come: 19 March less 4 days is 15 March, which is today and not before it. Nothing late for customers.

**At the end:** SCREW 880, TOP 1, TUBE 4.0, FRAME 0, DESK 0; nothing waiting, held, reserved or open.

## 3. Stock value and cost

| End of | SCREW | TOP | TUBE | FRAME | DESK | Total |
|---|---|---|---|---|---|---|
| 1 March | 50.00 | 36.00 | | | | **86.00** |
| 3 March | 40.00 | 36.00 | | | | **76.00** |
| 8 March | 40.00 | 36.00 | 6.60 | | | **82.60** |
| 10 March | 40.00 | 256.00 | 6.82 | | | **302.82** |
| 15 March | 40.00 | 309.00 | 12.40 | 300.60 | | **662.00** |
| 17 March | 34.10 | 20.60 | 12.40 | 0 | 921.15 | **988.25** |
| 19 March | 34.10 | 20.60 | 12.40 | 0 | 526.37 | **593.47** |
| 22 March | 34.10 | 20.60 | 12.40 | 0 | 0 | **67.10** |
| 24 March | 34.10 | 20.60 | 12.40 | 0 | 0 | **67.10** |
| 26 March, 31 March, 1 April | 47.25 | 20.60 | 12.40 | 0 | 0 | **80.25** |

- TUBE: issue 37.8 × 3.00 = 113.40 on 8 March; the bill makes it 117.18 from 10 March. Back: 117.18 × 1.8 ÷ 37.8 = 5.58.
- TOP on 10 March: 36.00 + 11 × 20.00 = 256.00 for 13. The 2 sent back come in and go out at the average of the rest, 39.38; with the freight, from 15 March, 41.08. On 15 March: 256.00 + 11.00 + 40.00 + 2.00 = 309.00 for 15, so 20.60 each.
- SCREW on 26 March: 34.10 + 24.00 = 58.10 for 1,082. Count −2 = 0.11; delivery 200 = 10.74; left 47.25.

| Work order | Material | Work | Outside | Total | One |
|---|---|---|---|---|---|
| FRAME, on 17 March | 111.60 | 105.00 | 84.00 (expected) | **300.60** | 21.4714 |
| FRAME, on 22 March | 111.60 | 105.00 | 91.00 | **307.60** | 21.9714 |
| DESK, on 17 March | 594.90 | 326.25 | | **921.15** | 65.7964 |
| DESK, on 22 March | 601.90 | 326.25 | | **928.15** | 66.2964 |

DESK material: FRAME 300.60 (307.60) + TOP 206.00 + 82.40 + SCREW 4.25 + 1.65. Work: 240.00 + 86.25.
If FRAME is asked for between CT-20 and CT-22, the 14 stand at the expected 105.84 + 93.33 + 84.00 = 283.17.

**At the end of the month:**

| Movement | Worth |
|---|---|
| 3 March, 200 SCREW for SO-1 | 10.00 |
| 19 March, 4 DESK of SO-2 and their reversal | 265.19 out, 265.19 in |
| 19 March, 6 DESK for SO-1 | 397.78 (394.78 before CT-38) |
| 22 March, 4 DESK for SO-1 | 265.19 |
| 22 March, 4 DESK for SO-2 | 265.18 |
| 24 March, return of 1 DESK | 265.18 ÷ 4 = 66.295, so 66.30 |
| 24 March, scrap of 1 DESK | 66.30 |
| 26 March, 200 SCREW for SO-3 | 10.74 |

## 4. Margins (rule 82)

| Bill line | Amount | Cost | Margin |
|---|---|---|---|
| 19 March, 6 DESK | 1,800.00 | 662.97 × 6/10 = 397.78 | 1,402.22 |
| 19 March, 1 box SCREW | 15.00 | 10.00 | 5.00 |
| 19 March, DELIVERY | 50.00 | 0 | 50.00 |
| 22 March, 4 DESK, SO-1 | 1,200.00 | 662.97 × 4/10 = 265.19 | 934.81 |
| 22 March, 4 DESK, SO-2 | 1,216.00 | (265.18 − 66.30) × 4/3 = 265.17 | 950.83 |
| 24 March, credit of 1 DESK | −304.00 | −66.29 | −237.71 |
| **March** | **3,977.00** | **871.85** | **3,105.15** |
| 1 April, 1 box SCREW, SO-3 | 15.00 | 10.74 | **4.26** |

## 5. The end of March

### Month in figures

| Line | Amount |
|---|---|
| Stock at the start | 0.00 |
| Opening stock | 86.00 |
| Bought: TUBE 124.00, TOP 260.00 + 41.08, SCREW 24.00 | 449.08 |
| Sent back to suppliers | −41.08 |
| Added cost | 13.00 |
| Sold: 10.00 + 397.78 + 265.19 + 265.18 − 66.30 + 10.74 | −882.59 |
| Scrap | −66.30 |
| Counts | −0.11 |
| Production: made 307.60 + 928.15, used 111.60 + 601.90 | 522.25 |
| Own use, samples, other, brought back | 0.00 |
| **Stock at the end** | **80.25** |
| Received, not billed (400 SCREW) | 24.00 |
| Billed, not here | 0.00 |
| Outside work received, not billed / billed, not received | 0.00 / 0.00 |
| Delivered, not billed (SO-3): at cost / at price | 10.74 / 15.00 |
| Billed to customers less credits: 4,281.00 − 304.00 | 3,977.00 |
| Tax of customers 10 %: 428.10 − 30.40 | 397.70 |
| Billed by suppliers: 124.00 + 273.00 + 91.00 | 488.00 |
| Tax of suppliers 10 % | 48.80 |
| Credited by suppliers for goods; opening; settled outside | 0.00 |
| Money received: 1,011.45 + 2,360.05 + 1,000.00 (the wrong 1,000.00 cancels) | 4,371.50 |
| Money paid: 136.40 + 294.29 | 430.69 |
| Written off, early payment discount (supplier) | 6.01 |
| Receivables / payables | 3.20 / 100.10 |
| Deposits of customers / to suppliers | 0.00 / 0.00 |

Checks: 522.25 = work 431.25 + outside 91.00. 4,374.70 − 4,371.50 = 3.20. 536.80 − 430.69 − 6.01 = 100.10.

### Owed and ageing

| | 31 March | Due | Ageing 31 March | Ageing 30 April, asked before CT-53 |
|---|---|---|---|---|
| NORTH | 0.00 | | | |
| SOUTH owes us | 3.20 | 21 April | not due | 9 days, 1 to 30 |
| COATCO, we owe | 100.10 | 21 April | not due | 9 days, 1 to 30 |
| METALCO, MILL | 0.00 | | | |

### Cost journal, dated 31 March

| Account | Debit | Credit |
|---|---|---|
| Stock | 80.25 | |
| Received, not billed | | 24.00 |
| Scrap | 66.30 | |
| Count differences | 0.11 | |
| Opening stock | | 86.00 |
| Production | | 522.25 |
| Freight (added cost) | | 13.00 |
| Delivered, not billed (SO-3) | 10.74 | |
| Cost of goods, the rest | 487.85 | |
| **Sum** | **645.25** | **645.25** |

Billed, not here, and the four lines without an account are zero (the returned TOP left at 41.08 and had come in at 41.08). With the bills, cost of goods is 384.00 + 487.85 = 871.85, the cost of what was billed (section 4). Production is 91.00 − 522.25 = −431.25, the work, to be set against wages.

### Export of CT-52

| In it | Count |
|---|---|
| Customers / suppliers | 2 / 3 |
| Bills to customers, with 5 lines | 3 |
| Credits to customers, with 1 line | 1 |
| Suppliers' bills, with 4 lines | 3 |
| Payments received | 3 |
| Payments made | 2 |
| Matches: deposit 1, credit 1, NORTH 2, SOUTH 1, METALCO 1, MILL 1 | 7 |
| Write-offs (6.01) | 1 |
| Cost journals | 1 |
| QuickBooks file: 3 bills, 5 rows | 1 |

Left out: the wrong 1,000.00, its reversal and their match (same month, same export, rule 90). Not in it: SO-3's goods and METALCO's screws (not billed), and the cost entry, which only shows in the journal.

## 6. The same without 4C and 5C

FRAME and DESK come in without a cost. There is no stock and no last known cost, so they come in at **zero** (rule 78, and "Stage 3 installed before 4C"). Every other item is as in section 3.

### Stock value and cost

| End of | Total |
|---|---|
| 1, 3, 8, 10 March | 86.00, 76.00, 82.60, 302.82 |
| 15 March | **361.40** (SCREW 40.00, TOP 309.00, TUBE 12.40) |
| 17, 19, 22, 24 March | **67.10** |
| 26 and 31 March | **80.25** |

Work orders have no cost yet. What they used in the value ledger: FRAME 111.60, DESK 294.30 (FRAME 0, TOP 288.40, SCREW 5.90), the same on 17 and 22 March. All DESK deliveries, the return and the scrap are worth 0.00; the screws 10.00 and 10.74. The return of tube is still 5.58. COATCO's bill changes no cost.

*Costs missing* lists FRAME (1 row, 14) and DESK (3 rows: 9, 1, 4). A cost cannot be set for them.

### Margins

| Line | Margin |
|---|---|
| SCREW, 19 March | 5.00 |
| DELIVERY, 19 March | 50.00 |
| 6 DESK, 4 DESK, 4 DESK, credit of 1 DESK | *cost missing* |
| **March** | **55.00, 4 lines left out** |
| SCREW, April | 4.26 |

### Month in figures: the lines that differ

| Line | Amount |
|---|---|
| Sold (10.00 + 10.74) | −20.74 |
| Scrap | 0.00 |
| Production: 111.60 + 294.30 used, nothing made | −405.90 |
| The two lines for outside work | do not exist |

86.00 + 449.08 − 41.08 + 13.00 − 20.74 − 0.11 − 405.90 = **80.25**. All other lines, what is owed, the ageing and the counts of the export are as in section 5.

### Cost journal

| Account | Debit | Credit |
|---|---|---|
| Stock | 80.25 | |
| Received, not billed | | 24.00 |
| Count differences | 0.11 | |
| Production | 405.90 | |
| Opening stock | | 86.00 |
| Freight | | 13.00 |
| Delivered, not billed (SO-3) | 10.74 | |
| Cost of goods, the rest | | 374.00 |
| **Sum** | **497.00** | **497.00** |

With the bills for goods: 384.00 − 374.00 = 10.00, the cost of what was billed.

## 6a. With 4C and without 5C

Added on 29 December 2026, before the code of 4C was on `main`. By another session, which had read the two other sets, and neither the code of 4C nor
what it answers. It worked the numbers out by hand from rules 77 to 82, 89 and 91 of stage 3 and 129 to 133 of stage 4. Then the second
calculation of the rules played the month: [`company-month.test.ts`](../../test/oracle/company-month.test.ts). Every number agreed.

- **FRAME.** 117.18 − 5.58 = 111.60 of tube and 105 minutes at 60.00 an hour = 105.00: 216.60 for 14, finished on 15 March. Outside work is in no
  cost, so COATCO's bill of 22 March changes nothing.
- **DESK.** 216.60 + 288.40 + 5.90 = 510.90, and 240.00 + 86.25 = 326.25 of work: 837.15 for 14, all on 17 March.
- **19 March.** The 4 desks that nobody loaded leave and come back at 837.15 × 4 ÷ 14 = 239.19. The 6 leave at 358.78, and 478.37 stays for 8.
- **22 March.** 239.19 and 239.18. **24 March.** 239.18 ÷ 4 = 59.795, so 59.80 comes back, and is scrapped.
- **Sold.** 10.00 + 358.78 + 239.19 + 239.18 − 59.80 + 10.74 = 798.09.
- **Production.** Made 216.60 + 837.15 = 1,053.75, used 111.60 + 510.90 = 622.50: 431.25, which is the work.
- **The month.** 86.00 + 449.08 − 41.08 + 13.00 − 798.09 − 59.80 − 0.11 + 431.25 = **80.25**.
- **Margins.** 597.97 ÷ 10 for each desk of SO-1: 358.78 and 239.19. 179.38 ÷ 3 for each of SO-2: 239.17, and −59.79 for the credit. With the screws 787.35.
- **Cost journal.** Debit 80.25 + 59.80 + 0.11 + 10.74 + 403.35 and credit 431.25 + 86.00 + 24.00 + 13.00, 554.25 each. 384.00 + 403.35 = 787.35, the cost
  of what was billed.

*Costs missing* is empty.

## 7. What is unclear, contradicts a rule or is not set

**Contradicts a rule**

1. **Margins read by Accounts.** The steps say that Accounts reads margins. By stage 3's role table only the accounts manager holds *Sees margins*.
2. **Prices of suppliers.** The steps do not say who enters them. Master Data only reads `erp_supplier_item`; Purchasing writes it (stage 2's role table).

**Changes a result if read another way**

3. **CT-09, rule 36.** The steps speak of screws only, but *Deliver* puts DELIVERY on the same draft. If the clerk deletes that line, it goes out with CT-34 and nothing else changes. If it goes with the 4 DESK of CT-36, the bills are 1,996.50 and 1,375.00; the sum 3,371.50 and what NORTH pays stay.
4. **CT-33, rules 40 and 43.** The reversal gives SO-2 no reservation back; only the job does. If the job has not run, 4 DESK are free and not reserved.
5. **CT-46 and CT-47 on one day, rule 77.** The average is that of the whole day, so the count costs 0.11 and not 0.10, though it was posted before the screws came. On 26 March before CT-47 the app shows 0.10.
6. **CT-25, rules 73, 76 and 78.** From 15 March the freight also raises the 2 TOP sent back on 10 March, from 39.38 to 41.08. *Bought* and *sent back* both move by 1.70; the stock does not.
7. **Account of COATING, rule 293 and "5B before 5C".** Without 5C that text says the bill stands under *cost of goods*, "like that of any service". By stage 3 a service goes to the account of its item group, which the steps set to production. I followed the group. The journal is the same either way.
8. **Runs at night, rules 254, 259 and 262.** The steps show only two runs. From the night after CT-13 until CT-22 the FRAME order still needs 2.6 m TUBE with 2.2 there, so a night run suggests 10 m TUBE and can show SO-1 as late. CT-26 clears it.
9. **Ageing on 30 April, rule 83.** Asked after CT-53 it would also have NORTH 16.50 (not due, due 1 May) and METALCO 26.40 (15 days overdue).
10. **Cost of FRAME on 15 March, rules 130 and 131.** 283.17 before Finish, 300.60 after it. "On a day" must mean at its end, after the job.

**Not set in the steps; I assumed the default**

11. *Reserve at most n days ahead* (rule 266): empty. A small number would leave lines unreserved.
12. *Reserve stock* on the sales orders (rule 41): *when confirmed*.
13. *May exceed the order by* (rule 35) and *may make more by* (rule 115): 0. No step needs more.
14. Reorder levels of SCREW: none given. No effect here.
15. Promised day of the SCREW and DELIVERY lines and of SO-3: not given. No effect on any number.
16. DELIVERY is in no item group, so its account for sales is empty in the export; the groups of SCREW and DESK are not given. The rules do not refuse an empty account.
17. The day of the return (CT-39 to CT-41) and of the reversals is taken as the day of the step.

**Small points**

18. **CT-24, rule 205.** The plan asks for 3 pieces, but 2 came, so there are 2 rows. The steps agree.
19. **CT-40 and CT-29.** *Scrap* needs a note (rule 213), and Finish asks what is wrong (rule 207). The steps do not give them.
20. **CT-22, rule 108.** 36.0 m were used where 42.9 were needed. Finish is not refused, because it asks only whether nothing at all was used.
21. **Cents, rule 82.** SO-2's bill has cost 265.17 and the ledger 265.18; the credit has 66.29 and the return 66.30. The sums agree (871.85 + 10.74 = 882.59).
22. **CT-36, rule 77.** SO-1 leaves at 265.19 and SO-2 at 265.18 because SO-1 is posted first. The other way round they swap; the bill of SO-2 and its credit could then move by a cent.
