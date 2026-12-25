---
"hoterp": patch
---

The time zone may be set with `OS_LOCALIZATION_TIMEZONE` on the server everywhere now.

- Messages about a standstill of a machine name the time in that zone. They named it in the zone from **Setup** until now, or in UTC.
- *Maintenance Plans* and *When Something Is Wrong* on the website: `OS_LOCALIZATION_TIMEZONE` on the server goes before the time zone from
  **Setup**, for the maintenance check too. You need not remove it any more.
- In Simplified Chinese, the refusal of an operation behind the last one, once pieces are reported, is worded more clearly.
