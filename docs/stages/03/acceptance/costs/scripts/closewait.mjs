// closewait.mjs : Close Accounts through yesterday, again and again until it is done
import * as c from '../m/ck.mjs'; const T=Date.now(); for(;;){const r=await c.close(-1); console.log(Math.round((Date.now()-T)/1000)+' s',r.ok?'closed':(r.message??'').slice(0,160).replace(/\n/g,' ')); if(r.ok||Date.now()-T>Number(process.env.MS??900000)) break; await c.sleep(60000);} process.exit(0);
