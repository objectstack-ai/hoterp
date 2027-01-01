# latecheck.py <db> : every row by which the busiest item left, against the average of its day worked out here from what came in
import subprocess,sys,csv,io
from fractions import Fraction as F
db=sys.argv[1]
def q(s): return [l.split('\t') for l in subprocess.run(['psql','-h','localhost','-p','5433','-U','postgres',db,'-qAt','-F','\t','-c',s],capture_output=True,text=True,check=True).stdout.splitlines()]
i=q("select item from erp_stock_ledger group by 1 order by count(*) desc limit 1")[0][0]
v={a:F(b) for a,b in q(f"select stock_ledger,sum(amount) from erp_value_ledger where item='{i}' group by 1")}
day={}
for a,d,n in q(f"select id,ledger_date,quantity from erp_stock_ledger where item='{i}'"): day.setdefault(d,[]).append((a,F(n)))
Q=V=F(0);n=off=0;w=F(0)
for d in sorted(day):
  Q+=sum(n_ for _,n_ in day[d] if n_>0); V+=sum(v.get(a,F(0)) for a,n_ in day[d] if n_>0); m=V/Q
  for a,x in day[d]:
    if x<0: n+=1; e=abs(v.get(a,F(10**6))-x*m); w=max(w,e); off+=e>F(1,100)
  Q+=sum(x for _,x in day[d] if x<0); V+=sum(v.get(a,F(0)) for a,x in day[d] if x<0)
print(db,'rows that left',n,'off by more than a cent',off,'largest',round(float(w),4),'left',float(Q),float(V))
