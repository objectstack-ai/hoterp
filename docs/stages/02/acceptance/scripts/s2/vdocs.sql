-- the volume writes a million ledger rows and no document for them; this adds the 10,100 stock movements that they name, with their lines and a cost for each
insert into erp_stock_movement (id,organization_id,created_by,updated_by,created_at,movement_number,movement_type,reason,status,movement_date,to_warehouse,from_warehouse,posted_at,last_line_number)
 select source_record,min(organization_id),min(created_by),min(created_by),min(posted_at),min(source_document_number),case when min(reason)='purchase' then 'receipt' else 'issue' end,min(reason),'posted',min(ledger_date),
  case when min(reason)='purchase' then min(warehouse) end,case when min(reason)<>'purchase' then min(warehouse) end,min(posted_at),101
 from erp_stock_ledger l where id like 'volume-l%' group by source_record;
insert into erp_stock_movement_line (id,organization_id,created_by,updated_by,created_at,stock_movement,line_number,item,quantity,unit,base_units_per_unit,base_quantity,unit_cost)
 select source_line,organization_id,created_by,created_by,posted_at,source_record,source_line_number,item,abs(quantity),unit,1,abs(quantity),case when quantity>0 then 7 end from erp_stock_ledger where id like 'volume-l%';
analyze;
