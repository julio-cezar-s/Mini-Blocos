// PARTE 9/9 — Livro de regras, interface e integração final com a atualização dos animais.
// ============================================================================================
// 📖 LIVRO DE REGRAS: você escolhe o que os nômades podem fazer e confirma (botão "📖 Regras" no inventário).
// As escolhas ficam salvas no navegador. Sempre valem, sem opção de desligar: não mexer em blocos perto das suas construções e respeitar a área da aldeia.
// ============================================================================================
const BOOK=[
 ['Trabalho',[['b','tree','🪓 Cortar árvores'],['b','rock','⛏️ Minerar pedra e minérios'],['b','fish','🎣 Pescar'],['b','pump','🧺 Colher abóboras'],['b','fruit','🍎 Colher maçãs das árvores'],['b','craft','🔨 Fabricar na bancada e assar peixe'],['b','ranch','🐑 Cuidar do curral (cerca, trazer e alimentar animais)'],['b','build','🏗️ Construir casas novas e galpões'],['b','bcost','📦 Gastar tábuas do baú ao construir (desligado: obra grátis)'],['b','tools','🛠️ Fabricar ferramentas e me dar quando eu não tiver']]],
 ['Limites',[['c','dist','📏 Distância máxima do trabalho'],['c','treeq','🌳 Árvores por dia (cada lenhador)'],['c','rockq','🪨 Pedras por dia (cada minerador)'],['c','pen','🐾 Animais no curral'],['c','bmax','🏠 Obras novas (máximo)']]],
 ['Animais que o pastor pode pegar',[['k','kinds','']]],
 ['Rotina',[['b','sleep','🛏️ Dormir em casa à noite'],['c','wake','⏰ Acordar às'],['c','bed','🌙 Ir dormir às'],['b','social','🔥 Reunir na fogueira no fim da tarde'],['b','panic','🏃 Fugir dos predadores para a fogueira']]],
 ['Comigo',[['b','gift','🎁 Dar comida de presente'],['b','talk','💬 Conversar quando eu chegar perto']]]];
const KIND_LB=[['pig','🐖'],['cow','🐄'],['sheep','🐑'],['goat','🐐'],['chicken','🐔']];
let bookEl=null,draft=null;
function buildBook(){if(bookEl)return;
  const st=document.createElement('style');st.id='rlv-css';
  st.textContent='#rlv{position:fixed;inset:0;z-index:700;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-family:system-ui,-apple-system,sans-serif}'
   +'#rlb{width:min(94vw,460px);max-height:88vh;display:flex;flex-direction:column;background:#17232d;color:#f4f7fa;border:2px solid #718493;border-radius:12px;box-shadow:0 0 0 3px #000,0 12px 30px #000a}'
   +'#rlb h2{margin:0;padding:12px 14px 2px;font-size:19px;text-align:center}'
   +'#rlb .rsub{padding:0 14px 8px;font-size:12px;color:#d5e0e8;opacity:1;text-align:center}'
   +'#rlbody{overflow:auto;padding:2px 12px;-webkit-overflow-scrolling:touch}'
   +'#rlb .rg{font-weight:700;font-size:12px;margin:10px 0 2px;color:#f0c66b;text-transform:uppercase;letter-spacing:.5px}'
   +'#rlb .rr{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:4px 6px;border-bottom:1px solid #ffffff24;font-size:14px;color:#f4f7fa;cursor:pointer}'
   +'#rlb .rr .rt{flex:1}'
   +'#rlb .rck{width:46px;height:26px;border-radius:13px;background:#b9a57a;position:relative;flex:none;border:2px solid #6b4a1e;box-sizing:border-box;pointer-events:none}'
   +'#rlb .rck::after{content:"";position:absolute;top:1px;left:1px;width:20px;height:20px;border-radius:50%;background:#fff}'
   +'#rlb .rck.on{background:#5fa032}#rlb .rck.on::after{left:21px}'
   +'#rlb .rch{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}'
   +'#rlb .rch b{padding:6px 10px;border-radius:7px;background:#293b49;color:#f4f7fa;border:2px solid #647989;font-size:13px;font-weight:600;cursor:pointer;min-width:34px;text-align:center}'
   +'#rlb .rch b.on{background:#347d42;color:#fff;border-color:#8fd69a}'
   +'#rlb .rnote{font-size:12px;color:#d5e0e8;opacity:1;padding:10px 6px 6px}'
   +'#rlf{display:flex;gap:8px;padding:10px 12px 12px}'
   +'#rlf div{flex:1;text-align:center;padding:11px 6px;border-radius:9px;font-weight:700;cursor:pointer;border:2px solid #718493;font-size:14px;background:#293b49;color:#f4f7fa}'
   +'#rlf #rlok{background:#347d42;color:#fff;border-color:#8fd69a}';
  document.head.appendChild(st);
  bookEl=document.createElement('div');bookEl.id='rlv';
  bookEl.innerHTML='<div id="rlb"><h2>📖 Livro de Regras da Aldeia</h2><div class="rsub">Escolha o que os nômades podem fazer e toque em Confirmar: eles passam a seguir.</div><div id="rlbody"></div>'
    +'<div id="rlf"><div id="rlok">✅ Confirmar</div><div id="rldef">↩ Padrão</div><div id="rlcx">✕ Fechar</div></div></div>';
  document.body.appendChild(bookEl);
  document.getElementById('rlok').onclick=confirmBook;
  document.getElementById('rldef').onclick=()=>{draft=JSON.parse(JSON.stringify(RULES_DEF));renderBook();};
  document.getElementById('rlcx').onclick=closeBook;}
