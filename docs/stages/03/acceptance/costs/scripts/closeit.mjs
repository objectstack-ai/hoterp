// tryclose.mjs : what Close Accounts says now
import * as k from '../m/kit.mjs'; import * as c from '../m/ck.mjs'; await c.settings(c.ACCOUNTS); await c.closeStock(-1); const x=await c.tryClose(-1); console.log(new Date().toISOString().slice(11,19),x.ok?'closed':x.message); process.exit(0);
