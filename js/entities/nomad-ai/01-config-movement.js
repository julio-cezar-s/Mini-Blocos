// PARTE 1/9 — Configurações, regras, utilidades e movimento básico dos nômades.
/* MiniBlocos · Nômades inteligentes: cada nômade tem um OFÍCIO e uma rotina.
   🪓 lenhador (derruba árvores) · ⛏️ minerador (pedra e minérios) · 🎣 pescador · 🧺 coletor (maçãs e abóboras) · 🔨 artesão (fabrica na bancada e assa peixe na fogueira)
   🐑 pastor (constrói um CURRAL com cerca e portão perto da aldeia, traz animais amarrados numa corda, solta no curral, alimenta e cuida deles; conserta a cerca se quebrar)
   🏗️ construtor (constrói casas novas e galpões perto da praça, bloco por bloco, gastando tábuas do baú; as casas novas viram moradias e a aldeia cresce)
   O artesão também fabrica FERRAMENTAS (pá, machado, picareta, espada...) com o material do baú e entrega ao jogador que não as tiver.
   Rotina: de dia trabalham e levam o que juntaram para o BAÚ DA ALDEIA (na praça, ao lado da bancada); no fim da tarde se reúnem na fogueira;
   à noite dormem em casa. Fogem dos predadores para a fogueira. Desviam de obstáculos (paredes, água, buracos), pulam degraus de 1 bloco e desistem de alvos inalcançáveis.
   Eles dão ao jogador comida pronta (peixe assado, maçã) e o baú pode ser aberto por você (madeira, tábuas, cercas, pedra, minérios...).
   Carregue DEPOIS de js/entities/nomads.js (e depois do sound.js/leash.js, se usar) e ANTES de js/main.js. No multijogador eles não mexem nos blocos (o pastor fica sem trabalho). */
