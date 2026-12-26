"""NEW-13: the calendar of 2027 for three plans by run, from rules 153 to 160 of design.md alone. Knows nothing of the app.
Prints one line a job: machine, made on, due on, due at, planned for, overdue when made, closed on, how, reading (value), next due on, next due at."""
import json, sys
from datetime import date, timedelta as td
from decimal import Decimal as N
Y0, Y1 = date(2027, 1, 1), date(2027, 12, 31)
MACHINES = [
  dict(name='SAW', start=N(10000), weekday=4, step=lambda d: N('41.5'), run=N(500), run_before=N(50), days=None, days_before=0,
       first_on=None, first_at=N(10400), wait=5, cancel=0, swap=None),
  dict(name='VAN', start=N(20000), weekday=0, step=lambda d: N(640) if 4 <= d.month <= 9 else N(180), run=N(9000), run_before=N(500), days=120,
       days_before=7, first_on=date(2027, 2, 10), first_at=N(25000), wait=3, cancel=3, swap=None),
  dict(name='VAN2', start=N(1000), weekday=2, step=lambda d: N(330), run=N(2500), run_before=N(0), days=None, days_before=0,
       first_on=None, first_at=N(2500), wait=0, cancel=0, swap=(date(2027, 6, 16), N(7))),
]
def year(m):
    run, carry, out, job, n = m['start'], N(0), [], None, 0
    on, at = m['first_on'], m['first_at']
    events = [dict(day=str(Y0), kind='read', value=str(run))]
    d = Y0
    while d <= Y1:
        if d > Y0 and d.weekday() == m['weekday']:
            run += m['step'](d)
            if m['swap'] and m['swap'][0] == d:
                events.append(dict(day=str(d), kind='swap', last=str(run - carry), first=str(m['swap'][1])))
                carry = run - m['swap'][1]
            else:
                events.append(dict(day=str(d), kind='read', value=str(run - carry)))
        date_reached = on is not None and d >= on - td(m['days_before'])
        run_reached = run >= at - m['run_before']
        if job is None and (date_reached or run_reached):
            n += 1
            planned = on if on is not None and on > d and not run_reached else d
            job = dict(machine=m['name'], no=n, made=str(d), due_on=str(on) if on else None, due_at=str(at), planned=str(planned),
                       overdue=bool((on and d > on) or run > at), _on=on, _at=at, _made=d)
        if job and d == job['_made'] + td(m['wait']):
            if m['cancel'] and job['no'] % m['cancel'] == 0:
                # not this time: what is reached counts from when it is due, what is not from today
                s_on = min(x for x in (job['_on'], on)) if date_reached and job['_on'] > d and on > d else d
                s_at = min(job['_at'], at) if run_reached and job['_at'] > run and at > run else run
                how = 'cancelled'
            else:
                s_on, s_at, how = d, run, 'done'
            on = s_on + td(m['days']) if m['days'] else None
            at = s_at + m['run']
            job.update(closed=str(d), how=how, value=str(run - carry) if how == 'done' else None, next_on=str(on) if on else None, next_at=str(at))
            out.append({k: v for k, v in job.items() if k[0] != '_'})
            job = None
        d += td(1)
    if job: out.append({k: v for k, v in job.items() if k[0] != '_'})
    return dict(events=events, jobs=out)
r = {m['name']: year(m) for m in MACHINES}
if '--json' in sys.argv: print(json.dumps(r))
else:
    for v in r.values():
        for j in v['jobs']: print(' | '.join(str(x) for x in j.values()))
