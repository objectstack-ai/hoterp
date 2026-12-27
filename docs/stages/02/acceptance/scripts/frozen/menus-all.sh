#!/bin/bash
# every entry of the menu for each position, three browsers at a time
cd /home/claude/acc; D=rec/r1/menus$1; mkdir -p $D
printf '%s\n' olive.grant evan.park m_accounts m_accounts_manager m_administrator m_fetches_materials m_inspector m_maintenance_manager m_master_data m_production m_purchasing m_quality_manager m_sales m_sees_costs m_shop_floor m_stock_clerk m_stock_manager m_technician | xargs -P 3 -I{} sh -c "OUT=out/menus$1 timeout 900 node menus.cjs http://localhost:8133 {} > $D/{}.txt 2>&1"; echo done > $D/done