(function(){
if(typeof VILLAGE==='undefined'||!VILLAGE||!SPEC.nomad)return;

// ---------- ajustes ----------
const WALK=2.1,RUN=3.4;      // multiplicadores da velocidade (1 = o andar lento original)
const VR=VILLAGE.R?VILLAGE.R+4:21;   // raio protegido da vila (blocos): ninguém corta nem minera aqui
const searchR=()=>VR+RULES.dist;           // até que distância da praça procuram trabalho
const CAP={lenhador:20,minerador:16,pescador:6,coletor:8,artesao:0,pastor:0,construtor:0};   // quanto carregam antes de levar ao baú
const CRAFTS=['Tábua','Cerca','Pedra lapidada','Fogueira'];            // receitas (nomes de RECIPES) que o artesão sabe fazer
const QUOTA={get tree(){return RULES.treeq;},get rock(){return RULES.rockq;}};   // por nômade e por dia (ajustável no 📖 Livro de Regras): evita desmatar a região e esburacar as montanhas
const JOBS=['lenhador','minerador','pescador','coletor','artesao','pastor','construtor'];
const ICON={lenhador:'🪓',minerador:'⛏️',pescador:'🎣',coletor:'🧺',artesao:'🔨',pastor:'🐑',construtor:'🏗️'};
const rnd=Math.random,CX=VILLAGE.cx,CZ=VILLAGE.cz,Y0=VILLAGE.y0,TAU2=Math.PI*2;
const online=()=>noSave||(typeof netOn!=='undefined'&&netOn);
const hour=()=>typeof dayT==='number'?(dayT*24)%24:12;
const tnow=()=>performance.now()/1000;
// ---------- 📖 regras do Livro (valores padrão; o que você confirma no livro fica salvo no navegador) ----------
const RULE_KEY='miniblocos_regras_nomades';
const RULES_DEF={tree:1,rock:1,fish:1,pump:1,fruit:1,craft:1,ranch:1,build:1,bcost:1,tools:1,sleep:1,social:1,panic:1,gift:1,talk:1,bmax:4,dist:32,treeq:6,rockq:60,pen:5,wake:6.2,bed:21,kinds:{pig:1,cow:1,sheep:1,goat:1,chicken:1}};
const RULE_OPTS={dist:[[16,'Perto'],[32,'Médio'],[48,'Longe'],[64,'Muito longe']],treeq:[[2,'2'],[4,'4'],[6,'6'],[10,'10'],[20,'20']],rockq:[[24,'24'],[40,'40'],[60,'60'],[100,'100'],[160,'160']],pen:[[1,'1'],[3,'3'],[5,'5'],[8,'8']],bmax:[[2,'2'],[4,'4'],[6,'6'],[10,'10']],wake:[[5.2,'5h'],[6.2,'6h'],[7.2,'7h'],[8.2,'8h']],bed:[[20,'20h'],[21,'21h'],[22,'22h'],[23,'23h']]};
const RULES=JSON.parse(JSON.stringify(RULES_DEF));window.NOMAD_RULES=RULES;   // nomads.js lê RULES.talk (conversas)
function mergeRules(src){if(!src||typeof src!=='object')return;   // copia para RULES só valores válidos
  for(const k in RULES_DEF){
    if(k==='kinds'){if(src.kinds&&typeof src.kinds==='object')for(const q in RULES_DEF.kinds)if(q in src.kinds)RULES.kinds[q]=src.kinds[q]?1:0;}
    else if(RULE_OPTS[k]){if(RULE_OPTS[k].some(o=>o[0]===src[k]))RULES[k]=src[k];}
    else if(k in src)RULES[k]=src[k]?1:0;}}
try{mergeRules(JSON.parse(localStorage.getItem(RULE_KEY)||'null'));}catch(e){}
const phase=()=>{const h=hour(),ev=18;let p=(h>=RULES.wake&&h<ev)?'work':(h>=ev&&h<RULES.bed)?'social':'sleep';
  if(p==='sleep'&&!RULES.sleep)p='work';if(p==='social'&&!RULES.social)p='work';return p;};   // regras desligadas: o nômade segue trabalhando

// ---------- baú, bancada e estoque da aldeia ----------
const cxi=Math.floor(CX),czi=Math.floor(CZ),cy=Y0+1;
const CHEST={x:cxi+3,y:cy,z:czi},BENCH={x:cxi-3,y:cy,z:czi};
const ckey=()=>CHEST.x+','+CHEST.y+','+CHEST.z;
const chestOK=()=>get(CHEST.x,CHEST.y,CHEST.z)===18;
const store=()=>chests[ckey()]||(chests[ckey()]={});
const FOOD={fish:0,cooked:0,apples:0};
(function(){const VK='miniblocos_bau_aldeia_'+SEED;let done=false;
  if(!noSave){try{done=!!localStorage.getItem(VK);}catch(e){}}
  if(!done){
    if(!B[idx(CHEST.x,CHEST.y,CHEST.z)]&&solid(CHEST.x,CHEST.y-1,CHEST.z)){B[idx(CHEST.x,CHEST.y,CHEST.z)]=18;chests[ckey()]={};}
    if(!B[idx(BENCH.x,BENCH.y,BENCH.z)]&&solid(BENCH.x,BENCH.y-1,BENCH.z))B[idx(BENCH.x,BENCH.y,BENCH.z)]=22;
    if(!noSave){try{localStorage.setItem(VK,'1');}catch(e){}}}})();

// ---------- casas (para dormir) ----------
const HOMES=(VILLAGE.houses||VILLAGE.doors.map(d=>{const vx=CX-d.x,vz=CZ-d.z,f=Math.abs(vx)>Math.abs(vz)?[Math.sign(vx),0]:[0,Math.sign(vz)];return{x:d.x-f[0]*5,z:d.z-f[1]*5,fx:f[0],fz:f[1]};})).map(h=>
  ({path:[{x:h.x+h.fx*5,z:h.z+h.fz*5},{x:h.x+h.fx*3,z:h.z+h.fz*3},{x:h.x,z:h.z}],c:{x:h.x,z:h.z},n:0}));   // porta (fora), vão da parede, interior; fx/fz = lado da porta
const inHouse=(x,z)=>HOMES.some(h=>Math.abs(x-h.c.x)<3.9&&Math.abs(z-h.c.z)<3.9);   // dentro de uma casa (paredes incluídas)
// hortas cercadas: também são becos sem saída (cerca em U) — só entram para trabalhar nelas e saem pela abertura
const FARMS=(VILLAGE.farms||[]).filter(f=>f&&f.c&&f.via);
const farmAt=(x,z)=>FARMS.find(f=>Math.abs(x-(f.c[0]+.5))<4.9&&Math.abs(z-(f.c[1]+.5))<3.9);

// ---------- utilidades do mundo ----------
const MANID=new Uint8Array(256);[6,14,15,16,17,18,19,20,21,22,23,36,37,39,41,42,43,44,45,60,61].forEach(i=>MANID[i]=1);
for(let i=24;i<=33;i++)MANID[i]=1;for(let i=51;i<=67;i++)MANID[i]=1;
const inb=(x,z)=>x>=2&&z>=2&&x<W-2&&z<D-2;
const dVil=(x,z)=>Math.hypot(x-CX,z-CZ);
const topY=(x,z)=>{let y=H-1;while(y>0&&!B[idx(x,y,z)])y--;return y;};
function nearMan(x,y,z,r){for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++)for(let dy=-1;dy<=3;dy++)if(MANID[get(x+dx,y+dy,z+dz)])return true;return false;}
function nextToWater(x,y,z){for(const[dx,dy,dz]of[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]])if(get(x+dx,y+dy,z+dz)===8)return true;return false;}
const floorOK=(x,y,z)=>{const t=get(x,y-1,z);return t>0&&t!==8&&t!==60&&(t<62||t>67)&&solid(x,y-1,z);};   // cerca e portão não são chão (ninguém anda em cima deles)
const standOK=(x,y,z)=>get(x,y,z)===0&&get(x,y+1,z)===0&&get(x,y+2,z)===0&&floorOK(x,y,z);
function commit(cells){const cols=new Set();cells.forEach(c=>cols.add(c[0]+','+c[2]));
  cols.forEach(k=>{const[x,z]=k.split(',').map(Number);hm[x*D+z]=topY(x,z);});
  try{rebuildCells(cells);}catch(e){}}
