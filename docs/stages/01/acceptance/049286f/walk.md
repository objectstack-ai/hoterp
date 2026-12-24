# Repeat of issues 97, 98 and 99, and Simplified Chinese

- **Commit:** `049286ffb1d5bd89330aea1bfc9b318bddbf93da`, ObjectStack 19.0.0, PostgreSQL 16.16 (`en-US`, ICU)
- **Day:** 2026-12-24
- **How:** the app built from that commit and started with `os start`. A browser on a desktop size (1440 × 900) and one that behaves like
  an iPhone 13. The numbers of lines and stock below were read from the database, not from the screen.
- **Who:** a stock clerk and a stock manager, each with one permission set besides Employee.
- **By:** a session that wrote no code of this stage. It did review pull requests 119 and 117 before.
- **Goods:** SCR-4X30 *Screw 4x30*: barcode 4012345000030, box (XBX) of 250 with barcode 4012345000900. HNG-60 *Hinge 60 mm*: no barcode
  of its own, box of 20 with barcode 4012345000917. STL-BAR *Bar Stool*: no barcode.

Six of the pictures are in [pictures](pictures/); the others named below were looked at and are not kept here.

**Result: 97, 98 and 99 are repaired, on both sizes.** Nothing found that puts a wrong number into the ledger. One new small fault (A below).

## 97: the item and unit that were chosen are saved

Clerk, both sizes, the same numbers on both. [Output](output/97-98-screens.txt)

| Where | Line entered | Saved |
|---|---|---|
| New receipt | choose Screw, 3, unit XBX | 3 XBX, 750 |
| | scan the box 4012345000900, 4 | 4 XBX, 1,000 |
| | choose Screw, correct it to Hinge, 6 | HNG-60, 6 H87, 6 |
| | scan the piece 4012345000030, 7 | 7 H87, 7 |
| | choose Hinge, 2, unit XBX | 2 XBX, 40 |
| Saved draft, **Edit** | the hinge line becomes Screw, 3, XBX | 3 XBX, 750 |
| | new line, Screw corrected to Hinge, 6 | HNG-60, 6 H87, 6 |
| | new line, scan the box, 4 | 4 XBX, 1,000 |
| | new line, Screw, 3, XBX | 3 XBX, 750 |
| | later: scan the box over the saved line of 6 hinges | SCR-4X30, 6 XBX, 1,500, as decided: a scan replaces |
| Count, clerk's page | scan the box, 5; choose Screw, correct it to Hinge, 9 | SCR-4X30 5; HNG-60 9 (a count is in the base unit) |

Choosing an item leaves **Barcode** empty in every case.
Pictures: `97a-new-before-save`, `97a-new-saved`, `97b-edit-before-save`, `97b-edit-saved`, `97c-scan-over-before`, `97d-count-saved`, each `-desktop` and `-phone`.

## 98: a barcode that contradicts the line is refused

**On the screen**, clerk, both sizes. After each refusal the number of lines and movements in the database was the one of before.

| Entered | Answer |
|---|---|
| Hinge chosen, 4012345000030 scanned | *Line 1: 4012345000030 is SCR-4X30 in H87, but the line says HNG-60 in H87. Enter the item and the unit, or only the barcode.* |
| Screw in XBX, 4012345000030 | *… is SCR-4X30 in H87, but the line says SCR-4X30 in XBX. …* |
| Screw chosen (H87 is filled in), box 4012345000900 scanned | refused, and the message says that choosing an item fills in its base unit and what to do |
| no item, unit XBX, 4012345000030 | *… is SCR-4X30 in H87, but the line says XBX. …* |
| barcode 999 | *Line 1: no item or unit has the barcode 999.* |
| Count: Bar Stool chosen, 4012345000030 scanned | *… is SCR-4X30, but the line says STL-BAR. Enter the item, or only the barcode.* |

Pictures: `98a` to `98f`.

**By import**, clerk, the seven rows of the issue and an eighth, both sizes: 4 created, 4 skipped.

| Row | Result |
|---|---|
| SCR-4X30, 3 box | 3 XBX, 750 |
| 4012345000900, 4 | 4 XBX, 1,000 |
| SCR-4X30, 4012345000900, 8 box | 8 XBX, 2,000 |
| 4012345000030, 7 box | refused, names H87 and XBX |
| SCR-4X30, 4012345000030, 10 box | refused, names both units |
| STL-BAR, 4012345000917, 11 box | refused, names HNG-60 and STL-BAR |
| STL-BAR, 4012345000030, 12 | refused, names SCR-4X30 and STL-BAR |
| SCR-4X30, 4012345000900, 15, no unit | 15 XBX, 3,750 |

