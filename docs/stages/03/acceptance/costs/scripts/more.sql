-- 5,000 sales of 500 made items, dated yesterday, on the volume with 10,000 work orders: more.sql, then time the next run
insert into erp_stock_ledger (id,created_at,updated_at,organization_id,created_by,updated_by,ledger_date,item,warehouse,quantity,unit,reason,source_object,source_record,source_line,source_line_number,source_document_number,posted_by,posted_at)
 select 'more'||:'r'||'-'||i||'-'||n,now(),now(),w.organization_id,w.created_by,w.created_by,current_date-1,'volume-i'||i,'volume-w2',-1,'H87','sale','erp_stock_movement','more'||:'r','more'||:'r'||'-'||i||'-'||n,n,'MORE'||:'r',w.created_by,now()
 from generate_series(1,500) i, generate_series(1,10) n, (select organization_id,created_by from erp_work_order limit 1) w;
analyze erp_stock_ledger;
