// PARTE 7/9 — Planejamento, custos, validação e execução de casas e galpões.
// 🏗️ CONSTRUTOR: constrói casas novas (cabana de tábuas) e galpões perto da praça, bloco por bloco, gastando tábuas do baú.
// Cada obra é guardada no navegador (se parar no meio, continua depois). Casa pronta vira moradia: entra na lista de casas e a aldeia ganha mais um nômade.
// ============================================================================================
const OBK='miniblocos_obras_'+SEED;
const OBRAS=[],OBAD=[];let obrasInit=false,obraNext=0,obraMsg=0;
function loadObras(){if(noSave)return;
  try{const s=JSON.parse(localStorage.getItem(OBK)||'null');
    if(Array.isArray(s))s.forEach(o=>{if(o&&(o.k==='cabana'||o.k==='galpao')&&[o.x,o.z,o.y,o.fx,o.fz,o.i].every(Number.isInteger)&&inb(o.x-6,o.z-6)&&inb(o.x+6,o.z+6))
      OBRAS.push({k:o.k,x:o.x,z:o.z,y:o.y,fx:o.fx,fz:o.fz,i:o.i,paid:!!o.paid,gl:!!o.gl,done:!!o.done});});}catch(e){}}
function saveObras(){if(noSave)return;try{localStorage.setItem(OBK,JSON.stringify(OBRAS.map(o=>({k:o.k,x:o.x,z:o.z,y:o.y,fx:o.fx,fz:o.fz,i:o.i,paid:o.paid,gl:o.gl,done:o.done}))));}catch(e){}}
// lista de blocos da obra, de baixo para cima: [x,y,z,id]. i = lado, j = profundidade (j=+2 é a parede da porta, virada para a praça)
function obraList(o){const L=[],y0=o.y,lc=(i,j)=>[o.x+o.fx*j-o.fz*i,o.z+o.fz*j+o.fx*i];
  const put=(i,j,dy,id)=>{const p=lc(i,j);L.push([p[0],y0+dy,p[1],id]);};
  if(o.k==='cabana'){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)put(i,j,0,6);                        // piso de tábuas (no lugar da grama)
    for(let y=1;y<=4;y++)for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      if(Math.max(Math.abs(i),Math.abs(j))!==2)continue;
      if(j===2&&i===0&&y<=3)continue;                                                 // porta: 1 de largura por 3 de altura (o nômade tem ~2,9 de altura)
      if(y===2&&j===0&&Math.abs(i)===2){if(o.gl)put(i,j,y,17);continue;}              // janelas: vidro se havia no baú, senão um vão aberto
      put(i,j,y,6);}
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)put(i,j,5,6);                        // telhado em 2 camadas
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)put(i,j,6,6);
  }else{                                                                              // galpão: 4 pilares e telhado
    for(const i of[-2,2])for(const j of[-2,2])for(let y=1;y<=3;y++)put(i,j,y,6);
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)put(i,j,4,6);}
  return L;}
function obraCost(o){const c={};obraList(o).forEach(e=>{c[e[3]]=(c[e[3]]||0)+1;});return c;}
// o terreno 7x7 (e a chegada em frente à porta) está livre e plano? devolve a direção da porta [fx,fz] ou null
// Valida o piso e o espaço livre para as construções do nômade construtor.
// Mantém a tolerância de um bloco apenas no acesso; a área da obra exige nível exato.
function pitOK(x,z,g0){
  if(!inb(x,z))return false;
  const px=x+.5,pz=z+.5;
  if(wet(px,pz)||inHouse(px,pz)||farmAt(px,pz))return false;
  const g=gY(x,z),id=B[idx(x,g,z)];
  if(Math.abs(g-g0)>1||[0,8,4,5,13,40].includes(id)||!solid(x,g,z))return false;
  for(let y=g+1;y<=g+3;y++)if(B[idx(x,y,z)]!==0)return false;
  return true;
}
function obraFits(cx,cz){
  if(!inb(cx-7,cz-7)||!inb(cx+7,cz+7))return null;
  for(const b of OBAD)if(Math.abs(b.x-cx)<6&&Math.abs(b.z-cz)<6)return null;
  for(const h of(VILLAGE.houses||[]))if(Math.abs(h.x-cx-.5)<9&&Math.abs(h.z-cz-.5)<9)return null;   // longe das casas (telhado em beiral incluso)
  for(const o of OBRAS)if(Math.abs(o.x-cx)<8&&Math.abs(o.z-cz)<8)return null;
  const p=RANCH.pen;if(p&&Math.abs(p.x0+PW/2-cx)<10&&Math.abs(p.z0+PD/2-cz)<9)return null;
  const dx=CX-cx-.5,dz=CZ-cz-.5,fx=Math.abs(dx)>Math.abs(dz)?Math.sign(dx):0,fz=fx?0:Math.sign(dz),g0=gY(cx,cz);
  for(let x=cx-3;x<=cx+3;x++)for(let z=cz-3;z<=cz+3;z++){
    if(!pitOK(x,z,g0)||gY(x,z)!==g0||B[idx(x,g0,z)]===34)return null;      // chão plano, sem estrada de cascalho
    for(let y=g0+4;y<=g0+8;y++)if(B[idx(x,y,z)])return null;}
  for(let k=4;k<=5;k++)if(!pitOK(cx+fx*k,cz+fz*k,g0))return null;           // chegada livre em frente à porta
  return[fx,fz];}
