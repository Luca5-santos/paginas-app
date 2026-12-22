// Staging-only candidate. Do not deploy; safe credential and cleanup channels are required.
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import {createSupabaseAdapter,makeAccountDeletion} from '../handler.mjs';

const stagingRef='lruriczqnuozfmwepzta';
const blockProductionRef='ppxcqjmdqrpkyrknrpkm';
const stagingOrigin='http://127.0.0.1:4173';
const rawUrl=Deno.env.get('SUPABASE_URL');
const runtimeRef=Deno.env.get('SB_PROJECT_REF');
const anon=Deno.env.get('SUPABASE_ANON_KEY');
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const subjects=new Set((Deno.env.get('EP_STAGING_SYNTHETIC_SUBJECTS')||'').split(',').filter(
 x=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x)
));
function safeRef() {
 try {
  const u=new URL(rawUrl||'');
  return !u.href.includes(blockProductionRef)&&
    u.href===`https://${stagingRef}.supabase.co/`&&
    (!runtimeRef||runtimeRef===stagingRef);
 }catch{return false;}
}

const enabled=Deno.env.get('EP_ENABLE_STAGING_DELETION')==='true'&&
 Deno.env.get('EP_STAGING_TEST_ORIGIN')===stagingOrigin&&safeRef()&&
 subjects.size>0&&subjects.size<=3&&!!anon&&!!service;
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
let adapter;
if(enabled&&rawUrl&&anon&&service){
 // Project binding is checked before any client is initialized.
 const admin=createClient(rawUrl,service,options);
 const base=createSupabaseAdapter(admin,()=>createClient(rawUrl,anon,options));
 adapter={...base,async active(token:string){
   const identity=await base.active(token);
   if(!identity||!subjects.has(identity.subject)||!identity.email.endsWith('@ep-homologacao.invalid'))return null;
   const account=await admin.auth.admin.getUserById(identity.subject);
   if(account.error||account.data.user?.app_metadata?.ep_homologacao_fixture!==true)return null;
   return identity;
 }};
}
Deno.serve(makeAccountDeletion({enabled,origin:stagingOrigin,adapter}));