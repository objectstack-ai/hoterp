---
"hoterp": minor
---

HotERP tells people in their notifications, under the bell, when a maintenance job needs them.

- Whoever a job is assigned to is told, unless they assigned it to themselves. When it becomes overdue they are told again, together with
  the person responsible for the machine. Whoever reported a fault is told when it is repaired or cancelled, and the keeper of the warehouse
  when parts are asked for.
- Each notice comes once, in the language of the company, also with several servers on one database.
- When the person is banned or has left the organization, the owner and the administrators get the notice instead, and read why.
- Overdue jobs are found by an hourly check, which runs only where scheduled work is switched on:
  `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`, as in the compose file.
- Nothing rings a phone. Technicians look at **My Maintenance Jobs**, and whoever reports a machine that stands still and hears nothing
  calls the person the answer names.
