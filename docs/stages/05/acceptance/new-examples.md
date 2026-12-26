# New examples of the acceptance of stage 5, parts 5A and 5B

Worked out by hand from [`design.md`](../design.md), the designs of stages 2 and 4 and the user manual, after reading
[`examples.md`](../examples.md) and before any test or any code of planning or outside work was opened and before HotERP was started. The
answers below are not touched afterwards: where the app gives another number, the record says so.

The words are those of `examples.md`: **T** is today, sales orders reserve *when confirmed* unless they say otherwise, "a run" means that
*Calculate* was pressed and the run is done. MAIN is the main warehouse for planning. Everything is planned by need.

| Item | We get it by | Days to get it | Smallest order | Multiples of | Days together | Decimals |
|---|---|---|---|---|---|---|
| CART | making | 4 | | | 5 | 0 |
| AXLE | making | 2 | | 10 | 0 | 0 |
| WHEEL | buying | 9 | 30 | 12 | 0 | 0 |
| ROD (kilogram) | buying | 6 | | 2.5 | 0 | 2 |
| CLIP | buying | 8 | | 25 | 0 | 0 |

The bill of CART makes **2** from 8 WHEEL and 3 AXLE with 10 % waste. The bill of AXLE makes **5** from 4.2 ROD with 3 % waste.

## NEW-A Bills that make several, over three levels (rules 105, 254, 257, 258, 260)

MAIN holds 3 CART, 7 AXLE, 15 WHEEL and 1.75 ROD. S1: 9 CART promised T+25; it reserves the 3. S2: 5 CART promised T+29. S3: 4 CART promised
T+31. A run.

**Answer.**

| Suggestion | Quantity | Needed on | Start or order on |
|---|---|---|---|
| make CART | 11 | T+25 | T+21 |
| make CART | 4 | T+31 | T+27 |
| make AXLE | 20 | T+21 | T+19 |
| order WHEEL | 36 | T+21 | T+12 |
| order WHEEL | 36 | T+27 | T+18 |
| order ROD | 17.5 | T+19 | T+13 |

By hand: 6 and 5 lie within five days of T+25, up to T+30; the 4 do not. AXLE 3 × 11 × 1.1 ÷ 2 = 18.15, so 19, and 6.6, so 7; 19 − 7 = 12, so
20, and 8 are left for the 7. WHEEL 44 − 15 = 29, the smallest order 30, up to 36; 7 are left, 16 − 7 = 9, so 36 again. ROD
4.2 × 20 × 1.03 ÷ 5 = 17.304, so 17.31; less 1.75 is 15.56, so 17.5. Each is ready on the day it is needed. No messages, nobody is late.

Cover: CART 0, AXLE 1, WHEEL 27, ROD 1.94.

## NEW-B More is needed than the plan knew (rules 257 to 261, 263 to 265)

After NEW-A an order S4 for 2 CART promised T+26 is confirmed, *by hand*. Production ticks both suggestions for CART and presses *Make*. A
run.

**Answer.** Both are accepted, 11 from T+21 to T+25 and 4 from T+27 to T+31. After the run:

| Suggestion | Quantity | Needed on | Start or order on |
|---|---|---|---|
| make CART | 2 | T+31 | T+27 |
| make AXLE | 20 | T+21 | T+19 |
| make AXLE | 10 | T+27 | T+25 |
| order WHEEL | 36 | T+21 | T+12 |
| order WHEEL | 36 | T+27 | T+18 |
| order ROD | 17.5 | T+19 | T+13 |
| order ROD | 7.5 | T+25 | T+19 |

By hand: the 11 go to 6, 2 and 3 of the 5 of S2; the 2 left of S2 and 2 of S3 take the 4; 2 of S3 are missing. The second draft is *needed
earlier*, T+29, and S2 is on *Late for customers*, possible T+31. AXLE 2 × 1.65 = 3.3, so 4: 8 − 7 = 1 is left, 3 are missing, so 10. WHEEL 16 + 8 − 7
= 17, so 30, so 36. ROD for 10 AXLE 8.652, so 8.66, less 1.94 is 6.72, so 7.5. Cover: AXLE 7, WHEEL 19, ROD 0.78.

## NEW-C Late from two sides (rules 255, 257, 259, 261)

No stock. An order for 6 CART promised T+10. A confirmed purchase order brings 30 WHEEL, expected T+14, another one 10 ROD, expected T+2. A
released work order for 12 AXLE starts on T+1 and is due on T+3. A run.

**Answer.** Make 6 CART for T+10, start T+6, ready T+18, late by 8. Order 2.5 ROD for T+1, on T, ready T+6, late by 5. Nothing else is suggested.
Messages: *needed earlier* T+6 for the WHEEL; *needed earlier* T+1 for the 10 ROD; *less needed* 10 for the 12 AXLE. *Late for customers*: 6 CART,
promised T+10, possible T+18.

By hand: the 12 AXLE need 4.2 × 12 × 1.03 ÷ 5 = 10.3824, so 10.39 ROD on T+1, and 0.39 are missing. They are complete on T+6, five days late, so the AXLE
are ready on T+8 and not T+3. 6 CART need 9.9, so 10 AXLE on T+6, two days before that, and 24 WHEEL on T+6, eight days before T+14.

## NEW-D One request, two drafts, two places (rules 252, 254, 255, 257, 261)

SHOP is planned with the main one, YARD by itself, DEPOT together with YARD, SCRAP not at all. CLIP has a minimum of 40 in MAIN, 15 in SHOP and 10
in YARD. On hand: MAIN 22, SHOP 31, YARD 6, DEPOT 9, SCRAP 500. A submitted request for 60 CLIP in MAIN, needed by T+6. Two draft
purchase orders name its line, both expected on T+7: 35 into SHOP, 40 into DEPOT. Sales orders by hand: 50 CLIP from SHOP promised T+12, 30
from DEPOT promised T+5. A run.

