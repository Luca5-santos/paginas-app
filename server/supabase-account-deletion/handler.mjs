// Candidate outside the deployed Web and Supabase directories. No logging.
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const channel = {precheck:['action'],reauthenticate:['action','password'],confirm:['action','proof','confirmation']};
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const response = (status,state,more={}) => Response.json({state,...more},{status,headers});
const bodyLimit = 4096;
async function boundedBody(req) {
  if (!req.body) return null;
  const stream=req.body.getReader();
  let bytes=0, raw='';
  const decoder=new TextDecoder();
  try {
    while(true){
      const next=await stream.read();
      if(next.done)break;
      bytes+=next.value.byteLength;
      if(bytes>bodyLimit){await stream.cancel();return null;}
      raw+=decoder.decode(next.value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  } catch {return null;}
}
function sessionId(token, subject) {
  try {
    const part=token.split('.')[1];
    if(!part||part.length>16384)return null;
    const claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
    return claims.sub===subject && typeof claims.session_id==='string' && uuid.test(claims.session_id) ? claims.session_id : null;
  } catch {return null;}
}
async function digest(value){
  const bits=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bits),v=>v.toString(16).padStart(2,'0')).join('');
}
export function createSupabaseAdapter(admin, makeReader) {
  const args=({subject,sid})=>({p_subject:subject,p_sid:sid});
  const operation=(s,op)=>({p_subject:s.subject,p_op:op});
  const rpc=async(name,values)=>{
    const {data,error}=await admin.rpc('ep_deletion_'+name,values);
    if(error)throw Error('rpc-unavailable');
    return data===true;
  };
  return {
    async active(token){
      const {data,error}=await admin.auth.getUser(token);
      const user=data?.user;
      if(error||!uuid.test(user?.id??'')||typeof user.email!=='string'||!user.email)return null;
      const sid=sessionId(token,user.id); // Identity already validated by Auth getUser.
      const state={subject:user.id,sid,email:user.email};
      return sid&&await rpc('live',args(state)) ? state:null;
    },
    precheck:s=>rpc('precheck',args(s)),
    budget:s=>rpc('budget',args(s)),
    async approvePassword(s,password){
      // Isolated Auth client; never persist, refresh or replace the app session.
      const result=await makeReader().auth.signInWithPassword({email:s.email,password});
      const second=result.data?.session?.access_token;
      const matched=!result.error&&result.data?.user?.id===s.subject;
      if(!second)return false;
      const secondId=sessionId(second,s.subject);
      if(secondId===s.sid)return false; // Never close the original session in reauth.
      const {error}=await admin.auth.admin.signOut(second,'local');
      if(error)throw Error('temporary-session-outstanding');
      return matched&&!!secondId&&secondId!==s.sid;
    },
    issue:(s,proof)=>rpc('issue',{...args(s),p_digest:proof}),
    claim:(s,proof,op)=>rpc('claim',{...args(s),p_digest:proof,p_op:op}),
    async revoke(token,s,op){
      const {error}=await admin.auth.admin.signOut(token,'global');
      return !error&&await rpc('attest_revoked',operation(s,op));
    },
    async remove(s,op){
      const {error}=await admin.auth.admin.deleteUser(s.subject,false);
      return !error&&await rpc('finish',operation(s,op));
    }
  };
}
export function makeAccountDeletion({enabled=false, origin, adapter}={}) {
  return async req=>{
    if(enabled!==true||!origin||!adapter)return response(404,'unavailable');
    const intended=req.headers.get('origin')===origin;
    if(!intended)return response(403,'origin-not-allowed');
    const cors={'Access-Control-Allow-Origin':origin,Vary:'Origin'};
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,...cors,
      'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST'}});
    const send=(status,state,details)=>{const r=response(status,state,details);for(const [k,v] of Object.entries(cors))r.headers.set(k,v);return r;};
    if(req.method!=='POST')return send(405,'method-not-allowed');
    const bearer=req.headers.get('authorization');
    if(!bearer?.startsWith('Bearer ')||bearer.length>24576)return send(401,'sign-in-required');
    if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return send(415,'invalid-request');
    const token=bearer.slice(7), data=await boundedBody(req);
    if(!data||Array.isArray(data)||!Object.hasOwn(channel,data.action)||
       Object.keys(data).some(k=>!channel[data.action].includes(k)))return send(400,'invalid-request');
    let stopped=false;
    try{
      const subject=await adapter.active(token);
      if(!subject)return send(401,'sign-in-required');
      if(data.action==='precheck'){
        return (await adapter.precheck(subject)) ? send(200,'eligible'):send(409,'not-ready');
      }
      if(data.action==='reauthenticate'){
        if(typeof data.password!=='string'||!data.password||data.password.length>1024)return send(400,'invalid-request');
        if(!await adapter.precheck(subject))return send(409,'not-ready');
        if(!await adapter.budget(subject))return send(429,'retry-later');
        if(!await adapter.approvePassword(subject,data.password))return send(403,'reauthentication-failed');
        const proof=crypto.randomUUID()+crypto.randomUUID();
        if(!await adapter.issue(subject,await digest(proof)))return send(409,'not-ready');
        return send(200,'confirmation-required',{proof,expiresIn:300});
      }
      if(data.confirmation!=='EXCLUIR'||typeof data.proof!=='string'||!/^[0-9a-f-]{72}$/i.test(data.proof))
        return send(400,'invalid-request');
      const op=crypto.randomUUID();
      if(!await adapter.claim(subject,await digest(data.proof),op))return send(409,'confirmation-invalid-or-in-progress');
      stopped=true; // No automatic client retry is permitted once fenced.
      if(!await adapter.revoke(token,subject,op)||!await adapter.remove(subject,op))return send(202,'pending-review');
      return send(200,'completed');
    } catch {return stopped ? send(202,'pending-review'):send(503,'unavailable');}
  };
}
