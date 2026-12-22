// Homologation candidate; intentionally NOT inside supabase/functions.
// No import or listener is referenced from the published app.
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import {createSupabaseAdapter, makeAccountDeletion} from './handler.mjs';

const url=Deno.env.get('SUPABASE_URL');
const anon=Deno.env.get('SUPABASE_ANON_KEY');
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const origin=Deno.env.get('EP_DELETE_TEST_ORIGIN');
function local(target: string | undefined, internal=false) {
  try {
    if(!target)return false;
    const u=new URL(target);
    const hosts=internal?['localhost','127.0.0.1','kong']:['localhost','127.0.0.1'];
    return ['https:','http:'].includes(u.protocol)&&hosts.includes(u.hostname)&&
      !u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash;
  }catch{return false;}
}
const enabled=Deno.env.get('EP_ENABLE_ISOLATED_DELETION')==='true'&&local(url,true)&&local(origin)&&!!anon&&!!service;
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const adapter=enabled&&url&&anon&&service
 ? createSupabaseAdapter(createClient(url,service,options),()=>createClient(url,anon,options))
 : undefined;
Deno.serve(makeAccountDeletion({enabled,origin:enabled&&origin?new URL(origin).origin:undefined,adapter}));