function sfx(a,mat,kind,v){if(typeof SND==='undefined')return;const d=Math.hypot(a.x-P.x,a.z-P.z);if(d>16)return;
  const pan=d>.5?((a.x-P.x)*Math.cos(P.yaw)-(a.z-P.z)*Math.sin(P.yaw))/d:0;SND.blockSnd(mat,kind,pan,(v||1)*Math.pow(1-d/16,1.5));}

// ---------- desvio de obstáculos ----------
function canStep(px,y,pz,r,hh,allowHome){
  if(wet(px,pz)||(!allowHome&&(inHouse(px,pz)||farmAt(px,pz))))return false;   // casas e hortas são becos sem saída
  let yy=y;if(hitB(px,yy,pz,r,hh)){if(hitB(px,yy+1.05,pz,r,hh))return false;yy+=1.05;}   // degrau de 1 bloco: o base pula
  for(let d=0;d<=2;d++)if(solid(Math.floor(px),Math.floor(yy-.15-d),Math.floor(pz)))return true;   // chão a no máximo 2 blocos abaixo
  return false;}
// o caminho numa direção está livre até 'dist' blocos? (amostras de 0,8 em 0,8: o corpo tem ~0,67 de largura e os blocos têm 1, então nenhum bloco passa despercebido entre elas)
// ox,oz: ponto de partida (por padrão, a posição do nômade)
const okIn=a=>{const st=a.ai&&a.ai.st;return st==='home'||st==='exit'||inHouse(a.x,a.z)||!!farmAt(a.x,a.z)||!!(a.ai&&a.ai.tg&&a.ai.tg.farm);};   // pode andar dentro de casa/horta?
function clearDir(a,ang,dist,ox,oz){const r=SPEC.nomad.r/S,hh=SPEC.nomad.hh/S,sx=Math.sin(ang),cz=Math.cos(ang),ok=okIn(a),
    x0=ox===undefined?a.x:ox,z0=oz===undefined?a.z:oz;
  for(let d=ox===undefined?.8:0;d<=dist+.01;d+=.8)if(!canStep(x0+sx*d,a.y,z0+cz*d,r,hh,ok))return false;return true;}
const OFFS=[.3,.6,.9,1.3,1.8,2.4];
// quantos blocos de lado até o caminho direto ficar livre (a ponta do obstáculo): 99 = não há saída por esse lado
function sideScore(a,h0,sg){const px=Math.cos(h0)*sg,pz=-Math.sin(h0)*sg;
  for(let k=1;k<=12;k++){const ox=a.x+px*k,oz=a.z+pz*k;
    if(!canStep(ox,a.y,oz,SPEC.nomad.r/S,SPEC.nomad.hh/S,true))return 99;   // andando de lado bateu em algo: sem saída por esse lado
    if(clearDir(a,h0,3.2,ox,oz))return k;}
  return 99;}
