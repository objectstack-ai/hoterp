// leftword.mjs : a company for leftword.cjs: one item with a good cost; one that the runs leave out (mark set by hand) and that got more goods since; one that was never valued and is left out
import * as k from '../m/kit.mjs'; import * as c from '../m/ck.mjs'; import {it,inn} from '../m/v0.mjs'; const {s,D,must}=k; must(await c.settings(c.ACCOUNTS));
const a=await it(),b=await it(); await inn(a,100,10,-20); await inn(b,10,10,-20); await c.job(); await s.sql('update erp_item_cost set runs_ended=2 where item=$1',[a.id]); await inn(a,10,40,-3); await c.sleep(20000);
const n=async i=>(await s.sql('select code from erp_item where id=$1',[i.id]))[0].code; console.log(JSON.stringify({out:await n(a),good:await n(b)})); process.exit(0);
