---
"hoterp": patch
---

**Statement** comes sooner where many bills of its period are still open, for a customer or a supplier. With 1,500 bills of the period that are all open it took 1.7 seconds instead of 3.1 on one machine. Where most of what is open is older than the period, or most of the period is paid, it takes about as long as before. It shows and prints the same.

A bill of the period that is still open is stored as one *Statement Line* instead of two: whoever reads these lines over the API finds *Part* with the new value `both` on it.
