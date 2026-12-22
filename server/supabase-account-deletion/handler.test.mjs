import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createSupabaseAdapter,makeAccountDeletion} from './handler.mjs';

const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const SID1='20000000-0000-4000-8000-000000000001',SID2='20000000-0000-4000-8000-000000000002';
const TMP='20000000-0000-4000-8000-000000000099';
const origin='http://localhost:8000';
const tokenFor=(subject,sid)=>'mock.'+Buffer.from(JSON.stringify({sub:subject,session_id:sid})).toString('base64url')+'.synthetic';
const token=tokenFor(A,SID1);
const body=(value,{bearer=token,remote=origin}={})=>new Request(origin+'/synthetic',{
 method:'POST',headers:{origin:remote,authorization:'Bearer '+bearer,'content-type':'application/json'},body:JSON.stringify(value)
});
function fake({failGlobal=false,failAttest=false,failRemove=false,storage=false,rate=false}={}){
 const calls=[], sessions=new Set([SID1,SID2]);let row=null;
 const admin={
  async rpc(name,p){
   const k=name.replace('ep_deletion_','');calls.push([k,p]);
   if(p.p_subject!==A)return {data:false};
   switch(k){
    case 'live':return {data:sessions.has(p.p_sid)};
    case 'precheck':return {data:!storage&&!row?.op};
    case 'budget':return {data:!rate};
    case 'issue':if(row?.op)return {data:false};row={digest:p.p_digest,sid:p.p_sid};return {data:true};
    case 'claim':if(!row||row.op||row.digest!==p.p_digest||row.sid!==p.p_sid)return {data:false};
     row={op:p.p_op};return {data:true};
    case 'attest_revoked':return {data:!failAttest&&row?.op===p.p_op&&sessions.size===0};
    case 'finish':return {data:row?.op===p.p_op&&sessions.size===0};
    default:throw Error('unexpected RPC');
   }
  },
  auth:{
   async getUser(bearer){
    const claims=JSON.parse(Buffer.from(bearer.split('.')[1],'base64url').toString());
    return {data:{user:{id:A,email:'a@fake.invalid'}},error:claims.sub!==A?{message:'synthetic rejection'}:null};
   },
   admin:{
    async signOut(jwt,scope){
     calls.push(['signout',scope]);
     if(scope==='global'&&failGlobal)return {error:{message:'synthetic offline'}};
     if(scope==='global')sessions.clear();else sessions.delete(TMP);
     return {error:null};
    },
    async deleteUser(id,soft){calls.push(['remove',id,soft]);return {error:failRemove?{message:'synthetic failure'}:null};}
   }
  }
 };
 const makeReader=()=>({auth:{async signInWithPassword({email,password}){
  assert.equal(email,'a@fake.invalid');
  if(password!=='synthetic-correct')return {error:{message:'invalid'}};
  sessions.add(TMP);
  return {data:{user:{id:A},session:{access_token:tokenFor(A,TMP)}}};
 }}});
 const handle=makeAccountDeletion({enabled:true,origin,adapter:createSupabaseAdapter(admin,makeReader)});
 return {handle,calls,get snapshot(){return row;}};
}
const reauth={action:'reauthenticate',password:'synthetic-correct'};
const confirm=proof=>({action:'confirm',proof,confirmation:'EXCLUIR'});
async function proofFor(f,options){
 const r=await f.handle(body(reauth,options));
 assert.equal(r.status,200);
 return (await r.json()).proof;
}

