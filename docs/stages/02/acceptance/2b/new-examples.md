# New examples of the acceptance of purchase requests

Written by the session that accepts part 2B ([card 511](https://github.com/objectstack-ai/hoterp/issues/511)), from `design.md` and the manual alone, on commit `c27fb49`. At
that moment it had opened neither `examples.md` nor `trials.md`, nor any test or source of the app. The record of 2A and four of its shared scripts had been read, for their form.
Question and answer were written down together and committed before the app was started for the first time.

Unless said otherwise: today is any day in the organization's time zone, warehouse MAIN, currency USD, no other stock, orders or requests of the item.
"Ordered" and "open" are those of the request line, in base units. Evan is an employee, Cody a stock clerk, Paul is Purchasing, Sara is Sales.

## A. Boxes and coils, ordered in parts, and a box that then holds more (rules 2, 26, 36, 46, 47)

NAIL: piece, 0 decimals, box = 250. ROPE: metre, 2 decimals, coil = 36.5. Evan asks for 3 boxes NAIL, 2.6 coils ROPE, and 2 pieces of something that is only described.

| Step | NAIL ordered, open | ROPE ordered, open | Else |
|---|---|---|---|
| Submit | 0, **750** | 0, **94.9** | the described line has no base quantity and nothing open |
| Paul orders all three from one supplier | 0, 750 | 0, 94.9 | draft P1: **3 boxes**, **2.6 coils**; the third line is named, it has no item |
| Order again | | | nothing is made, P1 is named |
| P1's nails are changed to 2 boxes; Order again | | | draft P2: **1 box** of nails and nothing else |
| Confirm P1 | 500, **250** | 94.9, **0** | |
| The box holds 300 from now on; Order again | | | nothing: P2's box would be 300 by now, more than the 250 that are open |
| P2 is deleted; Order again | | | draft P3: **250 pieces**, because a box is no longer what it was |
| Confirm P3 | 750, **0** | 94.9, 0 | |
| 300 pieces come on P1, then P1 is closed | 300 + 250 = **550**, **200** | 0, **94.9** | |
| P1 is reopened | 500 + 250 = **750**, **0** | **94.9**, **0** | |
| P1 is closed again, P3 cancelled | **300**, **450** | 0, 94.9 | |

## B. What came and went back (rules 38, 46)

HINGE: piece. Evan asks for 80. An order for 80 is confirmed: ordered 80, open 0. 50 come. 12 go back without a replacement, then 5 with one: the order is live, so ordered stays **80**, open **0**.
The order is closed: net received is 50 − 17 = **33**, open **47**. Order on the line then makes a draft for **47**.

## C. What runs low, with everything counted in (rules 2, 47, 48, 49)

GLUE: kilogram, 1 decimal, tub = 2.5. Minimum 20, target 45.5. On hand 12.3; 4.4 are open on a confirmed purchase order, 6.7 on a confirmed sales order; Evan's submitted request asks for 2.2.
Projected = 12.3 + 4.4 + 2.2 − 6.7 = **12.2**, suggested 45.5 − 12.2 = **33.3**.

1. Paul presses Order on Evan's request: a draft for 2.2. It names a request line, so it takes nothing off: what is suggested stays 33.3.
2. Evan has a second request, a draft of 1.25 tubs: 3.125 → **3.1**. Cody presses Request on the level: 33.3 − 3.1 = **30.2** kg, and is told the number of Evan's draft, which he cannot open.
3. Request again, by Cody, and Order, by Paul: nothing is made.
4. Both drafts are deleted, Paul presses Order: **33.3** kg.

PIN: piece, 0 decimals. Minimum 10, target 17, on hand 3: 14 are suggested. A draft request asks for 2.5 pieces, which nobody can submit. Request: 14 − 2.5 = 11.5 → **12**, and that draft is named.

## D. What a sales order is missing (rules 36, 41, 45, 49)

LAMP: piece, on hand 9. Order S1: 4, confirmed, reserved 4. Order S2: line 1 is 8, line 2 is 7, promised in 11 and 16 days; confirmed, line 1 reserves **5**, line 2 **0**. Free 0.

1. A confirmed purchase order of 2 names line 2. Sara's draft request of 1 names line 1.
2. Request What Is Missing on S2: line 1 8 − 5 − 1 = **2**, needed in 11 days; line 2 7 − 0 − 2 = **5**, needed in 16 days.
3. Pressed again: no request; the message names the drafts.
4. The request of 2 is submitted, Paul orders and confirms it, and 7 come: line 1 has reserved **7**, line 2 **5**. The other order brings its 2: line 2 has all **7**. Line 1 still waits for **1**.

VASE: piece, on hand 9. Order T1, *by hand*, line of 5; Cody has a draft delivery of 2 for it. Order T2, *by hand*, line 1 is 6, line 2 is 4. Free is 9, less the 2 that Cody's draft holds: 7. Line 1 gets 6 of them, line 2 gets 1.
Request What Is Missing on T2: one line, **3** for line 2. With the draft delivery deleted before: 9 − 6 = 3 for line 2, so **1**.

## E. Something that was not in the list (rules 46, 48)

HOOK: piece, box = 12, and has a reorder level in MAIN, minimum 100, target 160, nothing on hand. CLIP: piece, no box.
Evan asks for 5 boxes of "brass hooks", without item or warehouse, and for 0.3 boxes of "a few more". Both are submitted.

| Step | Line 1 | Line 2 |
|---|---|---|
| before | no base quantity, nothing open; the level's projected is **0** | the same |
| Evan presses Set Item | refused | |
| Paul sets CLIP | refused, a clip has only the piece | |
| Paul sets HOOK and MAIN | base **60**, open **60**, projected **60**, suggested **100** | HOOK is refused: 3.6 pieces |
| Paul orders line 1 | draft: 5 boxes; Set Item is refused now | |
| That order is cancelled | Set Item works again: SHOP; projected **0** | |

## F. Withdraw, reject, close (states, rule 46)

Evan asks for 24 SAW and 15 FILE, and submits.

1. Paul writes a purchase order by hand for 24 SAW that names line 1, a draft. **Withdraw** and **Reject** are refused and name it.
2. The order is cancelled. Evan withdraws: draft. Evan deletes line 1; the line of the cancelled order stays and names nothing. Submit: only 15 FILE.
3. **Reject** without a reason is refused. With one: rejected, Evan has a notice with the reason. Submit, Withdraw, Close and Reject are refused now, and so is Order: nothing is open.
4. A second request, 40 FILE. 10 are on a confirmed order: open 30. Paul has a draft for the other 30. **Close**: open **0**, ordered stays **10**, the first order goes on. Confirming the draft is refused, because the request is closed.

## G. Several people, several suppliers (rules 28, 47)

| Line | Asks | Item | Quantity | Preferred supplier |
|---|---|---|---|---|
| 1 | Evan | ANVIL | 7 | V1, 2.35 a piece |
| 2 | Evan | BELT | 5 | V2 |
| 3 | Cody, into SHOP | ANVIL | 4 | V1 |
| 4 | Cody | CORK | 3 | none |
| 5 | Cody | a service, 1.5 hours, no warehouse | 1.5 | V2 |

1. All five ticked, Order: V1 gets lines 1 and 3, 7 and 4 pieces, 16.45 and 9.40, total **25.85**, each into its own warehouse. V2 gets lines 2 and 5. Line 4 is named: no active preferred supplier.
2. V3 is inactive. Order on line 4 from V3: refused, and nothing is made. From V1: **3**.
3. Both drafts of V1 and that of V2 are confirmed: all five lines have open **0**.

## H. More than was asked for, and a change of mind (rules 26, 31, 46)

BRACKET: piece, crate = 75. Evan asks for 130. A purchase order by hand, 2 crates for that line, is confirmed: ordered **150**, open **0**. It is reopened and set to 1 crate: still **150**, **0**. Confirmed: **75**, **55**.
Reopened, a new line of 20 pieces for the same request line: still **75**, **55**. Confirmed: **95**, **35**. A line of another item that names this request line is refused at Confirm.

## I. More than 500 at once (rules 47, 49)

503 items run low, 7 pieces each. Request on all of them: two draft requests, **500** and **3** lines. Both are submitted; Order on their 503 lines from one supplier: two draft orders, **500** and **3** lines. Order again: nothing.
