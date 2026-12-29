---
"hoterp": minor
---

Whoever creates or changes a supplier's bill or credit, or one of its lines, now needs **See and enter costs** beside the right to enter it: on a form, by an import, over the API, and with **Bill**, **Credit** and **Settled Outside**. The positions of HotERP that enter these bills have it. ⚠️ If a permission set of your own enters suppliers' bills, add this capability to it, or give its holders the position **Sees Costs** too. Whoever administers the installation and holds no position cannot enter or change suppliers' bills either, until they give themselves a position that holds it.

**Approve** on a payment or a supplier's bill is refused when somebody has changed the draft or one of its lines since the page was opened, and asks to read it again. A program that presses **Approve** over the API sends the draft's `updated_at`, as it read it, as the parameter `updated_at`.
