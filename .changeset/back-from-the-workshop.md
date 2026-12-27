---
"hoterp": minor
---

What **Rework** sent to the workshop and comes back is held again. Until now it became usable stock.

- **Return** on a work order makes a line of its own for goods that came from held goods, on a draft for the warehouse where they were held. Lower each line to what is really there and post.
- The goods are then on the same held goods as before, also when everything on them was decided. **Left** goes up and the decision **Rework** goes down, and a quality manager decides again.
- A line without held goods brings back only what the work order used beyond that. HotERP refuses more, names the held goods and says what to press.
- When a stock manager reverses such a return, the decision is what it was. That is refused when less is left on the held goods. The issue of a rework is reversed only after the returns that brought its goods back, and so is the receipt that the goods came with.
- *Held Goods* and *Issuing Materials* in the manual say how, in English and Chinese.

**What changes for you:** a return that was posted before this version stays as it is, and its goods stay usable. If some of them are bad, press **Hold Goods** on them. A draft of a return from before that has goods of a rework on it can be refused now: delete it, and press **Return** on the work order again.
