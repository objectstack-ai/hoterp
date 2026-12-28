---
"hoterp": patch
---

- When **Make Job Now** takes longer than 30 seconds on a very busy server and is stopped with an error, no maintenance job is left behind, and it can be pressed again. Until now the job could be there although the error was shown.
