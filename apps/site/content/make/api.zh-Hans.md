---
title: API
description: 从网上商店、电子秤或你自己的脚本读取库存、录入出入库单。
---

界面上能做的事，都可以通过 HTTP 和 JSON 来做，规则也一样：密钥属于谁，程序就能做谁能做的事。

## 密钥

1. 在**系统设置**里为程序创建一个账号，例如“网上商店”，只给它必需的权限。只读取物料和现有库存，不需要岗位。要录入入库单和出库单，就分配**仓管员**岗位。见[各岗位能做什么](/zh-Hans/docs/setup/roles)。
2. 用这个账号登录，点左下角的姓名，选择**连接 AI 助手**。在**已连接**下面点**新建 API 密钥**，给它起个名称。
3. 马上复制密钥：它只显示一次。请像保管密码一样保管它。

⚠️ 谁拿到密钥，谁就能做这个账号能做的事，可能也包括过账。请把它放在你的服务器上，绝不要写进别人能打开的网页或应用里，并且只发送给 `https://` 网址。

密钥的有效期是 90 天，除非管理员设置了别的期限。请在到期之前新建一个交给程序，再点旧密钥旁边的**撤销**。密钥失效后，每个请求都会返回 401 或 403。请让程序在这时通知某个人，否则订单不再进来，也没有人发现。

下面的例子用到两个变量。运行第二行之后，粘贴密钥并按回车。如果直接写在命令里，密钥会留在 shell 的历史记录里。

```bash
HOTERP=https://erp.example.com/api/v1
read -rs KEY
```

## 读取

物料 `CHR-OAK` 在每个仓库的现有库存：

```bash
curl -sG "$HOTERP/data/erp_stock_balance" -H "x-api-key: $KEY" \
  --data-urlencode 'filter={"item":{"code":"CHR-OAK"}}' \
  --data-urlencode 'expand=item,warehouse'
```

返回的行在 `records` 里，每一行的 `on_hand` 是以基本单位计的数量。

⚠️ 按批次管理的物料，每个批次一行。请把它们加起来，但不要算 `expires_on` 已经过去的批次：过期的货不能销售。

草稿不会从现有库存里减掉。如果网上商店的订单要等人来过账，这段时间里卖出的数量，要由商店自己计算。

参数 `select`、`sort`、`top` 和 `skip` 用来选择列、排序和分页。写错的名称会被拒绝，不会被忽略。

| 名称 | 内容 |
|---|---|
| `erp_item`、`erp_item_unit`、`erp_item_group` | 物料、物料的其他单位、物料组 |
| `erp_warehouse`、`erp_customer`、`erp_supplier` | 仓库、客户、供应商 |
| `erp_batch` | 批次 |
| `erp_stock_balance` | 现有库存 |
| `erp_stock_ledger` | 库存的每一笔变化 |
| `erp_stock_movement`、`erp_stock_movement_line` | 出入库单及其明细 |
| `erp_stock_count`、`erp_stock_count_line` | 盘点单及其明细 |

字段的名称见 [`src/objects`](https://github.com/objectstack-ai/hoterp/tree/main/src/objects)。

## 录入出入库单

在一个请求里发送单据和它的明细。要么全部保存，要么什么都不保存。`{"$ref": 0}` 指第一个操作创建的记录。仓库和物料用 `id` 来指定，你可以先按编码读取一次它们的 `id`。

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

按批次管理的物料，明细里还要写 `batch`。一个请求最多 200 个操作，也就是一张单据加 199 行明细。

请把你的订单号写进 `party_document_number`。同一个号码出现两次，HotERP 不会拒绝。所以连接中断时，请先查一下这个号码，再决定要不要重新发送：

```bash
curl -sG "$HOTERP/data/erp_stock_movement" -H "x-api-key: $KEY" \
  --data-urlencode 'party_document_number=WEB-1001' --data-urlencode 'select=id,movement_number,status'
```

这样录入的是草稿，可以由人查看并过账。如果要让程序过账，它要写明单据的 `id`，也就是 `results` 里的第一个：

```bash
curl -s "$HOTERP/actions/erp_stock_movement/erp_post_movement" -H "x-api-key: $KEY" \
  -H 'content-type: application/json' -d '{ "recordId": "ID_OF_THE_MOVEMENT" }'
```

## 被拒绝时

状态码是 400 或更高。读取和 `/batch` 会在 `error` 里写明原因，并在 `code` 里给出供程序判断的代码：

```json
{ "error": "Reason is required", "code": "VALIDATION_FAILED" }
```

这时，请求里的内容都没有保存。过账时，原因在更深一层的 `userMessage` 里。库存不足时，状态码是 409：

```json
{ "success": false, "error": { "declaredCode": "NOT_ENOUGH_STOCK",
  "userMessage": "Not enough CHR-OAK in STORE: 2000 asked, 13 on hand." } }
```

这时没有过账，但草稿还在，所以要有人来处理它。

关于筛选、分页和大量数据，见[平台的文档](https://objectstack.ai/docs/api/data-api)（英文）。