function renderBook(){const body=document.getElementById('rlbody');body.innerHTML='';
  BOOK.forEach(([title,rows])=>{
    const h=document.createElement('div');h.className='rg';h.textContent=title;body.appendChild(h);
    rows.forEach(([type,key,label])=>{
      const row=document.createElement('div');row.className='rr';
      if(type==='k'){row.style.cursor='default';row.style.justifyContent='center';
        const w=document.createElement('div');w.className='rch';
        KIND_LB.forEach(([q,em])=>{const b=document.createElement('b');b.textContent=em;b.className=draft.kinds[q]?'on':'';
          b.onclick=()=>{draft.kinds[q]=draft.kinds[q]?0:1;b.className=draft.kinds[q]?'on':'';};w.appendChild(b);});
        row.appendChild(w);}
      else{const t=document.createElement('span');t.className='rt';t.textContent=label;row.appendChild(t);
        if(type==='b'){const s=document.createElement('div');s.className='rck'+(draft[key]?' on':'');row.appendChild(s);
          row.onclick=()=>{draft[key]=draft[key]?0:1;s.className='rck'+(draft[key]?' on':'');};}
        else{row.style.cursor='default';const w=document.createElement('div');w.className='rch';
          RULE_OPTS[key].forEach(([v,lb])=>{const b=document.createElement('b');b.textContent=lb;b.className=draft[key]===v?'on':'';
            b.onclick=()=>{draft[key]=v;[...w.children].forEach(c=>{c.className='';});b.className='on';};w.appendChild(b);});
          row.appendChild(w);}}
      body.appendChild(row);});});
  const f=document.createElement('div');f.className='rnote';
  f.textContent='🔒 Sempre respeitam: suas construções (não cortam árvores nem mexem em blocos perto delas), a área protegida da aldeia e o baú. Ofício sem permissão fica sem trabalho e só passeia.';
  body.appendChild(f);}
function openBook(){buildBook();draft=JSON.parse(JSON.stringify(RULES));renderBook();bookEl.style.display='flex';}
function closeBook(){if(bookEl)bookEl.style.display='none';}
// aplica na hora: limpa as listas em cache e manda quem está no meio de um trabalho recomeçar a decidir
function applyRules(){for(const k in cache)delete cache[k];
  animals.forEach(a=>{if(a.k==='nomad'&&a.ai&&['goto','work','wander','deposit','ranch'].includes(a.ai.st))setIdle(a);});}
function confirmBook(){mergeRules(draft);try{localStorage.setItem(RULE_KEY,JSON.stringify(RULES));}catch(e){}
  applyRules();closeBook();try{toast('📖 Os nômades leram as regras e vão segui-las');}catch(_){}}
(function(){const bar=document.getElementById('invact');if(!bar||document.getElementById('rulesopen'))return;
  const sib=bar.firstElementChild,b=document.createElement('div');b.id='rulesopen';b.textContent='📖 Regras';
  if(sib){b.className=sib.className;
    try{const cs=getComputedStyle(sib);['padding','backgroundColor','backgroundImage','color','border','borderRadius','font','textAlign','cursor','boxShadow','margin','flex'].forEach(p=>{b.style[p]=cs[p];});}catch(e){}}
  b.onclick=openBook;bar.appendChild(b);})();

// ---------- liga na atualização dos animais ----------
const _updA=updA;
updA=function(a,dt){
  if(a.k!=='nomad'){   // animal puxado pela corda do pastor ou dentro do curral
    if(a.rn||a.pen){try{animalRanch(a,dt);}catch(e){warn(e);}}
    _updA(a,dt);return;}
  if(a.rider){_updA(a,dt);return;}
  let mult=1;
  try{mult=think(a,dt)||1;}catch(e){warn(e);if(a.ai){try{release(a);}catch(_){}a.ai.st='idle';}mult=1;}
  a.tt=Math.max(a.tt||0,.5);            // impede o passeio aleatório dos animais: quem decide é a IA
  if(!(a.flee>0))a.flee=1e-4;          // pula a lógica antiga de "cumprimentar / voltar para a aldeia"
  const s=SPEC.nomad,o=s.v;s.v=o*mult;
  try{_updA(a,dt);}finally{s.v=o;}
  try{pose(a,dt);}catch(e){warn(e);}
};
window.NOMAD_AI={FOOD,CHEST,BENCH,claims,RANCH};

// garante 7 moradores (um para cada ofício, inclusive pastor e construtor): se a aldeia nasceu com menos, chega mais um nômade
(function(){let n=0;animals.forEach(b=>{if(b.k==='nomad')n++;});
  if(n>0&&n<7){const g=mk('nomad');scene.add(g);
    animals.push({k:'nomad',g,x:CX-2.5,y:Y0+1.01,z:CZ,vy:0,th:Math.random()*6.28,tt:Math.random()*3,mv:false,gr:false,bl:0,
      nm:['Rashid','Layla','Jamal','Soraya','Idris'][Math.floor(Math.random()*5)],talkT:0,giftT:0});}})();
})();