function obraSite(){   // do mais perto da praça para o mais longe
  for(let rr=12;rr<=VR+8;rr+=2)for(let k=0;k<24;k++){
    const ang=(k+rr*.37)*TAU2/24,cx=Math.floor(CX+Math.sin(ang)*rr),cz=Math.floor(CZ+Math.cos(ang)*rr),f=obraFits(cx,cz);
    if(f)return{x:cx,z:cz,y:gY(cx,cz),fx:f[0],fz:f[1]};}
  return null;}
// casa pronta vira moradia: os nômades dormem nela e a aldeia ganha mais um morador
function obraHome(o){if(o.k!=='cabana'||o.reg)return;o.reg=true;
  const c={x:o.x+.5,z:o.z+.5};
  HOMES.push({path:[{x:c.x+o.fx*4,z:c.z+o.fz*4},{x:c.x+o.fx*2,z:c.z+o.fz*2},{x:c.x,z:c.z}],c,n:0});
  if(VILLAGE.houses)VILLAGE.houses.push({x:c.x,z:c.z,fx:o.fx,fz:o.fz});
  if(VILLAGE.doors)VILLAGE.doors.push({x:c.x+o.fx*5,z:c.z+o.fz*5});}
function obraRefund(o){if(!RULES.bcost||!o.paid||o.i>0||!chestOK())return;const st=store(),c=obraCost(o);for(const k in c)st[k]=(st[k]||0)+c[k];}
function builderPick(a){
  const now=tnow();if(hour()>16.3)return false;
  if(!obrasInit){obrasInit=true;loadObras();
    OBRAS.forEach(o=>{if(o.done&&o.k==='cabana'&&B[idx(o.x+o.fx*2-o.fz*2,o.y+1,o.z+o.fz*2+o.fx*2)]===6)obraHome(o);});}   // refaz as moradias das casas que já existem
  let o=OBRAS.find(q=>!q.done);
  if(!o){
    if(now<obraNext)return false;obraNext=now+20;
    const done=OBRAS.filter(q=>q.done);if(done.length>=RULES.bmax)return false;
    const nC=done.filter(q=>q.k==='cabana').length,nG=done.length-nC,k=nC<=2*nG+1?'cabana':'galpao';   // a cada 2 casas, 1 galpão
    const st=store(),gl=(st[17]||0)>=2,need=obraCost({k,x:0,z:0,y:0,fx:1,fz:0,gl}),np=need[6]||0;
    if(RULES.bcost&&(!chestOK()||(st[6]||0)<np)){
      if(now-obraMsg>300){obraMsg=now;try{toast('🏗️ '+a.nm+' precisa de '+np+' tábuas no baú para a próxima obra ('+(st[6]||0)+' no baú)');}catch(_){}}
      return false;}
    const s=obraSite();
    if(!s){obraNext=now+90;if(now-obraMsg>300){obraMsg=now;try{toast('🏗️ '+a.nm+' não achou terreno livre e plano perto da praça');}catch(_){}}return false;}
    o={k,x:s.x,z:s.z,y:s.y,fx:s.fx,fz:s.fz,i:0,paid:false,gl,done:false};OBRAS.push(o);}
  if(!o.paid){if(RULES.bcost){const st=store(),c=obraCost(o);for(const q in c)st[q]=Math.max(0,(st[q]||0)-c[q]);}o.paid=true;saveObras();}   // paga o material de uma vez
  const ai=a.ai;ai.st='obra';ai.r={ph:'ogo',o,t:0,kind:'obra'};ai.pp=null;ai.lg=null;ai.sk=0;ai.pd=1e9;ai.pi=undefined;
  return true;}
function obraStep(a,dt){
  const ai=a.ai,r=ai.r,o=r&&r.o;
  if(!o||o.done){ai.r=null;setIdle(a);return;}
  r.t+=dt;r.act=false;
  if(r.t>260){ranchFail(a);return;}
  const cx=o.x+.5,cz=o.z+.5;
  if(r.ph==='ogo'){
    const s=travel(a,cx+o.fx*4,cz+o.fz*4,2.2,WALK);   // vai até em frente à porta
    if(s==='arrived'){r.ph='oput';r.tm=0;r.L=obraList(o);}
    else if(s==='stuck'){o.fails=(o.fails||0)+1;
      if(o.fails>=3&&o.i===0){obraRefund(o);OBAD.push({x:o.x,z:o.z});OBRAS.splice(OBRAS.indexOf(o),1);saveObras();}   // local inalcançável: desiste e escolhe outro
      ranchFail(a);}
    return;}
  a.mv=false;a.gz=false;a.th=Math.atan2(cx-a.x,cz-a.z);r.act=true;r.tm+=dt;
  if(r.tm<.2)return;r.tm=0;
  let placed=false;
  while(o.i<r.L.length&&!placed){const e=r.L[o.i++],cur=B[idx(e[0],e[1],e[2])];
    if(cur===0||(e[1]===o.y&&(cur===1||cur===2||cur===7||cur===9))){putBlock(e[0],e[1],e[2],e[3]);sfx(a,'wood','place');placed=true;}}
  if(o.i>=r.L.length){o.done=true;obraHome(o);saveObras();ai.r=null;
    try{toast('🏗️ '+a.nm+' terminou '+(o.k==='cabana'?'uma casa nova!':'um galpão!'));}catch(_){}
    setIdle(a);return;}
  if(o.i%12===0)saveObras();}

// ---------- IA principal ----------