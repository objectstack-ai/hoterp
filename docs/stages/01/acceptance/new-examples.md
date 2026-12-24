# New examples of the acceptance

Worked out by hand from `README.md`, `src/docs/` and `design.md` alone, before any test or `examples.md` was opened and before HotERP
was started. The answers below are not touched afterwards: where the app gives another number, the record says so.

D is today, D−n is n days earlier. *Now* is what On Hand shows. MAIN and SHOP are two warehouses.

## NEW-A Half a gram, a changed can, and taking it back (rules 2, 3, 6, 18)

Varnish is kept in kg with 3 decimals. A can holds 1.005 kg.

1. Receive into MAIN, dated D: line 1: 1.5 cans; line 2: 2.5 cans.
2. The can now holds 1.2 kg. Issue 1 can, reason sale.
3. Reverse the receipt.
4. Reverse the issue. Then reverse the receipt again.

**Answer.** Line 1 is 1.5 × 1.005 = 1.5075, exactly half: 1.508. Line 2 is 2.5125: 2.513. Now 4.021 (4 cans on one line would have been
4.020). The issue takes 1.200: now 2.821. Step 3 is refused: 4.021 asked, 2.821 there. After the issue is reversed 4.021 are there, the
receipt can be reversed, its lines take 1.508 and 2.513 back although a can holds 1.2 now, and now is 0.

## NEW-B Quantities that are refused (rules 1, 2, 5)

Felt pads are pieces, 0 decimals; a bag holds 7.5. Rope is kept in metres with 1 decimal; a roll holds 30.5.

A receipt into MAIN has the line 2 rolls of rope and one of these: (a) 3 bags of pads; (b) 0.04 m of rope; (c) 2.25 m of rope; (d) 0.001
roll of rope; (e) 4 bags of pads.

**Answer.** (a) 22.5 pieces: refused. (b) and (c) have more decimals in the base unit than rope has: refused. (d) 0.0305 m rounds to 0.0:
refused. In (a) to (d) nothing of the receipt is posted, the two rolls neither. (e) 30 pads and 61.0 m rope.

## NEW-C A late entry is held to every day since (rules 6, 9, 14; stock on a past date)

Oak boards, pieces. Posted in this order: receipt 84 into MAIN, D−9; transfer 37 MAIN to SHOP, D−6; issue 29 from SHOP, D−4; receipt 15
into MAIN, D−2. Now MAIN 62, SHOP 8. Then, one after the other:

(a) issue 48 from MAIN, dated D−7. (b) issue 47 from MAIN, dated D−7. (c) issue 9 from SHOP, dated D−5. (d) issue 8 from SHOP, dated D−6.
(e) transfer 5 MAIN to SHOP, dated D−8. (f) transfer 15 MAIN to SHOP, dated D−2. (g) reverse the receipt of 84.

**Answer.** (a) refused although 62 are there: D−6 would end with 84 − 48 − 37 = −1. (b) posted, D−6 ends with 0; now MAIN 15.
(c) refused, 8 there. (d) posted, on the day the boards came: SHOP ends D−6 with 29 and D−4 with 0; now SHOP 0. (e) refused although 15 are
there: D−6 would end with −5. (f) posted, on the day the 15 came; now MAIN 0, SHOP 15. (g) refused.

| End of | MAIN | SHOP |
|---|---|---|
| D−8 | 84 | – |
| D−7 | 37 | – |
| D−6 | 0 | 29 |
| D−4 | 0 | 0 |
| D−2 and D | 0 | 15 |

## NEW-D Filling in batches from two lines (rules 2, 15, 16, 17)

Resin, kg with 2 decimals, kept in batches. A tin holds 1.35 kg. On hand in MAIN:

| Batch | Expires | On hand | How it came |
|---|---|---|---|
| P | D+11 | 3.40 | received into MAIN, D−10 |
| Q | D+11 | 2.05 | received into SHOP, D−20; transferred to MAIN, D−5 |
| R | never | 6.00 | received into MAIN, D−30 |
| S | D−1 | 9.00 | received into MAIN, D−40 |
| T | D+40 | 1.10 | received into MAIN, D−3 |

A draft issue from MAIN, dated D, reason sale: line 1: 8 tins, no batch; line 2: 0.40 kg of batch T; line 3: 3.50 kg, no batch. Press Fill in
Batches, then Post. Then delete the line without a batch and post.

**Answer.** Order: Q (first came on D−20, though to the shop), P, T, R; S has expired. Line 1 is 10.80 kg: Q 2.05, P 3.40, T 0.70 (0.40 of the
1.10 belong to line 2), R 4.65. Line 3 gets the last 1.35 of R; 2.15 are not covered.

