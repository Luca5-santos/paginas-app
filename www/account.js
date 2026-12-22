(() => {
 const client = window.supabase?.createClient('https://ppxcqjmdqrpkyrknrpkm.supabase.co', 'sb_publishable_pWyMpk-xcrR4qt0gZtHpnQ_gYlbqkF3');
 const button = $('readerAccount');
 let account, pending, working, conflict;
 let sessionGeneration = 0;
 let sessionIdentity;
 // The unverified claim is used only to discard obsolete local work, never for Auth.
 function localSessionIdentity(session) {
   try {
     const part = session?.access_token?.split('.')[1];
     if (!part || part.length > 8192) return null;
     const payload = JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
     return typeof payload.session_id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(payload.session_id) ? payload.session_id : null;
   } catch { return null; }
 }
 const paint = text => { button.textContent = text; };
 const snapshot = () => {
   const {cache, lastBackup, ...rest} = data;
   return rest;
 };
 const canonical = value => Array.isArray(value) ? value.map(canonical) :
   value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k,canonical(value[k])])) : value;
 async function fingerprint(payload) {
   const bytes = new TextEncoder().encode(JSON.stringify(canonical(payload)));
   return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n => n.toString(16).padStart(2,'0')).join('');
 }
 function showLocal() {
   load();
   renderAll();
   syncNative();
 }
 async function sync(choice) {
   if (!account || working || (conflict && !choice)) return;
   const id = account.id;
   const operation = {};
   const generation = sessionGeneration;
   const current = () => generation === sessionGeneration && id === account?.id;
   working = operation;
   paint('Sincronizando…');
   try {
     const stored = appStorage.getItem(KEY);
     const draft = snapshot();
     const hash = await fingerprint(draft);
     if (!current()) return;
     const meta = JSON.parse(appStorage.getItem('sync_meta') || 'null');
     const table = () => client.from('reader_state');
     const {data:remote,error} = await table().select('revision,payload').eq('user_id',id).maybeSingle();
     if (error) throw error;
     if (!current()) return;
     let revision = remote?.revision;
     let baseline = hash;
     if (remote && (choice === 'remote' || !stored || meta?.hash === hash)) {
       if (choice !== 'remote' && appStorage.getItem(KEY) !== stored) return queue();
       if (meta?.revision !== revision || choice === 'remote' || !stored) {
         appStorage.setItem(KEY,JSON.stringify(remote.payload));
         showLocal();
         baseline = await fingerprint(snapshot());
       }
     } else if (remote && (choice === 'local' ? conflict?.revision !== revision : meta?.revision !== revision)) {
       conflict = remote;
       paint('Resolver versões dos dados');
       return;
     } else if (!remote || meta?.hash !== hash) {
       const saved = remote
         ? await table().update({revision:revision+1,payload:draft}).eq('user_id',id).eq('revision',revision).select('revision').maybeSingle()
         : await table().insert({user_id:id,payload:draft}).select('revision').single();
       if (!current()) return;
       if (saved.error?.code === '23505' || !saved.error && !saved.data) {
         conflict = null;
         return queue();
       }
       if (saved.error) throw saved.error;
       revision = saved.data.revision;
       if (!appStorage.getItem(KEY)) appStorage.setItem(KEY,JSON.stringify(draft));
     }
     if (!current()) return;
     appStorage.setItem('sync_meta',JSON.stringify({revision,hash:baseline}));
     conflict = null;
     paint('Conta sincronizada');window.readerSocial?.refresh();
     const latest = await fingerprint(snapshot());
     if (current() && latest !== baseline) queue();
   } catch (error) {
     if (current()) paint('Sincronização pendente · Tentar novamente');
     console.warn('Falha na sincronização',error.code || error.name);
   } finally { if (working === operation) working = undefined; }
 }
 function queue() {
   clearTimeout(pending);
   if (account) pending = setTimeout(() => sync(),700);
 }
 window.queueReaderSync = queue;
 const loginForm = $('readerLogin');
 const loginMessage = $('readerMessage');
 const signOutButton = $('readerSignOut');
 let firstSession = true;
 window.canClearGuestReadingData = () => !firstSession && !account && storageScope === '';
 window.captureReaderStorageContext = () => {
   const generation = sessionGeneration;
   const scope = storageScope;
   const ready = !firstSession;
   return () => ready && generation === sessionGeneration && scope === storageScope;
 };
 function allowLogin(enabled) {
   for (const control of loginForm.querySelectorAll('button')) control.disabled = !enabled;
 }
 async function signOut() {
   if (!account || signOutButton.disabled) return;
   signOutButton.disabled = true;
   try {
     const {error} = await client.auth.signOut({scope:'local'});
     if (error) throw error;
     applySession(null);
   } catch {
     toast('Não foi possível sair. Tente novamente.');
   } finally { signOutButton.disabled = false; }
 }
 signOutButton.onclick = signOut;
 window.openReaderAccount = () => {
   if (!account) return;
   openModal('Sua conta','<p>'+esc(account.email)+'</p><p>'+esc(button.textContent)+'</p>'+
     (conflict ? '<p>O aparelho e a nuvem têm alterações. Exporte uma cópia antes de escolher a versão.</p><button class="btn ghost" id="syncCopy">Exportar cópia</button> <button class="btn" id="syncLocal">Manter dados do aparelho</button> <button class="btn ghost" id="syncCloud">Manter dados da nuvem</button>' : '<button class="btn" id="syncNow">Sincronizar agora</button>')+
     ' <button class="btn ghost" id="syncExit">Sair da conta</button>');
   for (const [id,action] of Object.entries({syncCopy:exportData,syncLocal:()=>sync('local'),syncCloud:()=>sync('remote'),syncNow:()=>sync(),syncExit:signOut})) {
     if ($(id)) $(id).onclick = () => { if(id !== 'syncCopy') closeModal(); action(); };
   }
 };
 function applySession(session) {
   const next = session?.user;
   const nextIdentity = localSessionIdentity(session);
   // Fail closed if the session identifier is missing; a refresh with a known
   // unchanged ID does not interrupt sync just because the JWT rotated.
   if (firstSession || next?.id !== account?.id || (next && (!nextIdentity || nextIdentity !== sessionIdentity))) {
     firstSession = false;
     // Same reader ID can be used by a later sign-in; do not reuse an old sync.
     sessionGeneration++;
     working = undefined;
     account = next;
     sessionIdentity = nextIdentity;
     conflict = null;
     storageScope = next ? 'reader:'+next.id+':' : '';
     if (!next) {
       $('readerApp').inert = true;
       document.body.classList.remove('reader-signed-in');
     }
     if ($('modal').classList.contains('open')) closeModal();
     load();
     // Reset the previous Mural snapshot before the first render of a new session.
     window.readerSocial?.connect(client,next);
     showPage('home');
     renderAll();
     syncNative();
     $('readerApp').inert = !next;
     document.body.classList.toggle('reader-signed-in',Boolean(next));
     loginForm.reset();
     loginMessage.textContent = '';
     paint(next ? 'Conectando sua conta…' : 'Conta');
     window.scrollTo(0,0);
   }
   allowLogin(true);
   queue();
 }
 loginForm.onsubmit = async event => {
   event.preventDefault();
   if (!client || loginForm.dataset.busy) return;
   loginForm.dataset.busy = '1';
   const signup = event.submitter?.value === 'signup';
   const credentials = {email:loginForm.elements.email.value.trim(),password:loginForm.elements.password.value};
   allowLogin(false);
   loginMessage.textContent = 'Aguarde…';
   try {
     const {data:result,error} = await (signup ? client.auth.signUp(credentials) : client.auth.signInWithPassword(credentials));
     if (result?.session) applySession(result.session);
     else loginMessage.textContent = error
       ? (signup ? 'Não foi possível criar a conta. Confira o e-mail e tente novamente.' : 'Confira seu e-mail e sua senha e tente novamente.')
       : 'Confirme o cadastro pelo e-mail e depois entre.';
   } catch { loginMessage.textContent = 'Sem conexão. Tente novamente.'; }
   finally {
     loginForm.elements.password.value = '';
     delete loginForm.dataset.busy;
     allowLogin(true);
   }
 };
 if (!client) {
   loginMessage.textContent = 'Não foi possível carregar o login. Verifique a conexão e reabra a página ou o aplicativo.';
   return;
 }
 window.readerRecovery?.mountRequest(client, loginForm);
 client.auth.onAuthStateChange((_event,session) => setTimeout(() => applySession(session),0));
 window.addEventListener('online',queue);
 document.addEventListener('visibilitychange',() => { if(!document.hidden) queue(); });
 setInterval(() => { if(!document.hidden && !document.querySelector('.modal.open')) sync(); },15000);
})();
