# Every name that the manual pages about quality print bold or in italics must be a name of the app, in the language of the page
import json,re,glob
d=json.load(open('/home/claude/acc/app/dist/objectstack.json')); en=set(); zh=set()
def walk(x,s):
    if isinstance(x,dict):
        for v in x.values(): walk(v,s)
    elif isinstance(x,list):
        for v in x: walk(v,s)
    elif isinstance(x,str): s.add(x.strip())
walk({k:v for k,v in d.items() if k not in('translations','docs')},en); walk(d['translations'][0]['zh-Hans'],zh); low={x.lower() for x in en}
allen=' \n '.join(x for x in en if len(x)<400); allzh=' \n '.join(x for x in zh if len(x)<400)
def msg(n,pool):
    # a message quoted with … for what differs: the same words in the same order in one message of the app
    parts=[re.escape(x.strip(' .。,，:："“”')) for x in n.split('…')]; parts=[x for x in parts if x]
    return bool(parts) and any(re.search('.*?'.join(parts),x,re.S) for x in pool)
raw=json.dumps({k:v for k,v in d.items() if k not in('docs','books')},ensure_ascii=False)
for f in sorted(glob.glob('/home/claude/acc/app/src/docs/erp_quality_*.md')+[f'/home/claude/acc/app/src/docs/erp_making_{n}{z}.md' for n in ('reporting','work_orders','lists') for z in ('','.zh-Hans')]):
    t=re.sub(r'```.*?```','',open(f).read(),flags=re.S); names=set(re.findall(r'\*\*([^*\n]+?)\*\*',t))|set(re.findall(r'(?<!\*)\*([^*\n]+?)\*(?!\*)',t))
    if 'zh' in f: names|=set(re.findall(r'“([^”\n]{1,16})”',t)); miss=[n for n in names if n.strip('。，：:') not in zh and n.strip('。，：:') not in allzh]
    else: miss=[n for n in names if n.strip('.,:').lower() not in low and n.strip('.,:') not in allen]
    miss=[n for n in miss if not ('…' in n and msg(n,zh if 'zh' in f else en)) and not re.search('[.。？?]$|[:：]$',n) and not all(p.strip() in raw for p in n.split('›')) and n not in raw]
    print(f.split('/')[-1],len(names),'names, not found:',miss)
