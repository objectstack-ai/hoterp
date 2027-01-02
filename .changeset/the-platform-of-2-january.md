---
"hoterp": minor
---

HotERP runs on the platform's version `19.2.0-next.20270102.1`.

- **Background jobs run by themselves now.** What runs low, costs, plans, reserved stock and maintenance plans were worked out only with `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`. Without that setting they run now too. To keep them off, set it to `false` before the update.
- **Approvals**: whoever asked for one gets a notice also when an administrator presses **Recall**.
- **What a customer has overdue** is said in the language of whoever reads it, on a draft order and at **Confirm**, and no longer in the language of the company.
- **Recycle bin**: a record whose customer, supplier, warehouse or item has been deleted meanwhile does not come back before that one is restored. The message names it.
- **Number of Lines** is empty on stock movements and purchase requests from before the update. An approver who presses **Post** or **Submit** on such a draft is told that it has changed, and cannot approve it that way. Run this once after the new version has started for the first time: `pnpm exec objectstack migrate summary-nulls --apply --yes`. It fills them all, and can be run again.
- **Tables of lines** on the page of a document keep their columns when all of them are empty, such as *Batch*, or *Production Report* on a receipt. So that the amount stays in view, an order shows *Open* and *Reserved* once it has been confirmed, and columns that are seldom filled come last. *Shelf* is there where the document's warehouse has shelves.
- **Permission sets of your own**: in Chinese, the capabilities of HotERP have Chinese names now, such as **查看和录入成本** for *See and enter costs*. The Chinese manual names them by these words.
- **Export** writes the columns that a list shows, and no hidden ones any more. So that a spreadsheet still says in which unit a quantity is, *On Hand*, the ledger, *Inspections* and *Holds* show *Unit* as one of the last columns, and the ledger also *Line* and *Posted By*. Any other column can be shown under the list's view settings before the export.
