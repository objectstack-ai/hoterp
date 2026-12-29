---
"hoterp": minor
---

- A receipt or a delivery of 500 lines is posted faster: in less than half the time it took in 0.3.0 when all its lines have the same quantity, and in about four fifths of it when every line has another. A delivery is reversed faster too. So it is stopped after 30 seconds more rarely.
- When it is stopped all the same, the manual says what to do: nothing was posted, press **Post** again. The setting `OS_SANDBOX_WALL_CEILING_MS`, which gives every button more time, can be put into `.env`.
