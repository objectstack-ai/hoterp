---
"hoterp": patch
---

If people open HotERP at another address than `http://localhost:8080`, set `OS_BASE_URL` in the `.env` file beside `docker-compose.yml` before
the first start. Sign-in is refused at any other address. The README now leads through trying, installing and backing up HotERP.
