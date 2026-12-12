const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../www');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const oldPassword = 'Piloto-ficticio-01';
const newPassword = 'Nova-ficticia-2026';
const email = 'leitor@example.invalid';
const state = {password: oldPassword, clock: 0, next: 0, links: new Map(), requests: []};
let server, origin, ca;

function request(url, body) {
  return new Promise((resolve, reject) => {
    const call = https.request(url, {ca, method: body ? 'POST' : 'GET', headers: {'content-type': 'application/json'}}, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({status: res.statusCode, tls: res.socket?.authorized ?? true, data}));
    });
    call.on('error', reject);
    call.end(body ? JSON.stringify(body) : undefined);
  });
}

before(async () => {
  ca = fs.readFileSync(process.env.EP_TEST_CERT);
  server = https.createServer({cert:ca,key:fs.readFileSync(process.env.EP_TEST_KEY)}, async (req, res) => {
    const route = new URL(req.url, 'https://localhost').pathname;
    if (req.method === 'GET' && /^\/[-a-z.]+$/.test(route)) {
      const file = path.join(root, route.slice(1));
      if (fs.existsSync(file)) return res.end(fs.readFileSync(file));
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    state.requests.push(route);
    const answer = value => res.end(JSON.stringify(value));
    const reject = status => answer({error:{status}});
    if (route === '/mock/recover') {
      if (body.redirectTo !== origin+'/redefinir-senha.html') return reject(400);
      if (body.email !== email) return reject(404);
      const token = 'mock_recovery_token_'+(++state.next);
      state.links.set(token, {expires:state.clock+60, used:false});
      state.link = body.redirectTo+'#token_hash='+token;
      return answer({data:{}});
    }
    if (route === '/mock/verify') {
      const link = state.links.get(body.token_hash);
      if (body.type !== 'recovery' || !link || link.used || link.expires <= state.clock) return reject(403);
      link.used = true;
      return answer({data:{session:{access_token:'synthetic-recovery-session'}}});
    }
    if (route === '/mock/update') {
      if (body.session !== 'synthetic-recovery-session') return reject(401);
      if (state.rejectUpdate) { state.rejectUpdate = false; return reject(422); }
      state.password = body.password;
      return answer({data:{user:{id:'synthetic'}}});
    }
    if (route === '/mock/logout') {
      if (state.rejectLogout) { state.rejectLogout = false; return reject(503); }
      state.revoked = body.scope === 'global'; return answer({error:null});
    }
    if (route === '/mock/login') return body.email === email && body.password === state.password
      ? answer({data:{session:{user:{id:'synthetic'}}}}) : reject(400);
    res.statusCode = 404;
    answer({error:{status:404}});
  });
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  origin = 'https://127.0.0.1:'+server.address().port;
});

after(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

function element(properties = {}) {
  return {hidden:false,disabled:false,value:'',dataset:{},textContent:'',focus(){this.focused=true},setAttribute(){},...properties};
}

function sandbox(url, elements = {}) {
  let flags;
  const location = new URL(url);
  const replacements = [];
  const history = {replaceState(_data,_title,target){ replacements.push(target); }};
  const sdk = {createClient(api,key,options) {
    assert.equal(api,origin);
    assert.equal(key,'sb_publishable_ep01_mock');
    flags = options?.auth;
    let session;
    const post = async (route,body) => JSON.parse((await request(origin+'/mock/'+route,body)).data);
    return {auth:{
      resetPasswordForEmail: (address, opts) => post('recover',{email:address,...opts}),
      verifyOtp: async body => {
        const result = await post('verify',body);
        session = result.data?.session?.access_token;
        return result;
      },
      updateUser: ({password}) => post('update',{password,session}),
      signOut: body => post('logout',body),
      signInWithPassword: body => post('login',body),
      onAuthStateChange() {}
    }};
  }};
  const document = {getElementById:id=>elements[id],addEventListener(){}};
  const window = {
    readerAuthConfig:{url:origin,publishableKey:'sb_publishable_ep01_mock',recoveryUrl:origin+'/redefinir-senha.html'},
    supabase:sdk, location, history, addEventListener(){},
    localStorage:{setItem(){throw new Error('Recovery must not persist a session');}}
  };
  const context = vm.createContext({window,document,URL,URLSearchParams,$:id=>elements[id],setInterval(){},setTimeout,clearTimeout});
  vm.runInContext(source('recovery.js'),context);
  return {context,window,replacements,get flags(){return flags}};
}

const submit = {preventDefault(){}};

function resetPage(url){
  const button=element();
  const fields={password:element({value:newPassword}),confirmation:element({value:newPassword})};
  const form=element({hidden:true,elements:fields,querySelector:()=>button,reset(){fields.password.value='';fields.confirmation.value=''}});
  const status=element(), login=element();
  const env=sandbox(url,{resetForm:form,resetStatus:status,resetReturn:login});
  vm.runInContext(source('reset-page.js'),env.context);
  return {form,status,login,button,...env,authOptions:env.flags};
}

async function requestFixture(){
  const env=sandbox(origin+'/index.html');
  const recovery=env.window.readerRecovery;
  await recovery.requestLink(recovery.createClient().auth,email);
  return state.link;
}

test('página de redefinição servida por HTTPS local com certificado validado',async()=>{
  const res=await request(origin+'/redefinir-senha.html');
  assert.equal(res.status,200);
  assert.match(res.data,/name="referrer" content="no-referrer"/);
  assert.match(res.data,/autocomplete="new-password"/);
  assert.match(res.data,/reset-page\.js/);
});

test('login Web e contêiner Android usam o mesmo formulário e o mesmo destino HTTPS',async()=>{
  const html=source('index.html');
  assert.match(html,/id="readerRecoveryOpen"/);
  assert.match(html,/auth-config\.js.*recovery\.js.*account\.js/);
  for (const originOfApp of [origin,'https://localhost']) {
    const button=element(),open=element(),cancel=element(),status=element(),address=element();
    const form=element({hidden:true,querySelector:()=>button});
    const login=element({elements:{email:element({value:email}),password:element({value:oldPassword})}});
    const env=sandbox(originOfApp+'/index.html',{readerRecoveryOpen:open,readerRecoveryCancel:cancel,readerRecoveryRequest:form,readerRecoveryEmail:address,readerRecoveryMessage:status,readerAccount:element(),readerLogin:login,readerMessage:element(),readerSignOut:element()});
    vm.runInContext(source('account.js'),env.context);
    open.onclick();
    assert.equal(login.hidden,true);
    assert.equal(address.value,email);
    assert.equal(login.elements.password.value,'');
    assert.equal(address.focused,true);
    await form.onsubmit(submit);
    assert.match(status.textContent,/Se houver uma conta/);
    assert.equal(new URL(state.link).origin,origin);
    cancel.onclick();
    assert.equal(login.hidden,false);
    assert.equal(open.focused,true);
  }
});

test('pedido neutro para conta existente, ausente ou erro de transporte',async()=>{
  const env=sandbox(origin+'/index.html'), recovery=env.window.readerRecovery;
  const auth=recovery.createClient().auth;
  const expected=await recovery.requestLink(auth,email);
  assert.equal(await recovery.requestLink(auth,'ausente@example.invalid'),expected);
  assert.equal(await recovery.requestLink({resetPasswordForEmail(){throw new Error('mock offline')}},email),expected);
});

test('configuração padrão desligada e destino HTTP recusado',()=>{
  const env=sandbox(origin+'/index.html'), recovery=env.window.readerRecovery;
  vm.runInContext(source('auth-config.js'),env.context);
  assert.equal(recovery.createClient(),null);
  env.window.readerAuthConfig={url:origin,recoveryUrl:'http://localhost/redefinir-senha.html',publishableKey:'sb_publishable_ep01_mock'};
  assert.equal(recovery.createClient(),null);
});

test('mudança de senha, sessão isolada, revogação e recusa do mesmo link',async()=>{
  const address=await requestFixture();
  const calls=state.requests.length;
  const page=resetPage(address);
  assert.equal(state.requests.length,calls,'abrir a página não utiliza o link');
  assert.deepEqual(page.replacements,['/redefinir-senha.html']);
  assert.equal(page.authOptions.persistSession,false);
  assert.equal(page.authOptions.autoRefreshToken,false);
  assert.equal(page.authOptions.detectSessionInUrl,false);
  assert.equal(page.form.hidden,false);
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/Senha alterada/);
  assert.equal(page.form.hidden,true);
  assert.equal(page.form.elements.password.value,'');
  assert.equal(page.login.focused,true);
  assert.equal(state.revoked,true);
  const auth=page.window.readerRecovery.createClient().auth;
  assert.equal((await auth.signInWithPassword({email,password:oldPassword})).error.status,400);
  assert.ok((await auth.signInWithPassword({email,password:newPassword})).data.session);
  const used=resetPage(address);
  await used.form.onsubmit(submit);
  assert.match(used.status.textContent,/expirou, já foi usado ou é inválido/);
  assert.equal(used.form.hidden,true);
});

test('link vencido não altera a senha',async()=>{
  const address=await requestFixture();
  state.clock+=61;
  const page=resetPage(address);
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/expirou/);
  assert.equal(state.password,newPassword);
});

