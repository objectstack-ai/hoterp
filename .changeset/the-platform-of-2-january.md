---
"hoterp": minor
---

HotERP runs on the platform's version `19.2.0-next.20270102.1`.

- **Background jobs run by themselves now.** What runs low, costs, plans, reserved stock and maintenance plans were worked out only with `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`. Without that setting they run now too. To keep them off, set it to `false` before the update.
- **Approvals**: whoever asked for one gets a notice also when an administrator presses **Recall**.
- **What a customer has overdue** is said in the language of whoever reads it, on a draft order and at **Confirm**, and no longer in the language of the company.
- **Recycle bin**: a record whose customer, supplier, warehouse or item has been deleted meanwhile does not come back before that one is restored. The message names it.
