import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {accountDeletionHandler} from '../server/account-deletion.mjs';

const src = name => readFileSync(new URL('../www/' + name, import.meta.url), 'utf8');
const publicSettings = {url:'https://mock.invalid', recoveryUrl:'https://app.invalid/redefinir-senha', publishableKey:'sb_publishable_test'};
function recoveryFixture(flag) {
  const calls = [];
  const sdk = {createClient(url,key,options) { calls.push({url,key,options}); return {auth:{}}; }};
  const settings = flag === undefined ? publicSettings : {...publicSettings, recoveryEnabled:flag};
  const context = {window:{readerAuthConfig:settings,supabase:sdk},URL,URLSearchParams};
  vm.runInNewContext(src('recovery.js'),context);
  return {api:context.window.readerRecovery,calls};
}

test('Recovery defaults to off unless literal true', async () => {
  for (const flag of [undefined,false,'true',1,null]) {
    const {api,calls} = recoveryFixture(flag);
    assert.equal(api.createClient({reset:true}), null);
    assert.equal(await api.requestLink({resetPasswordForEmail(){throw new Error('unexpected request');}},'alice@mock.invalid'),api.messages.unavailable);
    assert.equal(calls.length,0);
  }
});
test('Recovery uses pinned redirect and a non-persistent separate session', async () => {
  const {api,calls} = recoveryFixture(true);
  api.createClient();
  api.createClient({reset:true});
  assert.equal(calls[0].options,undefined);
  assert.equal(calls[1].options.auth.persistSession,false);
  assert.equal(calls[1].options.auth.autoRefreshToken,false);
  assert.equal(calls[1].options.auth.detectSessionInUrl,false);
  let sent;
  await api.requestLink({async resetPasswordForEmail(email, options) { sent = [email,options.redirectTo]; }},' alice@mock.invalid ');
  assert.deepEqual(sent,['alice@mock.invalid','https://app.invalid/redefinir-senha']);
});
test('Recovery clears a duplicate token without consuming it', () => {
  const {api} = recoveryFixture(true);
  const raw = 'synthetic_token_0001';
  let sanitized;
  const clean = (...args) => {sanitized = args.at(-1);};
  assert.equal(api.consumeLink({protocol:'https:',pathname:'/redefinir-senha',search:'',hash:'#token_hash='+raw+'&token_hash='+raw},{replaceState:clean}),'');
  assert.equal(sanitized,'/redefinir-senha');
  assert.equal(api.consumeLink({protocol:'https:',pathname:'/redefinir-senha',search:'',hash:'#token_hash='+raw},{replaceState:clean}),raw);
});
test('Recovery one-use success and global sign-out; expired link never updates password', async () => {
  const {api} = recoveryFixture(true);
  let updates=0, scope;
  const auth={async verifyOtp(){return {data:{session:{}}};},async updateUser(){updates++;return {};},async signOut(v){scope=v.scope;return {};}};
  const pass='synthetic-a-long-pass';
  const redeem=api.redeemer(auth,'synthetic_token_0001');
  assert.equal((await redeem(pass,pass)).message,api.messages.saved);
  assert.equal(scope,'global');
  assert.equal((await redeem(pass,pass)).message,api.messages.invalid);
  const expired=api.redeemer({...auth,async verifyOtp(){return {error:{status:403}};}},'synthetic_token_0002');
  assert.equal((await expired(pass,pass)).message,api.messages.invalid);
  assert.equal(updates,1);
});

test('Returning to the same account does not adopt a prior session response', async () => {
  let listener, count=0;
  const fetches=[], timers=new Map(), storage=new Map(), elements=new Map();
  const $=id=>{
    if (!elements.has(id)) elements.set(id,{classList:{contains:()=>false},querySelectorAll:()=>[],reset(){},dataset:{}});
    return elements.get(id);
  };
  const context={ $, TextEncoder, console, KEY:'books', storageScope:'',data:{books:[]},
    setInterval(){},setTimeout(fn,delay){timers.set(++count,{fn,delay});return count;},clearTimeout(id){timers.delete(id);},
    crypto:{subtle:{digest:async (_alg,bytes)=>bytes}},
    document:{body:{classList:{remove(){},toggle(){}}},addEventListener(){}},
    window:{supabase:{createClient(){return {auth:{onAuthStateChange(fn){listener=fn;}},
      from(){return {select(){return this;},eq(){return this;},maybeSingle(){return new Promise(resolve=>fetches.push(resolve));}};}};}},
      addEventListener(){},scrollTo(){}},
    renderAll(){},syncNative(){},showPage(){},closeModal(){},
    load(){context.data=JSON.parse(storage.get(context.storageScope+'books')||'{"books":[]}');},
    appStorage:{getItem(key){return storage.get(context.storageScope+key);},setItem(key,value){storage.set(context.storageScope+key,value);}}};
  vm.runInNewContext(src('account.js'), context);
  const flush=async d=>{
    for(const [id,{fn,delay}] of [...timers]) if(delay===d){timers.delete(id);fn();}
    for(let i=0;i<12;i++) await Promise.resolve();
  };
  const reader={user:{id:'a'}};
  listener('SIGNED_IN',reader); await flush(0); await flush(700);
  assert.equal(fetches.length,1);
  listener('SIGNED_OUT',null); await flush(0);
  listener('SIGNED_IN',reader); await flush(0); await flush(700);
  assert.equal(fetches.length,2);
  fetches[1]({data:{revision:2,payload:{books:['current']}}}); await flush(-1);
  fetches[0]({data:{revision:1,payload:{books:['stale']}}}); await flush(-1);
  assert.deepEqual(JSON.parse(storage.get('reader:a:books')).books,['current']);
  assert.equal(JSON.parse(storage.get('reader:a:sync_meta')).revision,2);
});

