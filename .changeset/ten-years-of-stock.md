---
"hoterp": patch
---

The stock ledger, the value ledger and the page of an item or a warehouse open quickly with ten years of data too, and the costing job needs less time to find out every ten minutes that nothing is new: 2.7 seconds instead of 13.7 with 10,000,000 rows in each ledger. With 10,000,000 rows the stock ledger showed its first rows after 4.2 seconds, and now after 1.6.

The first start after the update builds six indexes, and people can sign in when they are done. With 10,000,000 rows in each ledger this took about a minute on the computer it was measured on, and the database grew by about 1.7 GB. With fewer rows both are smaller. Let no backup run during this start: the indexes wait for it. A start that takes longer than two minutes ends with the error "start timeout after 120000ms". That can happen on a slower server or with many more rows. HotERP then starts again by itself and goes on with the indexes that are missing. Nothing is lost. Posting a document of 500 lines took up to 0.3 seconds longer.
