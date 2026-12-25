// NEW-H on an installation whose organization is in New York; the first standstill is typed on the screens, the others over REST
import {site} from './lib.mjs'; import {make,stop} from './ui-driver.mjs'; const s=site(8084,'ny'); const sql=s.sql; const D=await s.as('dana.whitfield'); const U={dana:{email:D.email,rest:D}};
const eq=await D.create('erp_equipment',{code:'SAW-NY',name:'Panel Saw',responsible:(await sql(`select id from sys_user where email=$1`,[D.email]))[0].id});
const rows=[['2026-03-08T02:15:00.000Z','2026-03-08T10:40:00.000Z'],['2026-11-01T01:15:00.000Z','2026-11-01T11:40:00.000Z'],['2026-05-01T02:30:00.000Z','2026-05-01T05:00:00.000Z']]; let i=0;
const scr=make(s,U,'dana',sql);
for(const [f,t] of rows){ const v={equipment:eq.id,started_at:f,ended_at:t,cause:'other'}; const r=i<2?await scr.add('erp_equipment_standstill',v):await D.add('erp_equipment_standstill',v); console.log(i++<2?'screen':'REST',r.ok,r.message??r.data?.message??''); }
console.log(await sql(`select started_at,ended_at,hours::float from erp_equipment_standstill where equipment=$1 order by 1`,[eq.id])); await stop(); process.exit(0);
