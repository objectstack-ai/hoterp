// miss8.mjs : EX-04-99 with its own numbers, on a company of its own; the first lines are those of v6.mjs
import * as k from '../m/kit.mjs'; import * as c from '../m/ck.mjs'; import {it,inn,out,L} from '../m/v0.mjs'; import {wh,H,centre,bill,order,rel,finish,reopen,report,issue,made,pieces,kept,id,revReport,revIssue,revLines,outsideOf,coater,outsidePo,sendAll,gotBack,billFor} from '../m/wo.mjs';
const {s,U,D,must,mk}=k, {job,worth,lineWorth:lw,r2}=c, E={}; const nil=[0,0,0,0], m=(a,b,o=0)=>[a,b,o,0]; const ok=(r,w)=>must(r,w);
const desk=async(n=10,{topOrder}={})=>{const top=await it(),leg=await it(),d=await k.item('DESK',{stock:0}),A=await centre(36),C=await centre(24); let po; await inn(leg,1000,2.5,-1);
 if(topOrder){const v=await k.supp(); const o=await k.po(v,[[top,20,20]]); await k.receive(o,[[0,20]],0); po={...o,v};} else await inn(top,1000,20,-1);
 await bill(d,[[top,1],[leg,4]],[{name:'Assemble',setup_minutes:5,minutes:12,work_center:A},{name:'Check',minutes:3,work_center:C}]); const w=await order(d,n); await job(); return {top,leg,d,A,C,w,po};};
const upTo6=async(o)=>{const x=await desk(10,o); await issue('issue',x.w,x.leg,2,0); await report(x.w,0,10,0,130,0); x.c6=await report(x.w,0,6,0,20,1); return x;};
const now=async w=>{const y=await kept(w); return ['total','made_value','in_progress'].map(f=>Number(y[f]));};
E['04-99']=async t=>{const x=await desk(10); await issue('issue',x.w,x.leg,2,0); await report(x.w,0,10,0,130,0); await job(); t.eq('before Check 6: cost so far, output, work in progress',await now(x.w),[383,0,383]);
 await report(x.w,0,6,0,20,1); await job(); t.eq('after Check 6',await now(x.w),[391,232.2,158.8]); await report(x.w,0,4,0,13,1); await job(); t.eq('after Check 4',await now(x.w),[396.2,387,9.2]);};
await k.run(E,'miss8.txt',1); console.log(k.score()); process.exit(0);
