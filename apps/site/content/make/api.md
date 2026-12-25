---
title: The API
description: Read stock and enter movements from a web shop, a scale or a script of your own.
---

Everything on the screens can be reached over HTTP with JSON, under the same rules: a program may do what the person whose key it uses may do.

## A Key

1. In **Setup**, create an account for the program, such as *Web Shop*, and give it no more than it needs. To read items and what is on hand it
   needs no position. To enter receipts and issues it is a *Stock Clerk*. See [Who May Do What](/docs/setup/roles).
2. Sign in with that account, press the name and choose **Connect an AI Assistant**. Under **Connected** press **New API key** and name it.
3. Copy the key now: it is shown once. Keep it where you keep passwords.

⚠️ Whoever holds the key can do what the account can, and that may include posting. Keep it on your server, never in a web page or an app that others can open,
and send it only to an `https://` address.

A key works for 90 days, unless your administrator has set another time. Make the next one before that, give it to the program, and press **Revoke** beside the old one.
When a key has ended, every request answers 401 or 403. Let your program tell someone then: otherwise orders stop arriving and nobody notices.

The examples below use two variables. After the second line paste the key and press Enter. Typed into a command, it would stay in the history of the shell.

```bash
HOTERP=https://erp.example.com/api/v1
read -rs KEY
```

## Reading

What is on hand of the item `CHR-OAK`, in each warehouse:

```bash
curl -sG "$HOTERP/data/erp_stock_balance" -H "x-api-key: $KEY" \
  --data-urlencode 'filter={"item":{"code":"CHR-OAK"}}' \
  --data-urlencode 'expand=item,warehouse'
```

The answer has the rows under `records`, each with `on_hand` in the base unit.

⚠️ An item that is kept in batches has one row for each batch. Add them up, without those whose `expires_on` has passed: expired goods cannot be sold.

Drafts are not subtracted. When a person posts the orders of your shop later, the shop has to count what it has sold in the meantime itself.

The parameters `select`, `sort`, `top` and `skip` choose the columns, the order and
the page. A wrong name is refused and not ignored.

| Name | Holds |
|---|---|
| `erp_item`, `erp_item_unit`, `erp_item_group` | items, their other units, their groups |
| `erp_warehouse`, `erp_customer`, `erp_supplier` | warehouses and partners |
| `erp_batch` | batches |
| `erp_stock_balance` | what is on hand |
| `erp_stock_ledger` | every change of stock |
| `erp_stock_movement`, `erp_stock_movement_line` | movements and their lines |
| `erp_stock_count`, `erp_stock_count_line` | counts and their lines |

The names of the fields are in [`src/objects`](https://github.com/objectstack-ai/hoterp/tree/main/src/objects).

## Entering a Movement

Send the movement and its lines in one request. Either all of it is saved or nothing. `{"$ref": 0}` stands for the record that the first operation creates.
Warehouses and items are named by their `id`, which you read once by their code.

```bash
curl -s "$HOTERP/batch" -H "x-api-key: $KEY" -H 'content-type: application/json' -d '{
  "operations": [
    { "object": "erp_stock_movement", "action": "create", "data": {
        "movement_type": "issue", "reason": "sale",
        "from_warehouse": "ID_OF_THE_WAREHOUSE", "party_document_number": "WEB-1001" } },
    { "object": "erp_stock_movement_line", "action": "create", "data": {
        "stock_movement": { "$ref": 0 }, "item": "ID_OF_THE_ITEM", "quantity": 2 } }
  ]
}'
```

A line of an item that is kept in batches also names its `batch`. One request takes 200 operations, so a movement and 199 lines.

Put the number of your order into `party_document_number`. HotERP does not refuse the same number twice. So when a connection breaks off, look for it before you
send the order again:

```bash
curl -sG "$HOTERP/data/erp_stock_movement" -H "x-api-key: $KEY" \
  --data-urlencode 'party_document_number=WEB-1001' --data-urlencode 'select=id,movement_number,status'
```

This is a draft. A person can look at it and post it. When your program is to post it, it names the `id` of the movement, the first of the `results`:

```bash
curl -s "$HOTERP/actions/erp_stock_movement/erp_post_movement" -H "x-api-key: $KEY" \
  -H 'content-type: application/json' -d '{ "recordId": "ID_OF_THE_MOVEMENT" }'
```

## When It Is Refused

The status is 400 or higher. Reading and `/batch` answer with the reason in `error` and a `code` for your program:

```json
{ "error": "Reason is required", "code": "VALIDATION_FAILED" }
```

Nothing of the request is saved then. Posting puts the reason one level deeper, in `userMessage`. When goods are missing the status is 409:

```json
{ "success": false, "error": { "declaredCode": "NOT_ENOUGH_STOCK",
  "userMessage": "Not enough CHR-OAK in STORE: 2000 asked, 13 on hand." } }
```

Nothing is posted, but the draft stays, so someone has to look after it.

More about filters, pages and large amounts is in the [documentation of the platform](https://objectstack.ai/docs/api/data-api).
