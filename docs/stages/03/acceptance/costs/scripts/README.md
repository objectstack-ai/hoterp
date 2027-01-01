# The scripts of this acceptance

Kept as they were run, with the paths of that machine: everything lies in `/home/claude/acc`, the scripts in `m/`, the built app in `app/`, PostgreSQL listens on port 5433. They are made for throwing away, not for reading. What they found
stands in [`acceptance-costs.md`](../../../acceptance-costs.md). They write through the REST interface or the screen, as the person who does the work, and read the database to compare. Three load rows with SQL, because no person could type them:
`big.py` and `late.mjs` (an item that has moved very many times) and `more.sql`.

| File | What it holds |
|---|---|
| `serve.sh`, `setup`, `lib`, `kit`, `ck`, `v0`, `wo` | a server on a database of its own, the people with their positions, and what the scripts share |
| `one.sh`, `many.sh`, `reg.sh`, `rest.sh`, `made.sh`, `ups.sh`, `co.sh` | which script runs in which company |
| `own-c`, `own-d`, `v5` | the twelve new examples, and EX-05-55a, 55b and 60 |
| `v1`, `ex70`, `found` | costs and margins |
| `v2` | closing, the month in figures and the export, one company for each case |
| `v3`, `v4`, `v8` | approvals; who reads and writes costs; work in progress and losses |
| `v6`, `v7` | the examples of parts 4C and 5C, in one company and over several days |
| `e1` to `e5`, `own`, `roles` | the examples of parts 3A and 3B |
| `upfill`, `same`, `upcheck` | the update: filling the older version, every row compared, work afterwards |
| `agent4`, `mcp` | the AI agent, and the refusals in Chinese |
| `walk4.cjs`, `walk5.cjs`, `wk.sh` | the screens: `node walk4.cjs computer en` |
| `big`, `late`, `latecheck.py` | an item that has moved very many times |
| `seal.sh`, `press24`, `speed`, `speed4`, `ten`, `ten2`, `speedall.sh`, `volfix.sql` | the times |
| `crowd`, `crowdcost`, `crowdpeople` | forty people at once |
| `miss`, `miss2`, `miss3`, `miss4`, `miss5`, `form163.cjs` with `walk.cjs`, `b133`, `sees`, `role217`, `e218` with `serve-usd.sh` and `setup0` | what the first reading of the record found missing: more examples, and who reads an amount |
| `screen.cjs` | the missing deposit, a late customer, margins and the month in figures on a page |
| `paid` | filling 0.3.0 with payments, and what is right after the update |
| `agent` | Bill, Post and Match over MCP |
| `install.sh`, `first.cjs`, `open.cjs` | the installation page |
| `about2.cjs`, `serve-app.sh` | *About HotERP* after the change of the licence, on a build of another commit |
| `mo.sh`, `manyorders.ts`, `rule131.sh`, `loadvol3.ts` | many finished work orders, and the volume; they load rows with SQL too |
| `demo3`, `states` | the demo company |
| `whole`, `clockfile.cjs` | whether all books agree; a server whose clock is moved |
| `r75`, `walk6.cjs` | a cost set for goods that all went back, over REST and on the screen |
| `turns`, `lim.py`, `stuck.sh`, `closeit`, `two.sh`, `onlymain` | the job when its time is over; costs that an older build could not finish; two servers |
| `upcheck2`, `upcheck3`, `upcheck5`, `upfill2`, `upfill3`, `upfill5` | the updates from 0.2.0 and 0.3.0 |
| `cost500`, `seal2.sh`, `mkvn2.sh`, `prepvn2`, `speedq.sh`, `sv.sh`, `orderbig`, `runplan`, `planall.sh`, `tenlooks`, `tenopen.cjs` | more of the times, those in a browser among them |