// escolhe a direção: se o caminho direto está livre, vai reto; senão contorna pelo mesmo lado até passar do obstáculo (sem ficar trocando de lado)
function steer(a,h0){
  const ai=a.ai;
  if(clearDir(a,h0,2.4)){
    if(ai.sideT>0&&ai.off){                                   // estava contornando: só volta ao caminho direto depois de 0,8 s livre
      ai.dc=(ai.dc||0)+.12;
      if(ai.dc<.8){const h=h0+ai.off*ai.side;if(clearDir(a,h,1.6))return h;}}
    ai.sideT=0;ai.dc=0;ai.off=0;return h0;}
  ai.dc=0;
  for(const look of[2.4,1.6]){
    const first=sg=>{for(const off of OFFS)if(clearDir(a,h0+off*sg,look))return off;return 99;};
    let sg=ai.side||1;
    if(!(ai.sideT>0)){const kp=sideScore(a,h0,1),kn=sideScore(a,h0,-1);if(kp<99||kn<99)sg=kp<kn?1:kn<kp?-1:sg;}   // sem compromisso: vai pelo lado da ponta mais próxima do obstáculo
    for(const s2 of[sg,-sg]){const off=first(s2);if(off<99){ai.side=s2;ai.off=off;ai.sideT=2.5;return h0+off*s2;}}
  }
  return clearDir(a,h0,1.6)?h0:null;}
// anda até (gx,gz); devolve 'arrived' | 'moving' | 'stuck'
function walk(a,gx,gz,tol,sp,direct){   // direct: segue o ponto em linha reta (a rota já foi verificada pelo planejador)
  const ai=a.ai,dt=ai.dt;ai.sp=sp||WALK;
  const dx=gx-a.x,dz=gz-a.z,d=Math.hypot(dx,dz);
  if(!ai.lg||Math.hypot(gx-ai.lg.x,gz-ai.lg.z)>2){ai.lg={x:gx,z:gz};ai.gt=0;ai.sk=0;ai.cx=a.x;ai.cz=a.z;ai.pt=0;ai.det=0;ai.sideT=0;ai.best=1e9;ai.bt=0;}   // destino novo: zera os contadores
  if(d<tol){a.mv=false;ai.sk=0;ai.lg=null;return'arrived';}
  ai.gt+=dt;if(ai.gt>45){ai.gt=0;ai.lg=null;return'stuck';}                                   // não chegou em 45 s: desiste
  if(d<ai.best-.5){ai.best=d;ai.bt=0;}else{ai.bt+=dt;if(ai.bt>10){ai.bt=0;ai.lg=null;return'stuck';}}   // 10 s sem chegar mais perto (preso num beco): desiste
  ai.pt+=dt;
  if(ai.pt>=2&&ai.gt>3){ai.pt=0;if(Math.hypot(a.x-ai.cx,a.z-ai.cz)<.8){ai.sk++;if(ai.sk<3){ai.det=1.2;ai.detA=(rnd()<.5?1:-1)*(1.3+rnd()*.7);}}else ai.sk=0;ai.cx=a.x;ai.cz=a.z;}   // quase não saiu do lugar em 2 s
  if(ai.sk>=3){ai.sk=0;ai.lg=null;return'stuck';}
  const h0=Math.atan2(dx,dz)+(ai.det>0?ai.detA:0);if(ai.det>0)ai.det-=dt;
  ai.stT=(ai.stT||0)-dt;if(ai.stT<=0){ai.stT=.12;ai.sideT=Math.max(0,(ai.sideT||0)-.12);ai.h=direct?h0:steer(a,h0);}
  if(ai.h===null||ai.h===undefined){ai.bl=(ai.bl||0)+dt;a.mv=false;if(ai.bl>1.2){ai.bl=0;ai.lg=null;return'stuck';}a.th=h0;return'moving';}
  ai.bl=0;a.th=ai.h;a.mv=true;a.gz=false;a.tt=1;
  // o corpo anda na direção em que está virado (gira devagar): se ela está bloqueada, para e gira; se há obstáculo mais à frente, reduz a velocidade
  if(!direct){if(!clearDir(a,a.rot,1.6)){a.mv=false;}else if(!clearDir(a,a.rot,2.4))ai.sp*=.55;}   // (na rota planejada não precisa: ela já foi verificada)
  return'moving';}