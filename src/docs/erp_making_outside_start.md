---
title: Work Done Outside
description: Which operations a supplier does for you, and who it is.
order: 8
---

# Work Done Outside

Coating, hardening, sewing: some operations are done by a supplier, who gets your pieces and sends them back. You buy such an operation like a service, one for each
piece. It stays an operation of the work order, between the ones before and after it.

## The Service

Enter what you buy as an [item](./erp_setup_master_data.md) whose **Kind** is *Service*, such as *COATING*. Its base unit has to be that of the product: whoever counts frames in
pieces buys the coating by the piece as well. If the supplier charges by weight or by the hour, work out the price for one piece.

Give these services an item group of their own, so that your accountant can book them to the account for production: see [Outside Work in the Accounts](./erp_money_export.md#outside-work-in-the-accounts).

Once an activated bill of materials or a work order names the service, its base unit, its decimals and its **Kind** cannot change any more. For another unit enter a new item.

## On a Bill of Materials

1. Open the draft, and on the operation choose the **Service**.
2. Choose a **Work Center** for it too, if it is usually the same supplier. **Supplier** on the work center says who that is. Several work centers can stand for several suppliers.
3. Give the materials that are used there this operation, and set **How It Is Taken** to *By Hand*. They are then sent with the pieces. If the
   supplier keeps a stock of yours instead, see [Materials That Always Lie at the Supplier](./erp_making_outside_sending.md#materials-that-always-lie-at-the-supplier).

The operation is always **Reported**, and its **Setup Minutes** and **Minutes** are 0, because the time is the supplier's. Whatever you type there is not kept.

**An item that is made outside altogether** has a bill of materials with one operation, and that one names a service.

## On a Work Order

A work order takes the service from the bill of materials and the **Supplier** from the work center. While the order is a draft you can choose another supplier. When you
choose another work center or service, the supplier is looked up again, unless you enter one at the same time.

- **A work center that gets another supplier changes no work order that is there**, and no bill of materials. **Copy** looks the supplier up again, so one that you typed is not copied.
- **In the house this once**: empty the **Service** on the draft. The operation is then reported like any other.
- **After Release**, press **Reopen** first. Then service and supplier can be changed as long as no purchase order for the operation has anything open or is still a draft,
  and no pieces are at the supplier. Otherwise the message names what is in the way.

## When Activate or Release Refuses

| It says | What to do |
|---|---|
| … is kept in stock, and an operation names a service | Choose an item whose **Kind** is *Service*. |
| … is inactive | Choose another service or supplier, or ask whoever keeps them to make it active again. |
| … has another base unit than … | The service is counted like the product. Choose or enter one that is. |
| … is kept in fewer decimals than … | The service has to have at least as many decimals as the product. |
| … is done outside. Choose its supplier | Enter the **Supplier** on the operation of the work order. |

## Where You Find It

**Outside Work** is in the menu under **Purchasing** for whoever holds that position and not *Production*, and for everybody else under **Production**. It shows the outside operations of released work orders. The work that a supplier does is not in **To Do**. **Supplier's Name** on an operation is
for everybody who sees work orders, also without seeing suppliers. A supplier that is renamed keeps the old name there until the order is released again.