test('Disabled candidate returns 404; wrong origin, identity and supplied subject do not mutate',async()=>{
 assert.equal((await makeAccountDeletion()(body({action:'precheck'}))).status,404);
 const f=fake();
 assert.equal((await f.handle(body({action:'precheck'},{remote:'https://wrong.invalid'}))).status,403);
 assert.equal((await f.handle(body({action:'precheck'},{bearer:tokenFor(B,SID1)}))).status,401);
 assert.equal((await f.handle(body({...reauth,subject:B}))).status,400);
 assert.deepEqual(f.calls,[]);
});
test('Storage and rate blocks; temporary account session revoked on successful password check',async()=>{
 assert.equal((await fake({storage:true}).handle(body(reauth))).status,409);
 assert.equal((await fake({rate:true}).handle(body(reauth))).status,429);
 const f=fake();
 assert.equal((await f.handle(body({...reauth,password:'synthetic-wrong'}))).status,403);
 const proof=await proofFor(f);
 assert.match(proof,/^[0-9a-f-]{72}$/i);
 assert.ok(f.calls.some(([k,scope])=>k==='signout'&&scope==='local'));
 assert.notEqual(f.snapshot.digest,proof);
});
test('Two different proofs and sessions can run only one authenticated deletion',async()=>{
 const f=fake(), other={bearer:tokenFor(A,SID2)};
 const first=await proofFor(f),second=await proofFor(f,other);
 const out=await Promise.all([f.handle(body(confirm(first))),f.handle(body(confirm(second),other))]);
 assert.deepEqual(out.map(r=>r.status).sort(),[200,409]);
 assert.equal(f.calls.filter(([k])=>k==='remove').length,1);
 assert.deepEqual(f.calls.find(([k])=>k==='remove'),['remove',A,false]);
 assert.ok(f.calls.findIndex(([k])=>k==='attest_revoked')<f.calls.findIndex(([k])=>k==='remove'));
 assert.equal((await f.handle(body(confirm(second),other))).status,401);
});
test('After fencing, unknown revocation or proof attestation failure never deletes',async()=>{
 for(const options of [{failGlobal:true},{failAttest:true}]){
  const f=fake(options),proof=await proofFor(f);
  const r=await f.handle(body(confirm(proof)));
  assert.equal(r.status,202);assert.equal((await r.json()).state,'pending-review');
  assert.ok(f.snapshot.op);
  assert.equal(f.calls.filter(([k])=>k==='remove').length,0);
 }
});
test('Delete-provider error leaves operation fenced and does not claim success',async()=>{
 const f=fake({failRemove:true});
 const r=await f.handle(body(confirm(await proofFor(f))));
 assert.equal(r.status,202);
 assert.ok(f.snapshot.op);
 assert.equal(f.calls.filter(([k])=>k==='finish').length,0);
});
test('SQL candidate source has named restrictive policies, private storage and service-only grants',()=>{
 const sql=readFileSync(new URL('./candidate.sql',import.meta.url),'utf8');
 for(const table of ['reader_state','reader_directory','reader_follows','reader_profiles','reader_posts','reader_likes','reader_comments'])
  assert.ok(sql.includes("'"+table+"'"));
 assert.match(sql,/as restrictive for all to authenticated/);
 assert.match(sql,/create trigger ep_deletion_write_fence/);
 assert.equal((sql.match(/pg_advisory_xact_lock/g)||[]).length,2);
 assert.match(sql,/alter table ep_account_private.jobs enable row level security/);
 assert.match(sql,/revoke all on function public.'\|\|fn\|\|' from public, anon, authenticated/);
 assert.match(sql,/grant execute on function public.'\|\|fn\|\|' to service_role/);
});

test('SQL function and DO bodies use paired PostgreSQL dollar delimiters',()=>{
 const sql=readFileSync(new URL('./candidate.sql',import.meta.url),'utf8');
 assert.doesNotMatch(sql,/^(?:as[ \t]*\$|[ \t]*\$;)[ \t]*$/m);
 const declared=(sql.match(/^create function /gm)||[]).length+(sql.match(/^do \$\$/gm)||[]).length;
 const bodies=[...sql.matchAll(/(?:^as|^do) \$\$([\s\S]*?)\$\$;/gm)];
 assert.equal(declared,11);
 assert.equal(bodies.length,declared);
 for(const [,body] of bodies){assert.ok(body.trim().length>0);assert.doesNotMatch(body,/^(?:create function |do )/m);}
 assert.equal((sql.match(/\$\$/g)||[]).length,declared*2);
});