[Desktop](output/98-import.txt), [phone](output/98-import-phone.txt); in the first file the phone run ends with an error of my script, which looked for the button *Import*. On a
phone it is in the menu with the three dots. Pictures: `98i-…`.

**By the API**, clerk: eleven new lines, two changes of saved lines and four lines of a count. The same answers, 400 for every contradiction, and
a refused change leaves the line as it was. [Output](output/98-api.txt)

## 99: only what is saved is posted

"Can be pressed" means that the button is on the screen, is active and nothing lies over it at its middle.

| Step | Desktop | Phone |
|---|---|---|
| Clerk: receipt of 3 stools, **Edit**, type 30 | Post is covered; only Cancel and Update can be pressed | the same |
| Escape, then **Cancel** | the first closes nothing; 3 is still saved | the same |
| **Edit**, 30, **Update**, **Post** | on hand 0 → 30 | on hand 30 → 60 |
| Manager: 3 hinges on hand, **Load Stock**, **Edit**, 5, **Update** | 5 saved | the same |
| **Edit**, 2 and a note | Post, Work Out Differences and Load Stock are covered | the same; Load Stock is in the menu of the page, which is covered |
| **Update** | 2 and the note are saved by the one button | the same |
| **Work Out Differences**, **Post** | system 3, difference -1, on hand 3 → 2 | the same |
| Clerk: **Load Stock**, 4 typed into the grid of the page, not saved | the clerk has no Post and no Work Out Differences | the same |
| **Load Stock** pressed over it, then **Save** | 4 stays on the screen, then is saved; still there when the page is opened again | the same |

The page of the clerk shows neither the system's quantity nor a difference.
[Output](output/99-screens.txt), [manager on the phone](output/99-b-phone.txt): the first run on the phone stopped because my script looked for *Load Stock* outside the menu. Pictures: `99a` to `99c`.

## Simplified Chinese

- **By the browser's language** and **by hand** (menu of the person, *Language*, 简体中文): the choice is kept after the page is loaded again. [Output](output/zh-switch.txt)
- **Screens:** Home, 16 lists and forms as clerk on both sizes, some of them as manager and master data keeper on the desktop size. Menus, columns, choices, buttons, help texts and units in lists are
  Chinese. [What was read, and every English word that was found](output/zh-pages.txt)
- **Refusals:** the five of a barcode or a unit, not enough stock (*MAIN 的 STL-BAR 库存不足：需要 1000，现有 60。*), a count without quantities, a count without lines; on both sizes. The question before Post and *已过账* too.
  [Output](output/zh-refusals-print.txt), [count](output/zh-count.txt)
- **Print:** slip and counting sheet, as PDF (`zh-slip.pdf`, `zh-sheet.pdf`) and on both screens. The sheet does not show the system's quantity.
- **Import with the columns of the manual:** 1 created, 3 refused, reasons in Chinese, both sizes. [Output](output/zh-import.txt)

**Still English on a Chinese screen**
- Known: names of units inside a refusal, *H87 (piece), XBX (box)* (#95); codes on the slip and in *历史库存* (#68, objectstack#44800); the empty list on Home (#64); the manual (decided).
- Not on a card, as far as I saw: *The dataset returned no rows for this report's scope.* in an empty *即将到期的批次*. It is the platform's.

## New, none holds the release

Both are [#147](https://github.com/objectstack-ai/hoterp/issues/147).

**A. "Line undefined".** A line that is refused before it belongs to a movement says *Line undefined: choose an item, or scan its barcode.*, in Chinese *第 undefined 行：…*.
A person meets it when the columns of a file are not named as in the manual: every row is refused with it, and it does not say that the columns are the reason. Nothing is saved. Cause: `String(line.line_number)`
in `stock-movement-line.hook.ts:62`; `stock-count-line.hook.ts:64` does the same on a count (tried over the API). To repeat: import `Document,Product,Code,Lot,Pieces,Per` with any row, or create a line over the API with a quantity only.

**B. Small.**
- An import names two numbers: *Row 5: Line 4: …*. *Line* is the number the line would have had in the movement, so several rows say the same.
- On a phone the list of all movement lines shows a dash where the movement's number belongs. Only an import leads there.
- An empty list *Closing* tells the manager that nothing can be created here, beside the button that creates one. It is the platform's text for lists that cannot be changed.

## Not verified

A real phone, scanner or printer. The window *Lines › New* on a draft. Chinese as manager and master data keeper on a phone. Unsaved changes over a slow connection (known limit, objectstack#44855). Docker.
