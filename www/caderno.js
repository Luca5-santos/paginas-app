/* Caderno A · The editorial view reads the existing model. No new account
 * storage, social queries or lifecycle for the reading calendar. */
window.Caderno = (() => {
  'use strict';
  // Apply before the login screen, independently of account/theme rendering.
  const root=window.document?.documentElement;
  root?.classList.toggle('ca-ios',window.Capacitor?.getPlatform?.()==='ios' ||
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
  // Some keyboards only change the visual viewport. Do not reflow on pinch.
  const viewport=window.visualViewport;
  if(root&&viewport){
    function fitKeyboard(){
      const keyboard=innerWidth<=979 && Math.abs(viewport.scale-1)<.01 &&
        viewport.height>0 && innerHeight-viewport.height>1 &&
        (document.activeElement?.matches?.('input,textarea,select,[contenteditable]') || root.style.getPropertyValue('--ca-height'));
      const top=keyboard?Math.max(0,viewport.offsetTop):0;
      root.style.setProperty('--ca-pan',top+'px');
      root.style.setProperty('--ca-obscured',keyboard?Math.max(0,innerHeight-viewport.height-top)+'px':'0px');
      if(keyboard)root.style.setProperty('--ca-height',viewport.height+'px');
      else root.style.removeProperty('--ca-height');
    }
    viewport.addEventListener('resize',fitKeyboard);
    viewport.addEventListener('scroll',fitKeyboard);
    window.addEventListener('resize',fitKeyboard);
  }
  let owner, group = 'mine', offset = 0;
  const dayLabel = new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long'});
  const leaf = '<path d="M0 0Q-18 -9 0 -33Q15 -9 0 0Z"/>';
  function branch(x,y,angle,scale) {
    return '<g transform="translate('+x+' '+y+') rotate('+angle+') scale('+scale+')">'+
      '<path d="M0 0V-94" stroke="currentColor" stroke-width="2"/>'+
      Array.from({length:5},(_,i)=>'<g transform="translate(0 -'+(8+i*17)+') scale('+(1-i*.09)+')">'+
        '<g transform="rotate(-53)">'+leaf+'</g><g opacity=".7" transform="translate(0 -8) rotate(53)">'+leaf+'</g></g>').join('')+
      '<g transform="translate(0 -91) scale(.7)">'+leaf+'</g></g>';
  }
  const sprig='<svg class="ca-sprig" aria-hidden="true" viewBox="0 0 170 215" fill="currentColor">'+branch(133,213,-16,1.78)+branch(91,212,-42,1.03)+'</svg>';
  function theme(t,dark) {
    const standard=Object.keys(seed.theme).every(k=>t[k]===seed.theme[k]);
    root.classList.toggle('ca-default',standard);
    root.classList.toggle('ca-dark',dark);
  }
  // Editorial links reviewed 2026-12-22. Dates refer to the original article
  // or the publisher's announced release. Do not infer a release from ISBN year.
  function radar(day) {
    const entries=[
      ['caWriter','2025-12-19','Brandon Sanderson · Balanço de 2025 (inglês)','Blog do autor','www.brandonsanderson.com/blogs/blog/state-of-the-sanderson-2025'],
      ['caNews','2026-12-09','Novo núcleo combate a pirataria de livros digitais','CBL','www.cbl.org.br/2026/12/cbl-cria-nucleo-exclusivo-para-associados-para-protecao-de-direitos-autorais-no-ambiente-digital/'],
      ['caRelease','2027-01-12','Corte de melodias esquecidas · Sarah J. Maas','Record','www.record.com.br/products/corte-de-melodias-esquecidas-vol-7-corte-de-espinhos-e-rosas']
    ];
    for(const [id,date,title,source,url] of entries){
      const release=id==='caRelease';
      const el=$(id);
      if(release?date<=day:date>day){
        el.textContent=release?'Sem próximo lançamento confirmado.':'Nenhuma publicação disponível.';
        continue;
      }
      el.innerHTML='<a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="https://'+url+'">'+esc(title)+' ↗</a>'+
        '<small>'+source+' · '+(release?'Previsto para ':'')+'<time datetime="'+date+'">'+date.split('-').reverse().join('/')+'</time></small>';
    }
  }
  function rhythm(key,n,message) {
    const now=readingCalendar.localDay(key);
    $('caDate').dateTime=key;
    $('caDate').textContent=dayLabel.format(now);
    $('caRun').innerHTML=icon('flame')+n+(n===1?' dia':' dias')+'<span class="ep-sr-only"> de sequência</span>';
    const status=$('epSignal');
    if(status.textContent!==message)status.textContent=message;
    const total=Number(goalFor(data.goalYear)), progress=readsInYear(data.goalYear);
    $('epGoalCard').innerHTML='<div class="ep-inline"><button type="button" class="link" onclick="openGoal()">Meta anual · '+esc(data.goalYear)+'</button><b>'+Number(progress)+(total?' de '+total:'')+' livros</b></div>'+
      (total?bar(Math.min(100,Math.round(progress/total*100))):'');
    $('caWeek').innerHTML=Array.from({length:7},(_,i)=>{
      const date=readingCalendar.localDay(key,i-6),d=readingCalendar.dateKey(date);
      const kind=readingCalendar.dayKind(d,key,dayStats,goalMet,data.frozen);
      const label={goal:'meta atingida',read:'leitura registrada',frozen:'folga',empty:'sem registro'}[kind];
      return '<time datetime="'+d+'" aria-label="'+esc(epDayLabel.format(date)+' · '+label)+'"><span>'+DIAS[date.getDay()]+'</span><b class="ca-'+kind+'">'+date.getDate()+
        (kind==='empty'?'':'<i aria-hidden="true">'+({goal:'✓',read:'●',frozen:'❄'})[kind]+'</i>')+'</b>'+(i===6?'<strong>Hoje</strong>':'')+'</time>';
    }).join('');
  }
  function readings() {
    const books=data.books.filter(b=>b.status==='lendo');
    // A retrospective entry must not move an older reading ahead of today's.
    const active=new Set(books.map(b=>b.id));
    let latest;
    for(const r of data.log)if(active.has(r?.id)&&typeof r.d==='string'&&
      (!latest||r.d>latest.d||(r.d===latest.d&&Number(r.t)>Number(latest.t))))latest=r;
    const first=books.find(b=>b.id===latest?.id)||books.find(b=>b.next)||books[0];
    const root=$('epContinue');
    if(!first){
      root.innerHTML='<div class="ca-empty-reading"><p>Nenhuma leitura em andamento.</p><button class="ca-primary" onclick="showPage(&#39;leituras&#39;)">Escolher um livro</button></div>';
      return;
    }
    const about=b=>'<strong>'+esc(b.title)+'</strong><span>'+esc(b.author)+'</span>';
    const open=b=>'type="button" onclick="openBook(byId('+Number(b.id)+'))"';
    const pct=b=>Math.max(0,Number(pctOf(b))||0);
    const position=first.progressMode!=='percent'&&first.pages?'Página '+Number(first.readPages||0)+' de '+Number(first.pages):'Progresso';
    root.innerHTML='<article class="ca-current">'+sprig+
      '<button class="ca-cover" aria-label="Abrir '+esc(first.title)+'" '+open(first)+'>'+EPbookCover(first)+'</button>'+
      '<div class="ca-info"><small>'+(latest?'Última leitura':'Em leitura')+'</small>'+about(first)+bar(pct(first))+
      '<div class="ep-inline"><span>'+position+'</span><b>'+pct(first)+'%</b></div></div>'+
      '<button class="ca-primary" onclick="openProgress('+Number(first.id)+')"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="M1 18L3 12L14 1L19 6L8 17ZM10 18H19V20H10Z"/></svg>Registrar leitura</button></article>'+
      '<div class="ca-more">'+books.filter(b=>b!==first).map(b=>
        '<button '+open(b)+'>'+EPbookCover(b)+'<span>'+about(b)+'<span class="ca-progress">'+bar(pct(b))+'<b>'+pct(b)+'%</b></span></span><span aria-hidden="true">›</span></button>').join('')+'</div>';
  }
  function quotes() {
    if(owner!==data){owner=data;group='mine';offset=0}
    const mine=group==='mine';
    const list=mine?data.quotes:(window.readerSocial?.quotesFor(group)||[]);
    offset=list.length?offset%list.length:0;
    const q=list[offset];
    qa('#caFilters button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===group)));
    $('caOther').hidden=list.length<2;
    const body=$('caQuote');
    if(!q){
      body.innerHTML=mine?'<p>Guarde um trecho para reler aqui.</p><button class="link" onclick="openQuote()">Guardar citação</button>':
        '<p>Nenhuma citação disponível para este grupo.</p>';
      return;
    }
    const meta=[q.book,q.author,q.detail].filter(Boolean).join(' · ');
    const audience=mine?(q.published?'Compartilhada no mural':'Só eu'):'Compartilhada por '+q.sharedBy;
    body.innerHTML=sprig+'<blockquote>'+esc(mine?q.text:String(q.text).replace(/^“(.*)”$/s,'$1'))+'</blockquote><b>'+esc(meta)+'</b><small>'+esc(audience)+'</small>';
  }
  // Repaint both projections, including the collapsed legacy widget, on
  // disconnect or failed refresh. Never copy a remote post to reader storage.
  function refreshSocial(){
    quotes();
    const widget=document.querySelector('[data-w="comunidade"] .w-body');
    if(widget)widget.innerHTML=window.readerSocial.homeHTML();
  }
  return {radar,theme,rhythm,readings,quotes,refreshSocial,
    filter(value){group=value;offset=0;quotes()},next(){offset++;quotes()}};
})();
