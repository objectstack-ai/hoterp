// After the update from 0.3.0 with parts 4C and 5C: what upfill5 left there, valued for the first time
import fs from 'node:fs'; import * as k from './kit.mjs'; import * as c from './ck.mjs'; import * as o from './wo.mjs'; const O=JSON.parse(fs.readFileSync('tmp/up5.json')); const X={};
X['UPDATED']=async t=>{await c.job(); await c.sleep(4000); const m=o.made;
 t.eq('finished: both reports',[await m(O.a),await m(O.b)],[[26.3,30.7,0,0],[6.58,7.68,0,0]]); t.eq('the 2 sold, FRAME left',[await c.lineWorth(O.sold),await c.worth(O.frame)],[-28.5,[3,42.76]]);
 t.eq('not finished: both reports',[await m(O.c),await m(O.d)],[[36.6,9.6,0,0],[24.4,6.4,0,0]]); t.eq('FRAME, TABLE and PIPE miss no cost',[await c.missing(O.frame),await c.missing(O.table),await c.missing(O.pipe)],[0,0,0]);
 t.eq('coated outside: receipt, report',[await o.outsideOf(O.r),await m(O.e)],[12.95,[16.17,0,12.95,0]]); t.say('look: the loss of 24.50 of LAMP in the list'); t.yes('Finish',await o.finish(O.w2)); await c.job(); t.eq('settled',[await m(O.c),await m(O.d)],[[36.6,8.4,0,0],[24.4,5.6,0,0]]);
 const b=await o.billFor({...O.p,v:O.p.v},2.05); await c.job(); t.eq('billed',await m(O.e),[16.17,0,14.35,0]); };
await k.run(X,'upcheck5');
