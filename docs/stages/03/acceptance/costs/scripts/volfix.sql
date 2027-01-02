-- as loadMoney of test/fixtures/volume.ts: of the 95,000 delivered lines 3,000 are to bill, the others were billed. Without it the month in figures looks at 92,000 more (measured in trials.md: over its target)
update erp_sales_order_line set to_bill_quantity=0, billed_quantity=delivered_quantity where id like 'volume-ol%' and delivered_quantity>0;
update erp_sales_order_line set to_bill_quantity=delivered_quantity, billed_quantity=0 where id in (select id from erp_sales_order_line where id like 'volume-ol%' and delivered_quantity>0 order by id limit 3000);
vacuum analyze erp_sales_order_line;
