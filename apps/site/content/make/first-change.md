---
title: Your First Change
description: Add a field of your own to HotERP, without a developer.
---

Your company writes down something that HotERP has no field for. Take the care instructions of a piece of furniture. An administrator adds the field in a few
minutes, and nobody has to stop working.

⚠️ Everyone sees it at once. Try it first on the [demo company](/docs/try), where you sign in as `admin@objectos.ai`.

## Adding a Field

1. Open **Items** in HotERP. Press the name **HotERP** at the top of the menu and choose **View in App Studio**. The definition of an item opens.
   It says *Read-only package*: HotERP itself stays as it was installed, and your change is kept beside it.
2. Press **Add field**. Enter the **Label**, here *Care Instructions*, and choose the **Type**. *Text* is one line.
3. Press **Create**. On the right you can set more, such as a **Help text** that stands below the field.
4. Press **Save** at the top. Nothing has changed until then. *Saved, live now: Item* confirms it.

## Looking at It

Open an item and press **Edit**. The new field stands near the end, under **Other**. Whoever may change items can fill it in. The API has it too,
under a name that ends in `__c`, here `care_instructions__c`.

On a document, such as a sales order, the field stands on its page after HotERP's own fields. If you drag it into another group under **Field layout**, it can stand there
and at the end too. The pages of bills and payments do not show it yet. There you see it when you press **Edit** on a draft.

A list does not show the field by itself. Each person can add the column under **View settings › Add column**.

## After an Update of HotERP

An update replaces HotERP's own files. Your field and what was entered in it are not among them: they are in the database, and a
[backup](/docs/run/backup) holds them too. Make one before every [update](/docs/run/update). Afterwards open one item that has the field filled in, and look
whether it is as before.

## Before You Go On

- **Think of the type first.** Changing it later, or removing the field, can cost what people have entered. Make a [backup](/docs/run/backup) before you do
  either, and read what Studio says before it saves.
- **Think twice before you tick *Required*.** Whoever creates an item, or imports a list of them, then has to fill the field in every time.
- **Your assistant can help** with further changes once you have made the first one yourself: [connect it](/docs/basics/agents) as the administrator. What it writes
  is a draft, and you publish it.
- **Other rules, new screens, a new document?** Those are changes to HotERP's own files: see [Change HotERP](/docs/change).
