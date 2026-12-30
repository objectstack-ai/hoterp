---
title: Bills of Materials
description: What a product is made of and how, its versions, and which one is in force.
order: 2
---

# Bills of Materials

A bill of materials says what a product is made of and which operations make it. A work order copies it, so a bill of materials is written once and used every time.
You find them under **Production**, **Bills of Materials**. Whoever holds *Production* writes them. A stock manager and a quality manager may read them besides, and a quality manager sets the
**Inspection Plan** of an operation on a draft. Everybody else sees the materials and instructions of the work orders.

## Writing One

1. If your operations are done at certain places, enter those first under **Work Centers**: a machine, a bench or a group of people, each with a code and a name. The
   **Hourly Rate** is seen and entered only by those who see costs. You can leave work centers out altogether.
   Without a work center, or without a rate, the time of an operation counts as zero in the [cost of the product](./erp_making_costs.md). A rate counts for what is reported after it was entered.
2. Press **New** in **Bills of Materials** and choose the **Product**. A product is an item like any other, so it has to be there already. An item with a bill of
   materials can still be bought.
3. **Makes** is the quantity of the product that the materials and the minutes are for. Leave 1, or write the quantity that comes out of one piece of material.
4. **May Make More By** is how much more than ordered may be reported, in percent. 0 is nothing more.
5. Save. The bill of materials is a draft with the next version number of its product, such as *DESK · 1*.
6. Press **Edit** and add the **Operations** and the **Materials**.

You need not enter operations. Then everything is reported in one step.

**Half a board is not possible** when boards are kept in whole numbers. Write the bill of materials for two products and one board: **Makes** 2, and the quantity 1. A box
is possible as long as whole pieces come out: 0.335 box of 200 is 67 screws, and 0.3333 box is refused.

### Materials

- **Quantity** and **Unit**: for the quantity that the bill of materials makes, in the base unit of the item or in one of its other units. Choose the unit
  from the list, by its name.
- **Waste** in percent is added to what a work order asks for. 4 legs with 5 percent for 100 tables are 420.
- **How It Is Taken**: *When Reported* takes the material out of stock by itself when somebody reports what was made. *By Hand* means that somebody issues it. An item that
  is kept in batches is always issued by hand, because a report cannot know which batch was used.
- **Operation** is the one that uses the material. Left empty, it is the first one that is reported.

### Operations

