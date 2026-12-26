---
"hoterp": patch
---

What was owed on the first day, and bills in another currency:

- An import of opening bills changes only the opening draft of the same customer with the same reference. Until now a program that called the import and named its own matching fields could turn an ordinary draft into an opening bill, or change the opening draft of another customer. Such a row is refused now. The **Import** button never did that.
- An imported draft can be changed by hand like any other. Changing its **Kind** no longer brings a message about a spreadsheet.
- The manual says what **Bill Date** is in the spreadsheet: the day you start with HotERP. **Due Date** says how long a bill has been overdue.
- After an exchange rate was corrected, a draft with 500 lines is saved in less than half the time.
