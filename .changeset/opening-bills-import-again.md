---
"hoterp": minor
---

An import of opening bills changes a draft only when that is an opening bill of the same customer with the same number.

- Capitals and small letters do not matter. An ordinary draft with the same **Reference** stays as it is.
- A row without a **Bill Date** is refused, and so are two rows with the same number.
- **Settled Outside** makes one draft for each customer and currency, whatever payment terms the orders have.
- Another currency on a bill that has lines is refused with one plain sentence, before anybody is asked for an exchange rate.
