# The calendar of 2027 as somebody would keep it by hand, written before the year was run. Knows nothing of HotERP but the rules of the design.
# prints: plan | made on | due on | planned for | overdue from | done on (or cancelled on)
import datetime as d, calendar, json
def add(x,n,u,k=1):
    if u=='days': return x+d.timedelta(n*k)
    if u=='weeks': return x+d.timedelta(7*n*k)
    m=(12*n if u=='years' else n)*k; y=x.year+(x.month-1+m)//12; mo=(x.month-1+m)%12+1
    return d.date(y,mo,min(x.day,calendar.monthrange(y,mo)[1]))
D=d.date.fromisoformat
# name, machine, every, unit, counted from, first due, days before, closed so many days after the due date (a list goes round), what else
P=[('Clean','SAW',1,'weeks','when_done','2027-01-04',0,[0,0,0,2]),
('Lubricate','LIFT',1,'months','fixed_dates','2027-01-31',3,[0]),
('Quarterly Service','COMP',3,'months','when_done','2027-01-15',7,[10]),
('Check the Belt','SAW',45,'days','when_done','2027-02-01',5,[-4]),
('Safety Check','LIFT',6,'months','fixed_dates','2027-03-31',14,[20]),
('Yearly Inspection','VAN',1,'years','fixed_dates','2027-11-30',30,[0]),
('Drain','COMP',2,'weeks','fixed_dates','2027-01-08',0,[20]),
('Tyres','VAN',1,'months','when_done','2027-01-30',0,[0]),
('Filters','DUST',1,'months','when_done','2027-02-15',0,[0]),   # rests from 10 June to 31 August
('Sharpen','SAW',90,'days','when_done','2027-02-20',10,[3])]    # every second job is cancelled, not done
out=[]
for name,m,n,u,frm,first,before,late in P:
    due=D(first); i=0; day=D('2027-01-01'); job=None
    while day<=D('2027-12-31'):
        rests=name=='Filters' and D('2027-06-10')<=day<D('2027-09-01')
        if job is None and not rests and day>=due-d.timedelta(before):
            close=max(due+d.timedelta(late[i%len(late)]),day); job=[name,day,due,max(due,day),None,close,'cancelled' if name=='Sharpen' and i%2 else 'done']
        if job and job[4] is None and day>job[2]: job[4]=day
        if job and day==job[5]:
            base=max(day,due) if job[6]=='cancelled' else day
            if frm=='when_done': due=add(base,n,u)
            else:
                k=0
                while add(D(first),n,u,k)<=max(day,due): k+=1
                due=add(D(first),n,u,k)
            out.append(job); job=None; i+=1
        day+=d.timedelta(1)
    if job: job[5]=None; job[6]='open'; out.append(job)
json.dump({'plans':[dict(zip(['name','machine','every','every_unit','counted_from','first_due_on','days_before'],p[:7])) for p in P],'jobs':[[x[0]]+[str(y) if y else None for y in x[1:6]]+[x[6]] for x in out]},open('/home/user/acc/year/calendar.json','w'))
for x in out: print(' | '.join(str(y) if y else '-' for y in x))
