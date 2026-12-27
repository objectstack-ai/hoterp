-- what the plan and the lists of outside work hold in the demo company, as "pnpm dev" loads it
select 'run',run_number,status,items::int||' items',suggestions::int||' suggestions',messages::int||' messages',not_planned::int||' not planned' from erp_planning_run order by run_number;
select 'suggestion',g.kind,i.name,g.quantity::float,'needed '||(g.needed_on-current_date),'start or order '||(g.start_on-current_date),'late by '||coalesce(g.late_by::int,0),coalesce(replace(g.what_for,chr(10),'; '),'') from erp_suggestion g join erp_item i on i.id=g.item where g.status='open' order by g.kind,g.needed_on,i.name;
select 'message',m.kind,i.name,m.document from erp_plan_message m join erp_item i on i.id=m.item order by 2,3;
select 'late for a customer',i.name,l.quantity::float,'promised '||(l.day-current_date),'possible '||(l.possible_on-current_date) from erp_plan_late_line l join erp_item i on i.id=l.item;
select 'could not be planned',i.name,p.problem from erp_plan_item p join erp_item i on i.id=p.item where coalesce(p.problem,'')<>'';
select 'outside: to order',o.name,i.name,to_order_quantity::float from erp_work_order_operation o join erp_item i on i.id=o.product where service is not null and to_order_quantity>0;
select 'outside: to send',o.name,i.name,to_send_quantity::float from erp_work_order_operation o join erp_item i on i.id=o.product where service is not null and something_to_send;
select 'outside: at the supplier',o.name,i.name,at_supplier_quantity::float from erp_work_order_operation o join erp_item i on i.id=o.product where service is not null and at_supplier_quantity>0;
select 'outside: not needed any more',o.name,i.name,not_needed_quantity::float from erp_work_order_operation o join erp_item i on i.id=o.product where service is not null and not_needed_quantity>0;