| Line | Batch | kg |
|---|---|---|
| 1 | Q | 2.05 |
| 2 | T | 0.40 (unchanged) |
| 3 | R | 1.35 |
| 4 | P | 3.40 |
| 5 | T | 0.70 |
| 6 | R | 4.65 |
| 7 | none | 2.15 |

The answer says that not every line has a batch, and Post is refused. Without line 7 it is posted, and only S is left, 9.00.

Then for batch S: an issue as sale dated D is refused for everyone. A clerk may post one as returned to supplier, 1.00: 8.00 left. A sale of
2.00 dated D−2 is refused to the clerk and posted by the manager: 6.00 left. Scrap 0.50 is refused to the clerk and posted by the manager:
5.50 left. A transfer of 1.50 to SHOP is posted by the clerk: MAIN 4.00, SHOP 1.50.

## NEW-E A count while people work, and what overtakes it (rules 20, 21, 22, 22a)

Oil filters, pieces, MAIN. Receipt of 113, reason opening stock, dated D−3.

1. A clerk enters 108 on count K1. Afterwards a sale of 17 and a purchase of 6 are posted, dated D.
2. The manager presses Work Out Differences, then Post.
3. A sale of 4 is posted, dated D−1.
4. The manager posts scrap of 2, dated D.
5. Count K2: 91 entered, posted.
6. The manager reverses the sale of 17.
7. Count K3: 90 entered. Then the manager posts 1 as found. Post K3. The quantity is emptied, saved, entered as 91 and saved. Post K3.

**Answer.** 1. Now 102. 2. In the system 113, difference −5; now 113 − 17 + 6 − 5 = 97; the ledger row is −5, dated D. 3. Now 93; the answer
names the filters and K1, and Home lists them to be counted again. 4. Now 91, still on the list. 5. In the system 91, difference 0, no
ledger row; off the list. 6. Now 108; the answer names K2; on the list again. 7. After the find 109. K3 is refused and names the filters. After the
new entry the system held 109, the difference is −18, now 91, and they are off the list.

## NEW-F More is missing than is left; and a count from paper (rules 20, 23)

(a) Hinges: 52 in MAIN. 40 entered on a count. 45 are sold. Post the count.

(b) Knobs: 26 in MAIN at the moment M. Then 9 are received. A count gets M as Counted At and 24 as the quantity. Work Out Differences. Then
Counted At is changed to the present moment, Work Out Differences again, then back to M, then Post.

**Answer.** (a) The difference is −12 and only 7 are left: refused, names the hinges, still 7. (b) First 26 and −2. When Counted At changes the
numbers are emptied; for the present moment they are 35 and −11; back at M, Post writes 26 and −2, and 33 are on hand.

## NEW-G Taking back a transfer that only one of two counts has seen (rules 9, 18, 22a)

Brackets, pieces: MAIN 60, SHOP 3. Count SHOP: 3, posted. Transfer 14 from MAIN to SHOP. Count MAIN: 45, posted. Reverse the transfer.

**Answer.** The count of SHOP finds no difference. After the transfer MAIN 46, SHOP 17. The count of MAIN takes 1 off: 45. The reversal is a
transfer from SHOP to MAIN: MAIN 59, SHOP 3. Only MAIN is to be counted again: when SHOP was last counted, the transfer had not been posted.

## NEW-H Closing, reopening (rules 12, 13)

Tape, pieces, MAIN, 70 received on D−12. The manager closes through D−5. Issue 5 dated D−5; issue 5 dated D−4. The manager adds a closing
through D−8. Issue 6 dated D−7; issue 6 dated D−8. Reverse the receipt of D−12 dated D−12. A closing through D+1.

**Answer.** Refused; posted, 65. Reopened: posted, 59; refused. The reversal is refused for its date, and with today's date because 59 are less
than 70. A closing after today is refused.

## NEW-I What can still be used (rules 16, 24, 25)

Lacquer, kg, 1 decimal, in batches, MAIN: batch U, expires D: 7.5; batch V, expired D−1: 9.0. Level: minimum 10, target 26.
Then 2.5 more of a batch without expiry are received. Then 0.1 is issued from U.

**Answer.** 7.5 can be used (U through today): low, suggested 18.5, one notice to the keeper. After the receipt exactly 10.0: not low,
suggestion empty. After the issue 9.9: low, suggested 16.1, a second notice.

## NEW-J Many at once (rules 6, 8)

Castors, 100 pieces in MAIN. 40 people post an issue of 7 each at the same moment.

**Answer.** 14 succeed, 26 are told there is not enough, 2 are left.
