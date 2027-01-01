# big.py <db> <port> <rows> [wait seconds]: one item with that many ledger rows and a small one beside it, valued for the first time; amounts worked out here with exact fractions
import subprocess,sys,csv,io,time,datetime
from fractions import Fraction as F
db,port,N=sys.argv[1],sys.argv[2],int(sys.argv[3]); wait=int(sys.argv[4]) if len(sys.argv)>4 else 540
def q(s): 
  r=subprocess.run(['psql','-h','localhost','-p','5433','-U','postgres',db,'-v','ON_ERROR_STOP=1','-qAt','-F','\t','-c',s],capture_output=True,text=True)
  if r.returncode: sys.exit(r.stderr[:900])
  return [l.split('\t') for l in r.stdout.splitlines()]
DAYS=250; per=N//DAYS; T=datetime.date.today()
rows=[]
def make(item,per):
  for g in range(DAYS):
    d=T-datetime.timedelta(days=DAYS+5-g); ins=max(1,per//50); s=0
    sales=[1+(g*7+j*5)%3 for j in range(per-ins)]
    for j in range(ins): rows.append((f'{item}-{g}-i{j}',item,d,F(sum(sales),1)//ins+3 if j else F(sum(sales),1)//ins+3+g%4,F(300+(g*37+j*13)%500,100)))
    for j,x in enumerate(sales): rows.append((f'{item}-{g}-o{j}',item,d,-x,None))
make('big',per); make('small',5)
org,person=q("select organization_id,keeper from erp_warehouse limit 1")[0]; wh=q("select id from erp_warehouse limit 1")[0][0]
by=f"'{org}','{person}','{person}'"
q(f"insert into erp_item (id,organization_id,created_by,updated_by,code,name,base_unit,decimals,batch_tracked,active) values ('big',{by},'BIG','Big','H87',0,false,true),('small',{by},'SMALL','Small','H87',0,false,true)")
buf=io.StringIO(); w=csv.writer(buf)
for id,i,d,n,p in rows: w.writerow([id,i,d,n,p if p is None else float(p)])
open(f'/tmp/big-{db}.csv','w').write(buf.getvalue())
import os
if os.environ.get("BAD"): q("create function no_small() returns trigger language plpgsql as $$ begin if new.item='small' and new.kind<>'price' then raise exception 'made to fail by the acceptance'; end if; return new; end $$; create trigger no_small before insert on erp_value_ledger for each row execute function no_small()")
sql=f"""create temp table r(id text,item text,d date,n numeric,p numeric); \\copy r from '/tmp/big-{db}.csv' csv
insert into erp_value_ledger (id,organization_id,created_by,updated_by,created_at,updated_at,value_date,ledger_date,item,stock_ledger,quantity,unit,amount,kind,expected,source_object,source_record,source_line,source_line_number,source_document_number,posted_by,posted_at)
 select 'v-'||id,{by},now(),now(),d,d,item,id,n,'H87',round(n*p,2),'price',false,'erp_stock_movement',id,id,1,id,'{person}',now() from r where p is not null;
insert into erp_stock_ledger (id,organization_id,created_by,updated_by,created_at,updated_at,ledger_date,item,warehouse,quantity,unit,reason,source_object,source_record,source_line,source_line_number,source_document_number,posted_by,posted_at)
 select id,{by},now(),now(),d,item,'{wh}',n,'H87',case when p is null then 'sale' else 'purchase' end,'erp_stock_movement',id,id,1,id,'{person}',now() from r;
analyze erp_stock_ledger; analyze erp_value_ledger;"""
r=subprocess.run(['psql','-h','localhost','-p','5433','-U','postgres',db,'-v','ON_ERROR_STOP=1','-1','-q'],input=sql,capture_output=True,text=True)
if r.returncode: sys.exit(r.stderr[:900])
if q("select count(*) from erp_stock_ledger where item='big'")[0][0]!=str(sum(r[1]=='big' for r in rows)): sys.exit('the rows are not in')
since=q('select now()')[0][0]; print(len(rows),'rows in, from',rows[0][2],'to',rows[-1][2],flush=True)
done=lambda i: q(f"select count(*) from erp_stock_ledger l where item='{i}' and not exists(select 1 from erp_value_ledger v where v.stock_ledger=l.id)")[0][0]=='0' and bool(q(f"select 1 from erp_item_cost where item='{i}' and valued_through is not null"))
end=time.time()+wait; got={}
while time.time()<end and len(got)<2:
  for i in ('big','small'):
    if i not in got and done(i): got[i]=time.time()
  time.sleep(3)
runs=q(f"select status,round(duration_ms/1000.0,1),left(coalesce(error,''),200) from sys_job_run where job_name='erp_work_out_costs' and started_at>'{since}'::timestamptz-interval '20 s' and (duration_ms>3000 or status<>'success') order by started_at")
if os.environ.get('BAD'):
  print('while small cannot be written:',list(got),'| runs:',runs[:4],len(runs)); q('drop trigger no_small on erp_value_ledger'); end=time.time()+60
  while time.time()<end and not done('small'): time.sleep(2)
  if done('small'): got['small']=1
print('valued:',', '.join(got) or 'nothing','| runs over 3 s or not finished:',runs[:6],len(runs))
val=dict((a,F(b)) for a,b in q("select stock_ledger,sum(amount) from erp_value_ledger group by 1"))
for i in ('big','small'):
  Q=V=F(0); off=0; n=0; worst=F(0); day={}
  for r in rows:
    if r[1]==i: day.setdefault(r[2],[]).append(r)
  for d in sorted(day):
    Q+=sum(r[3] for r in day[d] if r[3]>0); V+=sum(round(r[3]*r[4],2) for r in day[d] if r[3]>0); a=V/Q; mine=F(0)
    for r in day[d]:
      if r[3]<0:
        n+=1; e=F(r[3])*a; have=val.get(r[0]); mine+=have or 0
        if have is None or abs(have-e)>F(1,100): off+=1
        else: worst=max(worst,abs(have-e))
    o=sum(r[3] for r in day[d] if r[3]<0); V=V+mine if mine else V+o*a; Q+=o
  c=q(f"select quantity,value from erp_item_cost where item='{i}'")
  print(i,'sales checked',n,'off by more than a cent or without value',off,'largest difference',round(float(worst),4),'| on hand by hand',int(Q),round(float(V),2),'| in the app',[(float(x or 0),float(y or 0)) for x,y in c])