**Answer.** Order 25 CLIP in MAIN for T+12, on T+4. Nothing in YARD. The draft into DEPOT has three messages: *needed earlier* T+5, *less needed* 25,
*still a draft* T−1. No other message. *Late for customers*: the 30, possible T+7. Cover: 8 in MAIN, 15 in YARD.

By hand: the request counts 60 − 40 = 20 for MAIN, the draft into SHOP what goes beyond that, 15. MAIN and SHOP hold 53; the minimum of 55 on T+8 takes
them and 2 of the request; the 50 of T+12 take 18 and 15, and 17 are missing. YARD and DEPOT hold 15, 15 of the 30 wait for the draft, 10 more of
it are for the minimum, together 25.

## NEW-E Which day decides about reserving (rule 266)

*Reserve at most 14 days ahead.* MAIN holds 20 CLIP. Four orders are confirmed one after the other: A 9 promised T+15; B 7 promised T+14; C 6
without a day; D 10 wanted on T+3 and promised T+40. Then the number is set to 15 and the job of rule 43 runs. Then *Reserve* is pressed on D.

**Answer.** Reserved after the four: 0, 7, 6, 0. After the job: 7, 7, 6, 0. *Reserve* on D brings nothing, because nothing is free.

## NEW-F Two outside operations in one order (rules 114 to 117, 271 to 276, 278)

HOOK is made, by the piece, without batches. Its bill makes **5**: 3 BAR when reported, with *Cut*; 7 PLUG with 4 % waste by hand, with *Plate*.
All operations are reported: 10 *Cut*; 20 *Plate* (PLATING, a work center of Zinc Works, 2.40 a piece); 30 *Deburr*; 40 *Paint* (PAINTING, a work
center of Colour Shop, 3.15 a piece). MAIN holds 40 BAR and 60 PLUG. An order for 36 HOOK, due T+20, is released; it takes from MAIN and brings into
MAIN.

1. *Cut* 25. *Order Outside Work* on both; on the line of *Paint* *scrapped pieces are paid*; both are confirmed.
2. *Send* on *Plate*, posted.
3. Received for *Plate* 17 + 2.
4. *Deburr* 14 + 3.
5. *Cut* 16. *Send* on *Plate*, posted.
6. *Order Outside Work* on *Plate*, confirmed.
7. *Send* on *Paint*, posted. Received for *Paint* 9 + 1 into SHOP.

**Answer.** Required 22 BAR and 53 PLUG. 1: Zinc Works 36 at 2.40, together 86.40, without a day; Colour Shop 36 at 3.15, together 113.40, expected on T+20.
2: 53 PLUG and 25 pieces. 5: 7 PLUG and 16 pieces; the answer names PLUG, of which 8 are needed. 6: a draft for 3. 7: 14 pieces and no lines.

| Of *Plate*, after | on order | sent | at the supplier | good | scrapped | ready | left to do | to order | to send |
|---|---|---|---|---|---|---|---|---|---|
| 2 | 36 | 25 | 25 | 0 | 0 | 25 | 36 | 0 | 0 |
| 3 | 19 | 25 | 6 | 17 | 2 | 6 | 19 | 0 | 0 |
| 4 | 19 | 25 | 6 | 17 | 2 | 6 | 22 | 3 | 0 |
| 5 | 19 | 41 | 22 | 17 | 2 | 22 | 22 | 3 | 0 |
| 6 | 22 | 41 | 22 | 17 | 2 | 22 | 22 | 0 | 0 |
| 7 | 22 | 41 | 22 | 17 | 2 | 22 | 23 | 1 | 0 |

*Paint* after 7: delivered 10 and open 26 on the order line, on order 26, sent 14, at the supplier 4, left to do 27, to order 1. *Cut* has 1 left to do, *Deburr* 23.
On hand 14 BAR, 0 PLUG, 9 HOOK in SHOP; made 9, open 27.

By hand: BAR 22 × 25 ÷ 36 = 15.3, so 16; 22 × 41 ÷ 36 = 25.06, so 26. PLUG 7 × 36 × 1.04 ÷ 5 = 52.4, so 53; after 4 it is 53 × 41 ÷ 36 = 60.4, so 61.

## NEW-G Fewer, then closed, then back (rules 115, 274, 278)

An order for 24 HOOK as in NEW-F, with 200 BAR and PLUG in MAIN. *Cut* 20; 24 PLATING confirmed; all 20 sent; received 11 + 0. The work
order is reopened. It is set to 19 and Release is pressed; then it is set to 20 and released. The purchase order is reopened, its line is set to
20, and it is confirmed. It is closed. A return for *Plate* with 10 pieces is posted, then one with 9.

**Answer.** The first Release is refused: *Cut* has passed on 20. The return of 10 is refused: 9 are there.

| Of *Plate* | on order | left to do | not needed | to order | sent | at the supplier | to send |
|---|---|---|---|---|---|---|---|
| released with 20 | 13 | 9 | 4 | 0 | 20 | 9 | 0 |
| confirmed with 20 | 9 | 9 | 0 | 0 | 20 | 9 | 0 |
| closed | 0 | 9 | 0 | 9 | 20 | 9 | 0 |
| after the return | 0 | 9 | 0 | 9 | 11 | 0 | 9 |

## NEW-H A week (rules 257 to 265)

Not one number but a rule: every night the plan is compared with a second calculation that this session wrote from the design alone, without
knowing the one in `test/oracle/`. Between the nights orders come in, suggestions are accepted, drafts confirmed, goods received, work reported and
goods delivered. Each night the suggestions, messages, the days and *Late for customers* are the same in both.
