// What the walk through the screens starts from
import fs from 'node:fs'; import {U,s,D,uid,wh,plan,item,put,order,bill,uq} from './kit.mjs';
const w=await wh('MAIN'),P=await plan({name:'Desks after assembly '+uq(),look_at_percent:10,look_at_least:2},[{what:'Surface',kind:'yes_or_no',how_to:'Hold it against the light.'},{what:'Height',kind:'measured',unit:'mm',lowest:738.5,highest:741.5,pieces:2}]);
const x=await item('DESK',{}),leg=await item('LEG'); await put(w,leg,400); await bill(x,1,[[leg,4,{how_taken:'when_reported'}]],[[10,'Assemble',{plan:P}],[20,'Pack']]);
const o1=await order(x,10,w),o2=await order(x,10,w); fs.writeFileSync('/home/claude/acc/out/scr.json',JSON.stringify({w,x,o1,o2,P})); console.log(o1.no,o2.no); if(process.argv[2]){const {report,insp,start,fill,finish}=await import('./kit.mjs'); for(const o of [o1,o2]){const r=await report(o.ops[10],10); const [i]=await insp(r.id); await start(i.id); await fill(i.id,1); console.log((await finish(i.id,2,'work')).ok);}}
