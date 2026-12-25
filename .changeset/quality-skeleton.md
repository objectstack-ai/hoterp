---
"hoterp": minor
---

Quality: the ground for inspecting goods, holding goods and blocking batches. Its menu, lists and printed sheets are there, with two new permission sets, *Inspector* and *Quality Manager*, each with a position. The buttons say that they are not built yet; they come one after the other.

*On Hand* shows beside each quantity how much of it waits for an inspection, how much is held and how much is **usable here**. Nobody can take what waits or is held. As long as nothing is inspected or held, nothing you post changes.

**After the upgrade** run this once, while nobody posts: `docker compose exec app os migrate stored-expressions --object erp_stock_balance --apply --yes`. It took five minutes for 50,000 rows of stock. Until then *Usable Here* is empty for goods that have not moved since, and a filter on it leaves them out. Everything else works without it.

If you made permission sets of your own that change items or supplier items, read *Permission Sets of Your Own* in the manual before you give somebody *Quality Manager* as well.
