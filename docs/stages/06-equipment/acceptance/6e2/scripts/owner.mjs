import {k,van,rd,readings,shows,js,N,last} from './ex2.mjs'; const {U,D}=k; const R='erp_meter_reading';
const e=await van(); await rd(U.evan,e,100,-9); const p=await k.plan(e,{every:null,every_unit:null,every_run:500,first_due_run:600}); await k.makeNow(U.priya,p); const j=(await last(p)).id; await k.finish(U.priya,j,{done_on:D(-3),reading:700}); await rd(U.evan,e,900,-1);
const st=async(w)=>console.log(w,'|',(await readings(e)).map(x=>[x.d,x.v,x.r].join('/')).join(' '),'| shows',await shows(e),'| next',await N(p),'| job',(await last(p)).er); await st('start');
const rs=await readings(e); let r=await U.olive.patch(R,rs[2].id,{value:950}); await st('olive 900->950 '+(r.ok?'ACCEPTED':r.message)); r=await U.olive.patch(R,rs[1].id,{value:750}); await st("olive, the done job's 700->750 "+(r.ok?'ACCEPTED':r.message));
r=await U.olive.patch(R,rs[0].id,{value:0}); await st('olive 100->0 '+(r.ok?'ACCEPTED':r.message)); process.exit(0)