test('link sem token, malformado, duplicado ou sem HTTPS fica bloqueado',()=>{
  for (const address of [
    origin+'/redefinir-senha.html',
    origin+'/redefinir-senha.html#token_hash=x',
    origin+'/redefinir-senha.html#token_hash=mock_recovery_token_1&token_hash=mock_recovery_token_2',
    origin.replace('https:','http:')+'/redefinir-senha.html#token_hash=mock_recovery_token_1'
  ]){
    const page=resetPage(address);
    assert.match(page.status.textContent,/inválido/);
    assert.equal(page.form.hidden,true);
  }
});

test('senhas diferentes e curtas não consomem o link',async()=>{
  const page=resetPage(await requestFixture());
  const calls=state.requests.length;
  page.form.elements.confirmation.value='Outra-senha-longa';
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/iguais/);
  page.form.elements.password.value=page.form.elements.confirmation.value='curta';
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/12 caracteres/);
  assert.equal(state.requests.length,calls);
});

test('envio repetido em paralelo verifica o link uma vez',async()=>{
  const page=resetPage(await requestFixture());
  const before=state.requests.filter(r=>r==='/mock/verify').length;
  await Promise.all([page.form.onsubmit(submit),page.form.onsubmit(submit)]);
  assert.equal(state.requests.filter(r=>r==='/mock/verify').length-before,1);
});

test('falha de atualização permite tentar na mesma sessão sem reutilizar o link',async()=>{
  const page=resetPage(await requestFixture());
  state.rejectUpdate=true;
  const before=state.requests.filter(r=>r==='/mock/verify').length;
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/Tente novamente/);
  assert.equal(page.form.hidden,false);
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/Senha alterada/);
  assert.equal(state.requests.filter(r=>r==='/mock/verify').length-before,1);
});

test('falha de revogação recebe aviso específico após a senha ser salva',async()=>{
  const page=resetPage(await requestFixture());
  state.rejectLogout=true;
  await page.form.onsubmit(submit);
  assert.match(page.status.textContent,/Ainda não foi possível confirmar a revogação/);
  assert.equal(page.form.hidden,true);
});

test('service worker não intercepta nem guarda a página de redefinição',()=>{
  const listeners={};
  vm.runInNewContext(source('sw.js'),{self:{addEventListener(k,fn){listeners[k]=fn}},URL,location:{origin}});
  for (const route of ['/redefinir-senha.html','/reset-page.js']){
    listeners.fetch({request:{method:'GET',url:origin+route},respondWith(){assert.fail('Não deveria interceptar '+route);}});
  }
});

