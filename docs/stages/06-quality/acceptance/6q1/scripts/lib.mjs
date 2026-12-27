// REST helper: site(port, db) gives as(name) with act/create/add/patch/del, and sql for reading the database.
import fs from 'node:fs'; import {createRequire} from 'node:module';
const A='/home/claude/acc', pg=createRequire(A+'/app/package.json')('pg'); export const PASS='Maple-Oak-2026';
export const site=(port,db)=>{ const origin='http://localhost:'+port, f=`${A}/out/tokens-${db}.json`; const tokens=fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):{};
 const raw=async(tok,method,path,body)=>{const t0=performance.now(); const r=await fetch(origin+'/api/v1'+path,{method,headers:{'content-type':'application/json',origin,...(process.env.AL&&{'accept-language':process.env.AL}),...(tok&&{authorization:'Bearer '+tok})},body:body===undefined?undefined:JSON.stringify(body)}); const text=await r.text(); let j; try{j=JSON.parse(text)}catch{j={text}} const e=typeof j.error==='object'&&j.error?j.error:{code:j.code,message:j.message??j.error}; const ok=r.ok&&j.success!==false; const ms=Math.round(performance.now()-t0);
  return ok?{ok,status:r.status,data:j.data??j,ms}:{ok,status:r.status,code:e.declaredCode??e.code,message:e.userMessage??e.message,raw:text.slice(0,900),ms}};
 const as=async(name)=>{const email=name+'@example.com'; if(!tokens[email]){const r=await raw(null,'POST','/auth/sign-in/email',{email,password:PASS}); if(!r.ok) throw new Error('sign in '+email+' '+r.raw); tokens[email]=r.data.token; fs.writeFileSync(f,JSON.stringify(tokens));} const tok=tokens[email];
  return {name,tok,call:(m,p,b)=>raw(tok,m,p,b),act:(o,a,id,params={})=>raw(tok,'POST',`/actions/${o}/${a}${id?'/'+id:''}`,{params}),
   create:async(o,v)=>{const r=await raw(tok,'POST','/data/'+o,v); if(!r.ok) throw new Error(`create ${o} ${JSON.stringify(v)}: ${r.status} ${r.code} ${r.message}`); return r.data.record??r.data}, add:(o,v)=>raw(tok,'POST','/data/'+o,v), patch:(o,id,v)=>raw(tok,'PATCH',`/data/${o}/${id}`,v), del:(o,id)=>raw(tok,'DELETE',`/data/${o}/${id}`)}};
 let pool; const sql=async(q,p)=>{pool??=new pg.Pool({host:'127.0.0.1',port:5433,user:'objectstack',password:'x',database:db,max:4,allowExitOnIdle:true}); return (await pool.query(q,p)).rows;};
 return {raw,as,sql,origin}; };
