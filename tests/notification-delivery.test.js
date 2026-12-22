'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const x=require('../www/notification-delivery.js');
test('web distingue permissão, bloqueio e indisponibilidade',async()=>{
 assert.equal(await x.platformState(null,{permission:'default'}),'prompt');
 assert.equal(await x.platformState(null,{permission:'granted'}),'granted');
 assert.equal(await x.platformState(null,{permission:'denied'}),'denied');
 assert.equal(await x.platformState(null,null),'unsupported');
});
test('Android pode bloquear mesmo com permissão concedida',async()=>{
 const plug={checkPermissions:async()=>({display:'granted'}),areEnabled:async()=>({value:false})};
 assert.equal(await x.platformState(plug,null),'denied');
 assert.equal(await x.platformState({...plug,areEnabled:async()=>({value:true})},null),'granted');
});
test('falha de consulta não assume autorização',async()=>{
 assert.equal(await x.platformState({checkPermissions:async()=>{throw Error('offline')}},null),'unknown');
 assert.equal(await x.platformState({checkPermissions:async()=>({display:'prompt-with-rationale'})},null),'prompt');
});
test('só IDs de lembretes gerenciados entram no cancelamento rotineiro',()=>{
 assert.equal(x.isReminderId(900),true);
 assert.equal(x.isReminderId(1000),true);
 assert.equal(x.isReminderId(1133),true);
 for(const id of [990,999,1004,1134,1140,'1000',1000.1])assert.equal(x.isReminderId(id),false);
});
test('resposta de agenda vazia ou parcial não confirma solicitação',()=>{
 const planned=[{id:1000},{id:1001}];
 assert.equal(x.scheduleAccepted({},planned),false);
 assert.equal(x.scheduleAccepted({notifications:[{id:1000}]},planned),false);
 assert.equal(x.scheduleAccepted({notifications:[{id:1001},{id:1000}]},planned),true);
 assert.equal(x.scheduleAccepted({notifications:[]},[]),false);
});