- **Number** gives the order: 10, 20, 30. The gaps leave room for one more in between.
- **Setup Minutes** are for the whole order, and **Minutes** for the quantity that the bill of materials makes.
- **Reported**: tick it when you want to know how many pieces have passed here. The last operation is always reported, and Activate ticks it for you.
- **Inspection Plan**: choose one when the good pieces are to be inspected before they go on. Activate then makes the operation a reported one. Each report
  then makes an inspection: see [What the Workshop Made](./erp_quality_inspections.md#what-the-workshop-made).
- **Service** is for an operation that a supplier does: see [Work Done Outside](./erp_making_outside_start.md).
- **Instructions** and the files you attach to an operation are shown to whoever does the work.

## Activate

A draft is not used yet. Press **Activate**: new work orders for the product take this version from now on, and the version that was active is *Retired*. An active or
retired version cannot be edited any more. Work orders that are there already stay as they are.

- **From then on the quantities are fixed.** When a box holds 250 screws instead of 200 one day, a version that was activated before still means 200. A new version takes
  what the box holds then.
- **Several at once**: tick them in the list **Drafts** and press **Activate**. They are activated one after the other, in the order of their item codes, and leave
  the list. When one is refused, those before it are active, and the ones after it are still drafts. The message names those that are active, the one that was refused, and why.
  When there are more than one press has time for, the message says so. Press **Activate** again for the rest: those that are active already are passed over.
- **An old version** can be activated again. It has the quantities it had.
- **The product, its base unit, its decimals and whether it has batches** cannot change any more once a version was activated, and neither can those of its materials.

When Activate refuses, the message names every line that has to be corrected. Often it is one of these:

| It says | What to do |
|---|---|
| … is inactive | Choose another material, or ask whoever keeps the items to make it active again. |
| … is kept in batches, so it is issued by hand | Set **How It Is Taken** to *By Hand* on that line. |
| … is not reported | Tick **Reported** on the operation, or choose another one on the line. |
| … the inspection plan … is inactive | Choose another plan on that operation, or ask a quality manager to make it active again. |
| … no longer has the unit … | Choose another unit on that line. |
| … would be made of itself | The way round is written there, such as *DESK, TOP, DESK*. One of these bills of materials names something that contains the product. |

## New Version

To change a bill of materials that was activated, press **New Version** on it. You get a draft with the same materials and operations and the next version number. Change it and
activate it. Until then the old version stays in force.

⚠ **Attachments are not copied**, neither those of the bill of materials nor those of its operations, because a new version often comes with a new drawing. The message says so when
there are any. Add those that still apply before you activate the new version: a work order shows the files of the version it was made with.

## Where an Item Is Used

The page of an item shows its **Bills of Materials**, and under **Used In** those that it is a material of. Look there before you change or stop buying it.

## Importing Them

Bills of materials come in three files, one after the other: the bills of materials, their operations, their materials. Work centers come before them. How an import works is
described in [Importing From a Spreadsheet](./erp_setup_import.md): name the columns exactly as here.

⚠ **Write decimals with a point: `1.250`, not `1,250`.** In an import `1,250` is saved as 1250, without a warning.

**1. Work centers**, in the list **Work Centers**. A code that is there already is changed. Leave out **Hourly Rate** if you do not see costs; somebody who does enters it before work is reported there. **Supplier** is the
code of the supplier who does the work there, and stays empty where you do it yourself.

```csv
Code,Name,Hourly Rate,Supplier,Note,Active
SAW,Panel Saw,48,,,yes
BENCH,Assembly Bench,36,,,yes
```

**2. Bills of materials**, in the list **Bills of Materials**. **Product** is the code of the item. The program gives the version numbers: the first one of `TABLE` is
called `TABLE · 1`. The two files after this one name the bill of materials that way.

```csv
Product,Makes,May Make More By,Note
TABLE,2,5,Two tables from one board
TRAY,10,0,
```

**3. Operations**, in the list of [operations](/_console/apps/app.objectstack.hoterp/erp_bill_of_materials_operation). A number that is there already on that bill of materials is
changed. **Service** is the code of the service that a supplier does, and stays empty otherwise. **Inspection Plan** is the name of a plan, and may stay empty.

```csv
Bill of Materials,Number,Name,Work Center,Service,Setup Minutes,Minutes,Reported,Inspection Plan,Instructions
TABLE · 1,10,Saw,SAW,,15,24,no,,Grain along the length
TABLE · 1,20,Assemble,BENCH,,5,30,yes,,
TRAY · 1,10,Saw,SAW,,5,40,yes,,
```

**4. Materials**, in the list of [materials](/_console/apps/app.objectstack.hoterp/erp_bill_of_materials_line). **Unit** is written like a base unit, such as *box*, and left empty it is the
base unit. **How It Is Taken** is *When Reported* or *By Hand*, and may stay empty.

```csv
Bill of Materials,Item,Quantity,Unit,Waste,How It Is Taken,Operation
TABLE · 1,BOARD,1,,0,When Reported,
TABLE · 1,SCREW,0.16,box,5,,Assemble
TRAY · 1,BOARD,1,,,By Hand,
```

Then open the list **Drafts**, look at a few of them, tick them and press **Activate**.

- The sign in `TABLE · 1` is a dot in the middle with a space on each side. Copy it from the name in the list.
- ⚠ **Importing the second or the fourth file twice adds everything twice**: another version of each product, or the same materials again. Import only the refused rows again. If it
  happened, delete the drafts and start over.
