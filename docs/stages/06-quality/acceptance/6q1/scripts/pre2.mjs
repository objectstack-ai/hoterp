import fs from 'node:fs'; import * as K from './k1.mjs'; const {U,s}=K; const p=JSON.parse(fs.readFileSync('/tmp/pre.json')); const say=(w,r)=>console.log(w,r.ok,r.status,r.code??'',r.message??'');
const bin=async(i)=>(await s.sql(`select id from sys_recycle_bin where record_id=$1 order by deleted_at desc`,[i]))[0]?.id;
const back=async(o,i)=>U.olive.call('POST',`/data/${o}/recycle-bin/${await bin(i)}/restore`,{});
say('old build, restore inspection',await back('erp_inspection',p.a)); say('old build, restore hold',await back('erp_hold',p.h)); say('start the restored one',await K.start(p.a)); console.log('good after all on the restored hold',(await K.goodAfterAll(p.h,1)).ok, await K.st(p.w,p.x));
const r=await K.buy(p.w,[[p.x,10]],p.sup); p.a2=(await K.insp(r.id))[0].id; const r2=await K.buy(p.w,[[p.x,10]],p.sup); const i2=(await K.insp(r2.id))[0].id; await K.start(i2); await K.fill(i2); await K.finish(i2,4); p.h2=(await K.holdOf(i2)).id;
say('delete again',await U.olive.del('erp_inspection',p.a2)); say('delete again',await U.olive.del('erp_hold',p.h2));
fs.writeFileSync('/tmp/pre.json',JSON.stringify(p)); process.exit(0);