const origin='https://fake.example';
const body = (input, token='A-1', requestOrigin=origin) => new Request(origin + '/deleted-contract',{
  method:'POST',headers:{'content-type':'application/json',origin:requestOrigin,authorization:'Bearer '+token},body:JSON.stringify(input)
});
function harness({enabled=true}={}) {
  const log=[], entries=new Map();
  let serial=0, clock=0, eligible=true, failRevoke=false;
  const auth={async activeSession(token){const [subject,sessionId] = token.split('-');return token === 'invalid' ? null : {subject,sessionId};},
    async reauthenticate(_bind,pw){return pw==='test-pass';}};
  const proofs={
    async issue(binding,{ttlSeconds}){const proof='synthetic_ep_proof_'+(++serial);entries.set(proof,{binding:JSON.stringify(binding),expires:clock+ttlSeconds});return proof;},
    async executeOnce(binding,proof,callback){
      const row=entries.get(proof);if(!row || row.binding!==JSON.stringify(binding) || row.expires<=clock) return 'invalid';
      if(row.state) return row.state;
      row.state='pending';
      try {
        row.state=await callback({id:proof});return row.state;
      } catch (error) {throw error;}
    }};
  const operations={async inspect(){return {eligible};},async fence(id){log.push('fence:'+id);},
    async revokeRefreshSessions(id){log.push('revoke:'+id);if(failRevoke) throw Error('synthetic');},
    async removeAccount(id){log.push('delete:'+id);}};
  return {handler:accountDeletionHandler({enabled,allowedOrigin:origin,auth,proofs,operations}),log,
    advance(){clock=301;},block(){eligible=false;},failRevoke(){failRevoke=true;}};
}
const reauth={action:'reauthenticate',password:'test-pass'};
const confirm=proof=>({action:'confirm',proof,confirmation:'EXCLUIR'});

test('Deletion handler defaults closed and rejects cross-origin or forged subject', async () => {
  assert.equal((await accountDeletionHandler()(body({action:'precheck'}))).status,404);
  const {handler,log}=harness();
  assert.equal((await handler(body({action:'precheck'},'A-1','https://else.invalid'))).status,403);
  assert.equal((await handler(body({action:'precheck',subject:'B'}))).status,400);
  assert.equal((await handler(body({action:'precheck'},'invalid'))).status,401);
  assert.deepEqual(log,[]);
});
test('Deletion rejects wrong password, wrong account or session, and expiry', async () => {
  const f=harness();
  assert.equal((await f.handler(body({...reauth,password:'wrong'}))).status,403);
  const {proof}=await (await f.handler(body(reauth))).json();
  for(const bad of ['B-1','A-2']) assert.equal((await f.handler(body(confirm(proof),bad))).status,403);
  f.advance();
  assert.equal((await f.handler(body(confirm(proof)))).status,403);
  assert.deepEqual(f.log,[]);
});
test('Deletion confirmation fences, revokes and deletes once with replay and concurrency', async () => {
  const {handler,log}=harness();
  assert.equal((await handler(body({action:'precheck'}))).status,200);
  const {proof}=await (await handler(body(reauth))).json();
  const responses=await Promise.all([handler(body(confirm(proof))),handler(body(confirm(proof)))]);
  assert.ok(responses.every(i=>[200,202].includes(i.status)));
  assert.equal((await handler(body(confirm(proof)))).status,200);
  assert.deepEqual(log,['fence:A','revoke:A','delete:A']);
});
test('Deletion blocks newly ineligible account and never deletes after failed revocation', async () => {
  const blocked=harness(), failing=harness();
  for(const f of [blocked,failing]) {
    const {proof}=await (await f.handler(body(reauth))).json();
    if(f===blocked) f.block();else f.failRevoke();
    assert.equal((await f.handler(body(confirm(proof)))).status,f===blocked?409:503);
  }
  assert.deepEqual(blocked.log,[]);
  assert.deepEqual(failing.log,['fence:A','revoke:A']);
});
