// whole.mjs : whether all books of a database agree (check 11), nothing else
import * as k from './kit.mjs'; const w=await k.whole(); for(const [n,r] of Object.entries(w)) console.log(`${r.length?'DIFF':'ok  '} rows that do not agree, ${n}: ${r.length} ${JSON.stringify(r.slice(0,3))}`); process.exit(0);
