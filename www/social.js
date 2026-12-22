(() => {
  let client, me, people = [], edges = [], posts = [], likes = [], comments = [], privacy = 'private';
  let generation = 0, loading = false, refreshing = false, query = '';
  const person = id => people.find(p => p.user_id === id);
  const isFollowing = id => edges.some(e => e.follower_id === me && e.following_id === id);
  const followsMe = id => edges.some(e => e.follower_id === id && e.following_id === me);
  const label = id => person(id)?.display_name || 'Leitor(a)';
  const hex = (value, fallback) => /^#[a-f0-9]{6}$/i.test(value || '') ? value : fallback;
  const coverUrl = url => {
    try { const u = new URL(url); return u.protocol === 'https:' ? u.href : ''; }
    catch { return ''; }
  };
  const btn = (label, action, cls = 'btn ghost small') => {
    const b = document.createElement('button'); b.className = cls; b.type = 'button'; b.textContent = label; b.onclick = action; return b;
  };
  function paintPeople() {
    const root = $('readerPeople');
    if (!root) return;
    $('readerFollowers').textContent = edges.filter(e => e.following_id === me).length;
    $('readerFriends').textContent = edges.filter(e => e.follower_id === me && followsMe(e.following_id)).length;
    $('readerFollowing').textContent = edges.filter(e => e.follower_id === me).length;
    $('readerVisibility').value = privacy;
    root.replaceChildren();
    if (!me) return;
    const found = people.filter(p => p.user_id !== me && (p.display_name+' @'+p.handle).toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
    found.sort((a,b) => Number(isFollowing(b.user_id) && followsMe(b.user_id))-Number(isFollowing(a.user_id) && followsMe(a.user_id)) || a.display_name.localeCompare(b.display_name,'pt-BR'));
    for (const p of found) {
      const row = document.createElement('div'); row.className = 'reader-person';
      const info = document.createElement('button'); info.className = 'reader-person-info';
      info.innerHTML = '<span class="avatar">'+esc(p.avatar)+'</span><span><b>'+esc(p.display_name)+'</b><small>@'+esc(p.handle)+(isFollowing(p.user_id)&&followsMe(p.user_id)?' · Amigo(a)':followsMe(p.user_id)?' · Segue você':'')+'</small></span>';
      info.onclick = () => visit(p.user_id);
      const action = btn(isFollowing(p.user_id)?'Seguindo':followsMe(p.user_id)?'Seguir de volta':'Seguir',() => follow(p.user_id));
      row.append(info,action); root.append(row);
    }
    if (!found.length) root.innerHTML = '<p class="mini">Nenhum leitor encontrado. Tente outro nome ou atualize a lista.</p>';
  }
  async function follow(id) {
    if (!me || id === me) return;
    const owner = me;
    const table = client.from('reader_follows');
    const result = isFollowing(id)
      ? await table.delete().eq('follower_id',owner).eq('following_id',id)
      : await table.insert({follower_id:owner,following_id:id});
    if (owner !== me) return;
    if (result.error) return toast('Não foi possível atualizar a conexão.');
    await refresh();
    if ($('readerVisit')?.dataset.user === id) await visit(id);
  }
  async function setPrivacy(value) {
    if (!me || !['friends','public','private'].includes(value)) return;
    const owner = me;
    const {error} = await client.from('reader_profiles').update({visibility:value}).eq('user_id',owner).select('visibility').single();
    if (owner !== me) return;
    if (error) { $('readerVisibility').value=privacy; return toast('Não foi possível salvar a privacidade.'); }
    privacy = value; paintPeople(); toast('Privacidade atualizada.');
  }
  function safeBook(raw) {
    return {id:raw.id,title:String(raw.title||'Livro'),author:String(raw.author||''),cover:coverUrl(raw.cover),rating:Math.max(0,Math.min(5,Number(raw.rating)||0)),spine:hex(raw.spine,''),color:hex(raw.color,'#b99acb'),pages:Number(raw.pages)||0,fav:raw.fav===true,format:raw.format,series:String(raw.series||''),added:Number(raw.added)||0};
  }
  function shelfView(content) {
    const root = document.createElement('div'); root.className='reader-visit-wall';
    const st=content.shelfStyle||{};
    // Honor only recognized styling values present in the authorized projection.
    if(['bracket','floating','framed'].includes(st.ceModel))root.dataset.model=st.ceModel;
    if(['natural','smooth','brushed','woven'].includes(st.ceTexture))root.dataset.texture=st.ceTexture;
    root.style.backgroundColor=hex(st.wall,'#efe6f3');
    const patterns={ripado:'repeating-linear-gradient(90deg,transparent 0 22px,#00000012 22px 24px)',tijolo:'linear-gradient(#00000018 2px,transparent 2px),linear-gradient(90deg,#00000018 2px,transparent 2px)',bolinhas:'radial-gradient(#00000018 2px,transparent 2px)',listras:'repeating-linear-gradient(0deg,transparent 0 30px,#00000012 30px 32px)'};
    root.style.backgroundImage=patterns[st.pattern]||'none';
    root.style.backgroundSize=st.pattern==='tijolo'?'64px 30px':st.pattern==='bolinhas'?'18px 18px':'auto';
    const frame=Object.hasOwn(TEX,st.frame)?TEX[st.frame]:TEX.madeira;
    const box=document.createElement('div'); box.className='bkcase'; box.style.background=st.frameMode==='solid'?hex(st.frameColor,frame.solid):frame.plank;
    const inner=document.createElement('div');inner.className='bkinner';inner.style.setProperty('--back',hex(st.back,frame.back));box.append(inner);root.append(box);
    const allBooks=(Array.isArray(content.books)?content.books:[]).map(safeBook);
    const shelves=Array.isArray(content.shelves)?content.shelves:[];
    for(const s of shelves) {
      const texture=Object.hasOwn(TEX,s.tex)?TEX[s.tex]:TEX.madeira;
      const section=document.createElement('section');section.className='bkshelf'+(texture.dark?' dark':'');
      const head=document.createElement('div');head.className='bkhead';head.innerHTML='<span class="sign">'+esc(s.name||'Prateleira')+'</span>';
      section.append(head);
      let items=(Array.isArray(s.ids)?s.ids:[]).map(id=>{const b=allBooks.find(x=>x.id===id);return b?{id,b}:typeof id==='string'&&id.startsWith('d:')?{id,d:id.split(':')[1]}:null}).filter(Boolean);
      if(Object.hasOwn(SORTCMP,s.sort))items=[...items.filter(i=>i.b).sort((a,b)=>SORTCMP[s.sort](a.b,b.b)),...items.filter(i=>i.d)];
      const width=Math.max(160,Math.min(820,window.innerWidth-110));
      for(const row of chunkRows(items,s,width)){
        const line=document.createElement('div');line.className='bkrow reader-visit-row';
        for(const unit of row){
          const stack=unit.pile?document.createElement('div'):line;
          if(unit.pile){stack.className='book-stack';line.append(stack)}
          for(const item of unit.items){
            const el=document.createElement('div');
            if(item.d){el.className='it dec';el.textContent=item.d}
            else{
              const b=item.b, mode=bookView(s,item.id), color=spineColor(b);
              el.className='it bk '+(mode==='pilha'?'pl':mode==='lombada'?'sp':'cv');
              el.title=b.title+' · '+b.author+(b.rating?' · '+b.rating+'/5':'');
              if(mode==='capa'||!['pilha','lombada'].includes(mode)){
                if(b.cover){const img=document.createElement('img');img.className='cover';img.referrerPolicy='no-referrer';img.src=b.cover;img.alt=b.title;img.loading='lazy';img.onerror=()=>{img.remove();el.textContent=b.title};el.append(img)}
                else {el.style.background=b.color;el.textContent=b.title}
              } else {el.style.setProperty('--sc',color);el.style.color=lum(color)>.45?'#2a1c33':'#fff';el.style.width=mode==='pilha'?'108px':itW(item,s)+'px';if(mode==='lombada')el.style.height='136px';const text=document.createElement('span');text.textContent=b.title;el.append(text)}
              if(b.fav){const star=document.createElement('i');star.className='fv';star.textContent='★';el.append(star)}
            }
            stack.append(el);
          }
        }
        section.append(line);
        const plank=document.createElement('div');plank.className='bkplank';plank.style.background=s.barMode==='solid'?hex(s.barColor,texture.solid):root.dataset.texture&&root.dataset.texture!=='natural'?texture.solid:texture.plank;section.append(plank);
      }
      inner.append(section);
    }
    if(!shelves.length)root.textContent='A estante ainda está vazia.';
    return root;
  }
  function postCard(post, allowDelete=false) {
    const p=post.content||{}, owner=post.user_id, id=post.post_id;
    const card=document.createElement('article');card.className='feed-card';
    const head=document.createElement('div');head.className='feed-head';
    const avatar=document.createElement('span');avatar.className='avatar';avatar.textContent=person(owner)?.avatar||'📚';
    const who=btn(label(owner),()=>owner===me?showPage('perfil'):visit(owner),'link');
    head.append(avatar,who);card.append(head);
    const text=document.createElement('p');text.className=p.quote?'quote':'';text.style.whiteSpace='pre-wrap';text.textContent=p.text||'';card.append(text);
    if(p.title){const title=document.createElement('p');title.className='mini';title.textContent=p.title+(p.author?' · '+p.author:'');card.append(title)}
    const reactions=document.createElement('div');reactions.className='reactions';
    const selected=likes.filter(l=>l.post_owner===owner&&l.post_id===id);
    const liked=selected.some(l=>l.user_id===me);
    reactions.append(btn((liked?'♥':'♡')+' '+selected.length,async()=>{
      const viewer=me;
      const table=client.from('reader_likes');
      const result=liked?await table.delete().eq('post_owner',owner).eq('post_id',id).eq('user_id',viewer):await table.insert({post_owner:owner,post_id:id,user_id:viewer});
      if(viewer!==me)return;
      if(result.error)return toast('Não foi possível curtir.');
      await refresh(); if($('readerVisit')?.dataset.user===owner)await visit(owner);
    },'link'),btn('Comentar',()=>commentDialog(post),'link'));
    if(allowDelete&&owner===me&&Number.isSafeInteger(Number(id)))reactions.append(btn('Excluir',()=>delPost(Number(id)),'link'));
    card.append(reactions);
    for(const c of comments.filter(c=>c.post_owner===owner&&c.post_id===id)){
      const line=document.createElement('p');line.className='mini';line.textContent=label(c.user_id)+': '+c.body;card.append(line);
    }
    return card;
  }
  function commentDialog(post){
    const owner=post.user_id,id=post.post_id,viewer=me;
    openModal('Comentar','<form id="readerCommentForm"><div class="field"><label for="readerCommentText">Seu comentário</label><textarea id="readerCommentText" required maxlength="1000"></textarea></div><button class="btn">Publicar</button></form>');
    $('readerCommentForm').onsubmit=async e=>{
      e.preventDefault();const body=$('readerCommentText').value.trim();
      if(!body||viewer!==me)return;
      const submit=e.currentTarget.querySelector('button');submit.disabled=true;
      const {error}=await client.from('reader_comments').insert({post_owner:owner,post_id:id,user_id:viewer,body});
      if(viewer!==me)return;
      if(error){submit.disabled=false;return toast('Não foi possível comentar.')}
      closeModal();await refresh();toast('Comentário publicado.');
    };
  }
  function paintFeed(){
    const root=$('feedList');
    if(!root)return;
    root.replaceChildren();
    if(!me){root.textContent='Entre na sua conta para ver o mural.';return}
    for(const p of posts)root.append(postCard(p,true));
    if(!posts.length)root.innerHTML='<div class="empty">Nenhuma publicação compartilhada ainda. Publique uma citação ou acompanhe seus amigos.</div>';
  }
  async function visit(id){
    const viewer=me,p=person(id);if(!p||!viewer)return;
    openModal('Perfil de leitor','<div id="readerVisit"></div>');
    const root=$('readerVisit');root.dataset.user=id;
    root.innerHTML='<div class="reader-visit-head"><span class="avatar">'+esc(p.avatar)+'</span><div><h2>'+esc(p.display_name)+'</h2><p class="mini">@'+esc(p.handle)+(isFollowing(id)&&followsMe(id)?' · Amigo(a)':'')+'</p></div></div>';
    root.append(btn(isFollowing(id)?'Deixar de seguir':followsMe(id)?'Seguir de volta':'Seguir',()=>follow(id)));
    const result=await client.from('reader_profiles').select('content').eq('user_id',id).maybeSingle();
    if(viewer!==me||$('readerVisit')!==root)return;
    if(result.error||!result.data){const msg=document.createElement('p');msg.className='notice';msg.textContent=result.error?'Não foi possível carregar este perfil.':'Este leitor compartilha o perfil apenas conforme suas configurações de privacidade.';root.append(msg);return}
    const content=result.data.content||{};
    for(const value of [content.bio,content.about])if(value){const para=document.createElement('p');para.textContent=value;root.append(para)}
    const title=document.createElement('h3');title.textContent='Estante';root.append(title,shelfView(content));
    const favorite=(content.books||[]).filter(b=>b.fav);
    if(favorite.length){const h=document.createElement('h3');h.textContent='Livros favoritos';root.append(h);for(const b of favorite){const para=document.createElement('p');para.textContent=b.title+(b.author?' · '+b.author:'');root.append(para)}}
    const earned=BADGES.filter(([key])=>content.badges?.[key]);
    if(earned.length){const h=document.createElement('h3');h.textContent='Conquistas';root.append(h);const badges=document.createElement('p');badges.textContent=earned.map(([,emoji,name])=>emoji+' '+name).join(' · ');root.append(badges)}
    const h=document.createElement('h3');h.textContent='Citações e publicações';root.append(h);
    const own=posts.filter(x=>x.user_id===id);
    if(!own.length){const empty=document.createElement('p');empty.className='mini';empty.textContent='Nenhuma publicação compartilhada.';root.append(empty)}
    own.forEach(p=>root.append(postCard(p)));
  }
  // Only reuse posts returned by the current RLS-scoped Mural read. A book
  // author is metadata, never an authenticated publisher or a relationship.
  function quotesFor(group) {
    if (!me) return [];
    return posts.filter(({user_id:id,content}) => {
      if (!id || id===me || content?.quote!==true || typeof content.text!=='string' || !content.text.trim()) return false;
      if (group==='friends') return isFollowing(id) && followsMe(id);
      if (group==='followers') return followsMe(id);
      return group==='following' && isFollowing(id);
    }).map(({user_id,content})=>({text:content.text,book:content.title,author:content.author,sharedBy:label(user_id)}));
  }
  function homeHTML(){
    return posts.slice(0,2).map(p=>'<div class="feed-card slim"><b>'+esc(label(p.user_id))+'</b><p>'+esc(String(p.content?.text||'').slice(0,160))+'</p></div>').join('')||'<p class="mini">As publicações dos amigos aparecem aqui.</p>';
  }
  async function refresh(){
    if(!client||!me)return;if(loading){refreshing=true;return} loading=true;
    const current=generation;
    const results=await Promise.all([
      client.from('reader_directory').select('user_id,display_name,avatar,handle').limit(500),
      client.from('reader_follows').select('follower_id,following_id'),
      client.from('reader_posts').select('user_id,post_id,content,created_at').order('created_at',{ascending:false}).limit(100),
      client.from('reader_likes').select('post_owner,post_id,user_id').limit(1000),
      client.from('reader_comments').select('post_owner,post_id,user_id,body,created_at').order('created_at').limit(1000),
      client.from('reader_profiles').select('visibility').eq('user_id',me).maybeSingle()
    ]).catch(()=>null);
    if(current!==generation)return;
    loading=false;
    if(refreshing){refreshing=false;return refresh()}
    if(!results||results.some(r=>r.error)){posts=[];edges=[];paintFeed();window.Caderno?.refreshSocial();if($('readerSocialStatus'))$('readerSocialStatus').textContent='Conexão indisponível. Tente atualizar.';return}
    [people,edges,posts,likes,comments]=results.slice(0,5).map(r=>r.data||[]);
    privacy=results[5].data?.visibility||'private';
    $('readerSocialStatus').textContent='';
    paintPeople();paintFeed();
    window.Caderno?.refreshSocial();
  }
  window.readerSocial={
    connect(nextClient,user){
      client=nextClient;me=user?.id||null;generation++;loading=false;refreshing=false;people=[];edges=[];posts=[];likes=[];comments=[];query='';privacy='private';
      if($('readerSearch'))$('readerSearch').value='';
      paintPeople();paintFeed();window.Caderno?.refreshSocial();if(me)refresh();
    },
    quotesFor, refreshIfIdle(){if(!loading)return refresh()}, refresh, paintFeed,homeHTML,setPrivacy,
    search(value){query=value;paintPeople()}
  };
})();
