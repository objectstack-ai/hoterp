---
"hoterp": minor
---

What a customer owed on the day you start is brought over **once**, and the currency of a bill comes with the customer.

- An opening bill is posted once for each customer and **Reference**. A second one is refused, and the message names the first. After that is reversed, the reference is free again.
- An opening bill without a due date is due on its bill date.
- An import of opening bills changes a draft only when that is an opening bill with the same number, in capitals or small letters. An ordinary draft with the same **Reference** stays as it is. A row without a **Bill Date** is refused, and so are two rows with the same number.
- **Currency** on a new bill is filled in when you choose the customer, and stays when the bill has lines and another customer is chosen.
- While no currency is chosen for the company, a bill or a payment is refused with a message that says where to choose it.
- A bill in a currency without an exchange rate for its day is refused with a message that says who enters one. A rate that is corrected later reaches a draft when it is next saved.
- **Settled Outside** makes one draft for each customer and currency, whatever payment terms the orders have.
- Another currency on a bill that has lines is refused with one plain sentence, before anybody is asked for an exchange rate.
