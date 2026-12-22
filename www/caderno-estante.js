/* One library. Drafts only paint #shelfWall, never the profile or the account. */
(() => {
  'use strict';
  const page = $('estante'), wall = $('shelfWall'), profile = $('profileShelf');
  if (!page || !wall || !profile || $('ceEditor')) return;

  const palette = [
    ['Sálvia','#d3ddc9'], ['Areia','#ebdbbc'], ['Terracota','#d7a082'],
    ['Névoa','#a7c5c6'], ['Lavanda','#bdb6ca'], ['Musgo','#566956'], ['Ardósia','#354957']
  ];
  const models = {floating:'Flutuante', framed:'Com moldura', bracket:'Com suportes'};
  const textures = {natural:'Veios naturais', smooth:'Lisa', brushed:'Escovada', woven:'Tramada'};
  const themes = [
    ['Bosque','carvalho','#d3ddc9','bolinhas','floating','natural'],
    ['Argila','argila','#f4dbc1','liso','bracket','smooth'],
    ['Luar','nogueira','#233d51','bolinhas','floating','brushed'],
    ['Orvalho','ceramica','#a7c5c6','listras','floating','smooth'],
    ['Lavanda','lacado','#bdb6ca','liso','bracket','woven'],
    ['Ateliê','grafite','#ebdbbc','ripado','framed','brushed'],
    ...TEMPLATES.map(([name,,tex,back,color,pattern]) =>
      [name,tex,color,pattern,'framed','natural',back])
  ];
  const choices = list => Object.entries(list).map(([key,name]) =>
    `<option value="${esc(key)}">${esc(name)}</option>`).join('');
  const graphics = [
    '<path d="M63 63Q52 46 42 15" stroke="#415239" fill="none"/>' +
      Array.from({length:5},(_,i)=>`<g transform="translate(${44+i*4},${21+i*9}) rotate(-25)"><path d="M0 0 Q-9 -1 -8 -13Q1 -8 0 0" fill="#476c49"/><path d="M0 4 Q10 1 9 -9Q0 -5 0 4" fill="#839562"/></g>`).join(''),
    '<circle cx="55" cy="28" r="19" fill="#d96a39"/><rect x="7" y="39" width="96" height="20" rx="7" fill="#ad5b3d"/>',
    '<path d="M52 13A24 24 0 1 0 79 45A22 22 0 0 1 52 13" fill="#ffd378"/><circle cx="29" cy="15" r="2" fill="white"/>'
  ];
  const layout = document.createElement('div');
  layout.className = 'ce-layout';
  wall.before(layout);
  layout.innerHTML = `
    <div class="ce-display">
      <div class="ce-scene"><span id="ceBadge" hidden>Prévia</span></div>
      <p class="ce-visibility">Visibilidade mantida · <button type="button" class="link" id="cePrivacy">Ver no perfil</button></p>
      <div class="ce-tools"></div>
    </div>
    <section id="ceEditor" aria-labelledby="ceHeading">
      <div class="ce-between"><h3 id="ceHeading">Personalizar</h3>
        <button type="button" class="link" id="ceUndo" disabled>Desfazer</button></div>
      <div class="ce-between"><strong>Tema</strong>
        <button type="button" class="link" id="ceMore" aria-expanded="false" aria-controls="ceThemes">Ver todos</button></div>
      <div id="ceThemes" role="group" aria-label="Temas da estante">
        ${themes.map(([name,material,color],i) => `<button type="button" data-theme="${i}" aria-pressed="false" ${i>2?'hidden':''}>
          <span class="ce-art" style="background:${color}" aria-hidden="true">${graphics[i] ?
            `<svg viewBox="0 0 110 72">${graphics[i]}</svg>` :
            `<i style="background:${TEX[material].plank}"></i>`}</span>${esc(name)}</button>`).join('')}
      </div>
      <div class="ce-between"><strong>Cor da parede</strong><span id="ceColor"></span></div>
      <div id="cePalette" role="group" aria-label="Cor da parede">
        ${palette.map(([name,color]) => `<button type="button" aria-label="${name}" title="${name}" data-color="${color}" style="--ce-color:${color}" aria-pressed="false"></button>`).join('')}
      </div>
      <label>Material<select id="ceMaterial">${choices(Object.fromEntries(Object.entries(TEX).map(([key,t])=>[key,t.n])))}</select></label>
      <label>Textura<select id="ceTexture">${choices(textures)}</select></label>
      <label>Prateleira<select id="ceModel">${choices(models)}</select></label>
      <p id="ceStatus" role="status">Livros e enfeites mantêm suas posições.</p>
      <div class="ce-between"><button type="button" id="ceCancel" disabled>Cancelar</button>
        <button type="button" id="ceApply" disabled>Aplicar tema</button></div>
    </section>`;
  page.querySelector('.hello').textContent = 'Minha estante';
  page.querySelector('.sub').textContent = 'A mesma estante aparece no seu perfil.';
  const tools = layout.querySelector('.ce-tools');
  tools.append(page.querySelector('.toolbar'), page.querySelector('.row'), $('shelfHint'));
  layout.querySelector('.ce-scene').append(wall);
  $('cePrivacy').onclick = () => {
    showPage('perfil');
    const visibility = $('readerVisibility');
    if (visibility?.getClientRects().length) visibility.focus();
  };
  const expand = expanded => {
    $('ceMore').setAttribute('aria-expanded', String(expanded));
    $('ceMore').textContent = expanded ? 'Ver menos' : 'Ver todos';
    Array.from($('ceThemes').children).forEach((button,i) => {
      button.hidden = i > 2 && !expanded && button.getAttribute('aria-pressed') !== 'true';
    });
  };
  $('ceMore').onclick = () => expand($('ceMore').getAttribute('aria-expanded') !== 'true');
  const library = tools.querySelector('[onclick="openTemplates()"]');
  if (library) library.textContent = 'Modelos clássicos';
  const classic = tools.querySelector('[onclick="openShelfStyle()"]');
  if (classic) classic.textContent = 'Ajustes avançados';

  // Keep the existing row, stack, spine and drag logic. Account for larger covers.
  const originalHTML = shelfHTML;
  shelfHTML = function(s,readOnly,width) {
    const host = readOnly ? profile : wall;
    const cover = Math.min(145,Math.max(64,(host.clientWidth || 340)*0.185));
    host.style.setProperty('--ce-cover',cover+'px');
    const limit = s.view === 'capa' ? 292 : Infinity;
    return originalHTML(s,readOnly,Math.min(limit,Math.floor(width*64/cover)));
  };
  const styleKeys = ['frame','frameMode','wall','back','pattern','ceModel','ceTexture'];
  const snapshot = () => ({
    style:Object.fromEntries(styleKeys.map(key=>[key,data.shelfStyle[key]])),
    bars:new Map(data.shelves.map(s=>[s.id,{tex:s.tex,barMode:s.barMode}]))
  });
  function restore(snap) {
    for (const [key,value] of Object.entries(snap.style)) {
      if (value === undefined) delete data.shelfStyle[key];
      else data.shelfStyle[key] = value;
    }
    for (const shelf of data.shelves) {
      if (snap.bars.has(shelf.id)) Object.assign(shelf,snap.bars.get(shelf.id));
    }
  }
  let owner, draft, last, baseline;
  const history = [];
  function guard() {
    const state = snapshot();
    const fingerprint = JSON.stringify([state.style,[...state.bars].sort()]);
    if (owner !== data || baseline !== fingerprint) {
      owner = data;
      last = draft = null;
      history.length = 0;
      baseline = fingerprint;
    }
  }
  function paint(host,style,material) {
    host.dataset.model = Object.hasOwn(models,style.ceModel) ? style.ceModel : 'framed';
    host.dataset.texture = Object.hasOwn(textures,style.ceTexture) ? style.ceTexture : 'natural';
    if (style.pattern === 'bolinhas') {
      host.style.backgroundImage = 'radial-gradient('+(lum(style.wall)<.25?'#ffffff40':'#1927202b')+' 1px,transparent 1px)';
      host.style.backgroundSize = '24px 24px';
    }
    if (host === wall && draft) {
      host.style.backgroundColor = style.wall;
      host.style.setProperty('--wallink',lum(style.wall)<.25?'#fff':'#182b21');
      if (style.pattern !== 'bolinhas' && style.pattern !== data.shelfStyle.pattern) {
        const patterns = {
          tijolo:'linear-gradient(#00000017 2px,transparent 2px),linear-gradient(90deg,#00000017 2px,transparent 2px)',
          ripado:'repeating-linear-gradient(90deg, transparent 0 22px,#0001 22px 24px)',
          listras:'repeating-linear-gradient(transparent 0 30px,#0001 30px 32px)'
        };
        host.style.backgroundImage = patterns[style.pattern] || 'none';
        host.style.backgroundSize = style.pattern==='tijolo'?'64px 30px':'auto';
      }
      if (material) {
        for (const frame of host.querySelectorAll('.bkcase')) frame.style.background = TEX[material].plank;
        for (const inner of host.querySelectorAll('.bkinner')) inner.style.setProperty('--back',style.back);
        for (const bar of host.querySelectorAll('.bkplank')) bar.style.background = TEX[material].plank;
      }
    }
    for (const bar of host.querySelectorAll('.bkplank')) {
      const shelf = getShelf(bar.previousElementSibling.dataset.sid);
      const tex = material || shelf?.tex;
      if ((material || shelf?.barMode !== 'solid') && Object.hasOwn(TEX,tex)) {
        bar.style.setProperty('--ce-solid',TEX[tex].solid);
        if (host.dataset.texture !== 'natural') bar.style.background = 'var(--ce-solid)';
      }
    }
    for (const item of host.querySelectorAll('.it.cv')) {
      const cover = item.querySelector('div.cover');
      if (cover) cover.textContent = item.getAttribute('aria-label');
    }
  }
  function refresh() {
    guard();
    const style = {...data.shelfStyle,...draft?.style};
    const model = style.ceModel || 'framed', texture = style.ceTexture || 'natural';
    paint(wall,style,draft?.material);
    paint(profile,data.shelfStyle);
    $('ceModel').value = model;
    $('ceTexture').value = texture;
    $('ceMaterial').value = style.frame || 'madeira';
    $('ceColor').textContent = palette.find(([,hex])=>hex===style.wall)?.[0] || 'Personalizada';
    for (const b of $('cePalette').children) b.setAttribute('aria-pressed',String(b.dataset.color===style.wall));
    for (const b of $('ceThemes').children) {
      const [,tex,color,pattern,m,t] = themes[b.dataset.theme];
      b.setAttribute('aria-pressed',String(style.frame===tex && style.wall===color && style.pattern===pattern && model===m && texture===t));
    }
    expand($('ceMore').getAttribute('aria-expanded') === 'true');
    $('ceBadge').hidden = !draft;
    $('ceCancel').disabled = $('ceApply').disabled = !draft;
    $('ceUndo').disabled = !last && !draft;
    $('ceStatus').textContent = draft ? 'Prévia sem salvar. Livros e enfeites mantêm suas posições.' :
      (last ? 'Tema aplicado à estante e ao perfil.' : 'Livros e enfeites mantêm suas posições.');
  }
  const renderOriginal = renderShelves;
  renderShelves = function() { renderOriginal(); refresh(); };
  const navigate = showPage;
  showPage = function(id) {
    if (id !== 'estante' && (draft || last)) {
      draft = last = null;
      history.length = 0;
      renderShelves();
    }
    return navigate(id);
  };
  function preview(patch,material) {
    guard();
    history.push(draft);
    if (history.length>30) history.shift();
    draft = {style:{...draft?.style,...patch},material:material || draft?.material};
    renderShelves();
  }
  $('ceThemes').onclick = e => {
    const button = e.target.closest('[data-theme]');
    if (!button) return;
    const [,frame,wall,pattern,ceModel,ceTexture,back] = themes[button.dataset.theme];
    preview({frame,wall,pattern,ceModel,ceTexture,frameMode:'theme',back:back || TEX[frame].back},frame);
  };
  $('cePalette').onclick = e => {
    const button = e.target.closest('[data-color]');
    if (button) preview({wall:button.dataset.color});
  };
  $('ceMaterial').onchange = e => {
    const frame = e.target.value;
    preview({frame,frameMode:'theme',back:TEX[frame].back},frame);
  };
  $('ceModel').onchange = e => preview({ceModel:e.target.value});
  $('ceTexture').onchange = e => preview({ceTexture:e.target.value});
  $('ceCancel').onclick = () => {
    history.length = 0;
    draft = null;
    renderShelves();
    $('ceStatus').textContent = 'Prévia cancelada. A estante foi mantida.';
  };
  function commit(next,undo) {
    const before = snapshot();
    restore(next);
    if (!persist()) {
      restore(before);
      renderShelves();
      $('ceStatus').textContent = 'Não foi possível salvar. Tente de novo.';
      return;
    }
    guard();
    last = undo ? null : before;
    draft = null;
    history.length = 0;
    renderShelves();
    if (undo) $('ceStatus').textContent = 'Aparência anterior restaurada.';
  }
  $('ceApply').onclick = () => {
    guard();
    if (!draft) return renderShelves();
    const next = snapshot();
    Object.assign(next.style,draft.style);
    if (draft.material) for (const bar of next.bars.values()) Object.assign(bar,{tex:draft.material,barMode:'theme'});
    commit(next,false);
  };
  $('ceUndo').onclick = () => {
    guard();
    if (draft) { draft = history.pop(); renderShelves(); }
    else if (last) commit(last,true);
  };
  renderShelves();
})();
