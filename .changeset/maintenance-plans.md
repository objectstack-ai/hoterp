---
"hoterp": minor
---

HotERP now makes the jobs of your **maintenance plans**. Say what has to be done on a machine, how often, and whether the time counts from when
it was done or in fixed dates. Every hour, a quarter past, HotERP makes the jobs that are due, with the steps and parts of their plan, gives
each to its technician, and marks what is overdue. **Make Job Now** makes the next job at once.

- The check runs only where scheduled work is switched on: `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`, as in the compose file.
- A plan never has two unfinished jobs, also with several servers on one database.
- A machine with an unfinished job cannot be made inactive. A plan that has jobs is made inactive instead of being deleted.
