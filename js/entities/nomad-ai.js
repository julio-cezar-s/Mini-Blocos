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
// ---------- planejador de caminhos (A*) ----------
// altura de pé em (x,z) vindo de y (degrau de 1 para cima, até 2 para baixo); null = não dá para ficar ali
function cellY(x,z,y,ok){
  if(wet(x+.5,z+.5)||(!ok&&(inHouse(x+.5,z+.5)||farmAt(x+.5,z+.5))))return null;
  for(const d of[0,1,-1])if(standOK(x,y+d,z))return y+d;   // degrau de 1 para cima ou para baixo (simétrico: nunca planeja uma descida sem volta)
  return null;}
function findPath(a,gx,gz,ok){
  const sx=Math.floor(a.x),sz=Math.floor(a.z),tx=Math.floor(gx),tz=Math.floor(gz),M=14;
  const minx=Math.max(2,Math.min(sx,tx)-M),maxx=Math.min(W-3,Math.max(sx,tx)+M),minz=Math.max(2,Math.min(sz,tz)-M),maxz=Math.min(D-3,Math.max(sz,tz)+M);
  const bw=maxx-minx+1,bh=maxz-minz+1,N=bw*bh;if(N>44000||bw<1||bh<1)return null;   // longe demais
  const G=new Float32Array(N).fill(1e9),Pr=new Int32Array(N).fill(-1),Yv=new Int16Array(N),St=new Uint8Array(N),ci=(x,z)=>(x-minx)+(z-minz)*bw;
  // heap binário [f,idx]
  const hf=[],hi=[];
  const push=(f,i)=>{let k=hf.length;hf.push(f);hi.push(i);while(k>0){const p=(k-1)>>1;if(hf[p]<=f)break;hf[k]=hf[p];hi[k]=hi[p];k=p;}hf[k]=f;hi[k]=i;};
  const pop=()=>{const top=hi[0],lf=hf.pop(),li=hi.pop();const n=hf.length;if(n>0){let k=0;while(true){let c=2*k+1;if(c>=n)break;if(c+1<n&&hf[c+1]<hf[c])c++;if(hf[c]>=lf)break;hf[k]=hf[c];hi[k]=hi[c];k=c;}hf[k]=lf;hi[k]=li;}return top;};
  const hh=(x,z)=>{const dx=Math.abs(x-tx),dz=Math.abs(z-tz);return Math.max(dx,dz)+.41*Math.min(dx,dz);};
  const s0=ci(sx,sz);G[s0]=0;Yv[s0]=Math.floor(a.y);push(hh(sx,sz),s0);
  const DIRS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  let goal=-1,best=-1,bestH=1e9,exp=0;
  while(hf.length&&exp<7000){
    const cur=pop();if(St[cur]===2)continue;St[cur]=2;exp++;
    const cx=minx+(cur%bw),cz=minz+Math.floor(cur/bw),cy_=Yv[cur];
    const dh=hh(cx,cz);if(dh<bestH){bestH=dh;best=cur;}
    if(cx===tx&&cz===tz){goal=cur;break;}
    for(const[dx,dz]of DIRS){
      const nx=cx+dx,nz=cz+dz;if(nx<minx||nx>maxx||nz<minz||nz>maxz)continue;
      const ni=ci(nx,nz);if(St[ni]===2)continue;
      const ny=cellY(nx,nz,cy_,ok);if(ny===null)continue;
      if(ny>cy_&&get(cx,cy_+3,cz)!==0)continue;   // sem espaço para pular o degrau
      if(dx&&dz){if(cellY(cx+dx,cz,cy_,ok)===null||cellY(cx,cz+dz,cy_,ok)===null)continue;}   // não corta quina
      let cost=(dx&&dz?1.41:1)+(ny!==cy_?.6:0);
      for(const[ax,az]of[[1,0],[-1,0],[0,1],[0,-1]])if(solid(nx+ax,ny,nz+az)||solid(nx+ax,ny+1,nz+az))cost+=2;   // prefere longe de paredes (o corpo mal cabe colado nelas)
      for(const[ax,az]of[[1,1],[1,-1],[-1,1],[-1,-1]])if(solid(nx+ax,ny,nz+az)||solid(nx+ax,ny+1,nz+az))cost+=.6;
      const g=G[cur]+cost;if(g<G[ni]){G[ni]=g;Pr[ni]=cur;Yv[ni]=ny;St[ni]=1;push(g+hh(nx,nz),ni);}}}
  let end=goal;if(end<0)return null;
  const path=[];for(let i=end;i>=0;i=Pr[i])path.push({x:minx+(i%bw)+.5,z:minz+Math.floor(i/bw)+.5,y:Yv[i]});
  path.reverse();return path;}
function segClear(p,q,ok){const dx=q.x-p.x,dz=q.z-p.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.5)),r=SPEC.nomad.r/S+.1,hh=SPEC.nomad.hh/S,y=Math.min(p.y,q.y)+.01;   // folga pequena: o atalho tem que caber também em aberturas de 1 bloco
  for(let k=1;k<n;k++)if(!canStep(p.x+dx*k/n,y,p.z+dz*k/n,r,hh,ok))return false;return true;}
function smooth(path,ok){const out=[];let i=0;while(i<path.length-1){let j=Math.min(path.length-1,i+12);while(j>i+1&&!segClear(path[i],path[j],ok))j--;out.push(path[j]);i=j;}return out;}
// anda até (gx,gz) seguindo uma rota planejada; devolve 'arrived' | 'moving' | 'stuck'
function travel(a,gx,gz,tol,sp){
  const ai=a.ai,dt=ai.dt;let pp=ai.pp;
  const plan=()=>{const ok=okIn(a),path=findPath(a,gx,gz,ok);if(!path)return null;
    const wp=smooth(path,ok).filter(w=>Math.hypot(w.x-a.x,w.z-a.z)>1.2);wp.push({x:gx,z:gz,y:path[path.length-1].y});return wp;};
  if(!pp||Math.hypot(gx-pp.gx,gz-pp.gz)>2){const wp=plan();if(!wp){ai.pp=null;ai.lg=null;return'stuck';}pp=ai.pp={gx,gz,wp,i:0,t:0,rp:0};}
  pp.t+=dt;if(pp.t>80){ai.pp=null;ai.lg=null;return'stuck';}
  const last=pp.i>=pp.wp.length-1,w=pp.wp[pp.i],r=walk(a,w.x,w.z,last?tol:.8,sp,true);
  if(r==='arrived'){if(last){ai.pp=null;return'arrived';}pp.i++;return'moving';}
  if(r==='stuck'){if(pp.rp<2){const wp=plan();if(wp){pp.rp++;pp.wp=wp;pp.i=0;ai.lg=null;return'moving';}}ai.pp=null;ai.lg=null;return'stuck';}
  return'moving';}
function follow(a,path,tol){const ai=a.ai;if(ai.pi===undefined)ai.pi=0;
  const p=path[Math.min(ai.pi,path.length-1)],r=travel(a,p.x,p.z,ai.pi>=path.length-1?tol:1.1,WALK);
  if(r==='arrived'&&ai.pi<path.length-1){ai.pi++;return'moving';}if(r==='arrived'&&ai.pi>=path.length-1)return'arrived';return r;}

// ---------- reservas de alvos ----------
const claims=new Map(),bad=new Map();
const isBad=k=>(bad.get(k)||0)>tnow();
const markBad=(k,s)=>bad.set(k,tnow()+(s||90));
function release(a){const t=a.ai&&a.ai.tg;if(t&&claims.get(t.key)===a)claims.delete(t.key);if(a.ai)a.ai.tg=null;if(a.ai&&a.ai.r)ranchAbort(a);}   // ranchAbort: larga o animal que estava puxando e fecha o portão
const free=(k,a)=>(!claims.has(k)||claims.get(k)===a)&&!isBad(k);
const fruitCd=new Map();

// ---------- procura de alvos ----------
function scanArea(fn){const R=searchR(),x0=Math.max(2,Math.floor(CX-R)),x1=Math.min(W-3,Math.floor(CX+R)),z0=Math.max(2,Math.floor(CZ-R)),z1=Math.min(D-3,Math.floor(CZ+R));
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const dv=dVil(x+.5,z+.5);if(dv<VR||dv>R)continue;fn(x,z);}}
// listas em cache (refeitas a cada 8 s e compartilhadas por todos os nômades): evita varrer o mapa a cada busca
const cache={};
function cached(kind,build){const c=cache[kind];if(c&&tnow()-c.t<8)return c.list;const list=build();cache[kind]={t:tnow(),list};return list;}
function treeAt(x,z){let y=topY(x,z);while(y>0&&B[idx(x,y,z)]===5)y--;if(B[idx(x,y,z)]!==4)return null;
  let by=y;while(by>1&&B[idx(x,by-1,z)]===4)by--;const g=B[idx(x,by-1,z)];if(g!==1&&g!==2)return null;   // árvore natural: tronco em grama/terra
  let lv=0;for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++)for(let dy=0;dy<=3;dy++)if(get(x+dx,y+dy,z+dz)===5)lv++;
  if(lv<4||nearMan(x,by,z,3))return null;return{by,top:y};}
function standNear(bx,by,bz,a,reach){reach=reach||1;let best=null,bd=1e9;   // reach 1: só os 4 lados; reach 2: também diagonais e 2 blocos de distância (copa baixa de árvore)
  for(let dx=-reach;dx<=reach;dx++)for(let dz=-reach;dz<=reach;dz++){if(!dx&&!dz)continue;if(reach===1&&dx&&dz)continue;
    const sx=bx+dx,sz=bz+dz;if(!standOK(sx,by,sz))continue;const d=(sx+.5-a.x)**2+(sz+.5-a.z)**2+6*(dx*dx+dz*dz);if(d<bd){bd=d;best={x:sx+.5,z:sz+.5,y:by};}}
  return best;}
const treeCols=()=>cached('tree',()=>{const L=[];scanArea((x,z)=>{const t=treeAt(x,z);if(t)L.push({x,z,by:t.by,top:t.top});});return L;});
const rockCells=()=>cached('rock',()=>{const L=[];
  scanArea((x,z)=>{const t=topY(x,z);for(let y=t;y>=Math.max(2,t-8);y--){const id=B[idx(x,y,z)],ore=id===10||id===11||id===12||id===46;if(!ore&&!(id===3&&y>=t-3))continue;
    if(y<WL+2)continue;if(B[idx(x+1,y,z)]&&B[idx(x-1,y,z)]&&B[idx(x,y,z+1)]&&B[idx(x,y,z-1)])continue;   // enterrada: ninguém alcança
    if(nextToWater(x,y,z)||nearMan(x,y,z,2))continue;L.push({x,y,z,id,ore});}});return L;});
const shoreCells=()=>cached('shore',()=>{const L=[];
  scanArea((x,z)=>{const ws=topY(x,z);if(B[idx(x,ws,z)]!==8||B[idx(x,ws-1,z)]!==8)return;
    for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1]]){const sx=x+dx,sz=z+dz;if(!inb(sx,sz))continue;const g=topY(sx,sz);if(B[idx(sx,g,sz)]===8||g<ws-1||g>ws+1)continue;if(!standOK(sx,g+1,sz))continue;L.push({sx,sz,g,wx:x,wz:z});}});return L;});
const pumpkinCells=()=>cached('pump',()=>{const L=[];scanArea((x,z)=>{const t=topY(x,z);if(B[idx(x,t,z)]===40&&!nearMan(x,t,z,2))L.push({x,y:t,z});});return L;});
// hortas da vila (renováveis): as abóboras colhidas são replantadas depois de um tempo
const FARM=[],regrow=[];
(VILLAGE.farms||[]).forEach(f=>{if(f&&f.cells)f.cells.forEach(c=>FARM.push({x:c[0],y:c[1],z:c[2],via:f.via,c:f.c}));});
let lastFarm=0;
function tickFarm(){const n=tnow();if(n-lastFarm<2)return;lastFarm=n;if(!regrow.length||online())return;
  for(let i=regrow.length-1;i>=0;i--){const g=regrow[i];if(g.t>n)continue;
    if(animals.some(b=>Math.abs(b.x-g.x-.5)<1.2&&Math.abs(b.z-g.z-.5)<1.2&&Math.abs(b.y-g.y)<3))continue;   // tem alguém em cima: espera
    const fz=farmAt(g.x+.5,g.z+.5);if(fz&&animals.some(b=>b.k==='nomad'&&farmAt(b.x,b.z)===fz))continue;   // tem nômade dentro da horta: não replanta (as abóboras fechariam a saída dele)
    regrow.splice(i,1);if(get(g.x,g.y,g.z)===0&&solid(g.x,g.y-1,g.z)){B[idx(g.x,g.y,g.z)]=40;commit([[g.x,g.y,g.z]]);}}}
function findTree(a,fruit){let best=null,bd=1e9;
  for(const c of treeCols()){const key=(fruit?'a':'t')+c.x+','+c.z;if(!free(key,a))continue;if(fruit&&(fruitCd.get(key)||0)>tnow())continue;
    const d=(c.x-a.x)**2+(c.z-a.z)**2;if(d>=bd||B[idx(c.x,c.by,c.z)]!==4)continue;
    const st=standNear(c.x,c.by,c.z,a,2);if(!st)continue;bd=d;best={kind:fruit?'fruit':'tree',key,bx:c.x,bz:c.z,by:c.by,top:c.top,x:c.x+.5,z:c.z+.5,stand:st};}
  return best;}
function findRock(a){let best=null,bd=1e9;
  for(const c of rockCells()){if(B[idx(c.x,c.y,c.z)]!==c.id)continue;const key='r'+c.x+','+c.y+','+c.z;if(!free(key,a))continue;
    const d=((c.x-a.x)**2+(c.z-a.z)**2+(c.y-a.y)**2)*(c.ore?.3:1);if(d>=bd)continue;
    const st=standNear(c.x,c.y,c.z,a);if(!st)continue;bd=d;best={kind:'rock',key,bx:c.x,by:c.y,bz:c.z,id:c.id,x:c.x+.5,z:c.z+.5,stand:st};}
  return best;}
function findShore(a){let best=null,bd=1e9;
  for(const c of shoreCells()){const key='f'+c.sx+','+c.sz;if(!free(key,a))continue;const d=(c.sx+.5-a.x)**2+(c.sz+.5-a.z)**2;if(d>=bd)continue;
    if(!standOK(c.sx,c.g+1,c.sz))continue;bd=d;best={kind:'fish',key,x:c.wx+.5,z:c.wz+.5,stand:{x:c.sx+.5,z:c.sz+.5,y:c.g+1}};}
  return best;}
function findPumpkin(a){let best=null,bd=1e9;
  for(const f of FARM){if(B[idx(f.x,f.y,f.z)]!==40)continue;const key='p'+f.x+','+f.y+','+f.z;if(!free(key,a))continue;
    const d=(f.x-a.x)**2+(f.z-a.z)**2;if(d>=bd)continue;const st=standNear(f.x,f.y,f.z,a);if(!st)continue;
    bd=d;best={kind:'pumpkin',key,bx:f.x,by:f.y,bz:f.z,x:f.x+.5,z:f.z+.5,stand:st,via:f.via,fc:f.c,farm:true};}
  if(best)return best;   // a horta da vila vem primeiro (renovável)
  for(const c of pumpkinCells()){if(B[idx(c.x,c.y,c.z)]!==40)continue;const key='p'+c.x+','+c.y+','+c.z;if(!free(key,a))continue;
    const d=(c.x-a.x)**2+(c.z-a.z)**2;if(d>=bd)continue;const st=standNear(c.x,c.y,c.z,a);if(!st)continue;bd=d;best={kind:'pumpkin',key,bx:c.x,by:c.y,bz:c.z,x:c.x+.5,z:c.z+.5,stand:st};}
  return best;}

// ---------- trabalhos: duração e efeito ----------
const DUR={tree:2.6,rock:1.6,fish:7,fruit:2,pumpkin:1.2};
const gain=(a,id,n)=>{const c=a.ai.carry;c[id]=(c[id]||0)+n;};
const carried=a=>{let n=0;for(const k in a.ai.carry)n+=a.ai.carry[k];return n;};
const matOf=id=>typeof SND!=='undefined'?SND.mat(id):'stone';
function finish(a,tg){
  const ai=a.ai;if(tg.kind==='tree'||tg.kind==='rock')ai.q++;
  if(tg.kind==='tree'){const cells=[];let wood=0;
    for(let y=tg.by;y<H&&B[idx(tg.bx,y,tg.bz)]===4;y++){B[idx(tg.bx,y,tg.bz)]=0;cells.push([tg.bx,y,tg.bz]);wood++;}
    let lv=0;const top=tg.by+wood-1;
    for(let dx=-3;dx<=3;dx++)for(let dz=-3;dz<=3;dz++)for(let dy=-3;dy<=3;dy++){const x=tg.bx+dx,y=top+dy,z=tg.bz+dz;if(inb(x,z)&&get(x,y,z)===5){B[idx(x,y,z)]=0;cells.push([x,y,z]);lv++;}}
    commit(cells);gain(a,4,wood);if(lv>=10)gain(a,'ap',Math.floor(lv/25));sfx(a,'wood','break');markBad(tg.key,600);}
  else if(tg.kind==='rock'){if(B[idx(tg.bx,tg.by,tg.bz)]===tg.id){B[idx(tg.bx,tg.by,tg.bz)]=0;commit([[tg.bx,tg.by,tg.bz]]);gain(a,tg.id,1);sfx(a,matOf(tg.id),'break');}}
  else if(tg.kind==='fish'){if(rnd()<.62){gain(a,'f',1);}}
  else if(tg.kind==='fruit'){gain(a,'ap',1+(rnd()<.4?1:0));fruitCd.set(tg.key,tnow()+240);}
  else if(tg.kind==='pumpkin'){ai.farmT=0;if(B[idx(tg.bx,tg.by,tg.bz)]===40){B[idx(tg.bx,tg.by,tg.bz)]=0;commit([[tg.bx,tg.by,tg.bz]]);gain(a,40,1);if(tg.farm)regrow.push({x:tg.bx,y:tg.by,z:tg.bz,t:tnow()+150+rnd()*60});}}
}
const valid=tg=>tg.kind==='tree'?B[idx(tg.bx,tg.by,tg.bz)]===4:tg.kind==='rock'?B[idx(tg.bx,tg.by,tg.bz)]===tg.id:tg.kind==='pumpkin'?B[idx(tg.bx,tg.by,tg.bz)]===40:true;
function tick(a,tg){   // som e pancadas durante o trabalho
  const ai=a.ai;ai.hit=(ai.hit||0)-ai.dt;if(ai.hit>0)return;
  if(tg.kind==='tree'){ai.hit=.6;sfx(a,'wood','dig');}else if(tg.kind==='rock'){ai.hit=.55;sfx(a,matOf(tg.id),'dig');}
  else if(tg.kind==='pumpkin'||tg.kind==='fruit'){ai.hit=.7;sfx(a,'leaf','dig',.6);}
  else if(tg.kind==='fish'&&rnd()<.15){ai.hit=1.2;if(typeof SND!=='undefined')sfx(a,'water','step',1.6);}}

// ---------- depósito ----------
function deposit(a){const c=a.ai.carry,st=store();
  if(chestOK()){for(const k in c){if(k==='f')FOOD.fish+=c[k];else if(k==='ap')FOOD.apples+=c[k];else st[k]=(st[k]||0)+c[k];}a.ai.carry={};sfx(a,'wood','place');}}

// ---------- IA ----------
let warned=false;
function warn(e){console.error('[nomad-ai]',e);if(warned)return;warned=true;try{toast('⚠️ Erro na IA dos nômades: '+(e&&e.message?e.message:e));}catch(_){}}
let announced=false;
function newAI(a){if(!announced){announced=true;try{toast('🧕 IA dos nômades ligada');}catch(_){}}
  const cnt={};animals.forEach(n=>{if(n.k==='nomad'&&n.ai)cnt[n.ai.job]=(cnt[n.ai.job]||0)+1;});
  let job=JOBS[0],mn=1e9;JOBS.forEach(j=>{if((cnt[j]||0)<mn){mn=cnt[j]||0;job=j;}});
  let hm_=HOMES[0],hn=1e9;HOMES.forEach(h=>{if(h.n<hn){hn=h.n;hm_=h;}});hm_.n++;
  const ai={job,home:hm_,q:0,st:'idle',t:0,dt:.016,carry:{},tg:null,wt:0,cool:rnd()*2,seat:null,sp:WALK,side:rnd()<.5?1:-1,safeT:0};
  a.ai=ai;addLabel(a);addTool(a);return ai;}
const lblTex={};
function lbl(job){if(!lblTex[job]){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.font='44px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(ICON[job],32,36);lblTex[job]=new THREE.CanvasTexture(c);}return lblTex[job];}
function addLabel(a){const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:lbl(a.ai.job),transparent:true,depthTest:false}));sp.scale.set(.55,.55,1);sp.position.set(0,a.g.userData.hy+.95,0);sp.renderOrder=10;sp.visible=false;a.g.add(sp);a.ai.lb=sp;}
function addTool(a){const arm=a.g.userData.legs[3];if(!arm)return;const g=new THREE.Group(),w='#7a5a32',m='#9aa0a6';
  switch(a.ai.job){
    case'lenhador':g.add(bx(.05,.45,.05,w,0,-.8,.04));g.add(bx(.05,.16,.22,m,0,-1.02,.13));break;
    case'minerador':g.add(bx(.05,.45,.05,w,0,-.8,.04));g.add(bx(.05,.08,.42,m,0,-1.02,.04));break;
    case'pescador':g.add(bx(.03,.03,.85,w,0,-.6,.45));break;
    case'coletor':g.add(bx(.24,.14,.24,'#b88a4a',0,-.66,.14));g.add(bx(.2,.04,.2,'#c0392b',0,-.6,.14));break;
    case'pastor':g.add(bx(.05,1.1,.05,w,0,-.6,.05));g.add(bx(.14,.05,.05,w,.05,-.05,.05));g.add(bx(.05,.12,.05,w,.1,-.1,.05));break;   // cajado com gancho
    default:g.add(bx(.05,.4,.05,w,0,-.78,.04));g.add(bx(.2,.1,.12,m,0,-.98,.04));}
  arm.add(g);a.ai.arm=arm;}
function pose(a,dt){const ai=a.ai;if(!ai)return;
  if(ai.lb){const d=Math.hypot(a.x-P.x,a.z-P.z);ai.lb.visible=d<14;}
  if(!ai.arm)return;const t=performance.now()/1000;
  if(ai.st==='work'){const j=ai.job;
    if(j==='pescador')ai.arm.rotation.x=-1.0+Math.sin(t*1.5)*.06;
    else if(j==='coletor')ai.arm.rotation.x=-.7+Math.sin(t*5)*.35;
    else ai.arm.rotation.x=-.5-(.5+.5*Math.sin(t*9))*1.2;}
  else if((ai.st==='ranch'||ai.st==='obra')&&ai.r&&ai.r.act)ai.arm.rotation.x=-.6+Math.sin(t*5)*.35;
  updRope(a);}

function danger(a){for(const b of animals){const s=SPEC[b.k];if(!s||!s.pred)continue;if(Math.abs(b.y-a.y)<8&&Math.hypot(b.x-a.x,b.z-a.z)<13)return true;}return false;}
function setIdle(a){const ai=a.ai;if(RANCH.lampOwner===a)RANCH.lampOwner=null;release(a);ai.st='idle';ai.cool=.3+rnd()*.7;ai.pi=undefined;ai.pd=1e9;ai.sk=0;ai.wt=0;ai.vi=0;ai.pp=null;ai.lg=null;}
// ponto de passeio válido: chão livre (sem árvore, pedra, parede ou água) — tenta várias vezes
function spotOK(x,z){const xi=Math.floor(x),zi=Math.floor(z);if(!inb(xi,zi)||wet(x,z))return false;const y=topY(xi,zi)+1;return standOK(xi,y,zi)&&standOK(Math.floor(x+.5),y,zi)&&standOK(Math.floor(x-.5),y,zi)&&standOK(xi,y,Math.floor(z+.5))&&standOK(xi,y,Math.floor(z-.5));}
function wander(a,R0,R1){let p=null;for(let i=0;i<10;i++){const ang=rnd()*TAU2,r=R0+rnd()*(R1-R0);p={x:CX+Math.sin(ang)*r,z:CZ+Math.cos(ang)*r};if(spotOK(p.x,p.z))return p;}return{x:CX+(rnd()-.5)*4,z:CZ+3+rnd()*2};}

// ============================================================================================
// 🐑 PASTOR: constrói o curral (cerca + portão + cocho), traz animais amarrados numa corda e cuida deles
// Curral de 9x7 blocos (cerca incluída; interior 7x5) com o portão virado para a aldeia. O local é escolhido uma vez (perto da praça,
// em terreno plano e livre, longe das casas) e guardado no navegador. Se a cerca for quebrada, o pastor conserta.
// ============================================================================================
const PW=9,PD=7,RCAP=5,RKINDS=['pig','cow','sheep','goat','chicken'];   // até 5 animais por curral
const PK='miniblocos_curral_'+SEED;
const RANCH={pen:null,init:false,nextSite:0,nextFetch:0,fails:0,bad:[],lampOwner:null};
const gY=(x,z)=>{let y=H-1;while(y>0){const t=B[idx(x,y,z)];if(t&&t!==60&&(t<62||t>67))break;y--;}return y;};   // chão (ignora cerca e portão)
const redraw=(x,y,z)=>{try{buildAt(x,y,z);}catch(e){try{rebuildCells([[x,y,z]]);}catch(_){}}};
function putBlock(x,y,z,id){B[idx(x,y,z)]=id;redraw(x,y,z);}
const inPen=(p,x,z,m)=>{m=m||0;return x>=p.x0+1-m&&x<p.x0+PW-1+m&&z>=p.z0+1-m&&z<p.z0+PD-1+m;};   // dentro do interior do curral
const penAnimals=p=>animals.filter(b=>b.pen===p&&b.k!=='nomad');
const gateBusy=(p,self)=>animals.some(b=>b!==self&&Math.hypot(b.x-p.G.x,b.z-p.G.z)<1.2&&Math.abs(b.y-p.gy)<2.5);

function makePen(x0,z0,side){   // side -1: portão no lado de z menor; 1: no lado de z maior
  const gx=x0+4,gz=side<0?z0:z0+PD-1,din=-side,ring=[],c=(x,z)=>({x:x+.5,z:z+.5});
  for(let x=x0;x<x0+PW;x++)for(let z=z0;z<z0+PD;z++){
    if(x>x0&&x<x0+PW-1&&z>z0&&z<z0+PD-1)continue;   // interior
    if(x===gx&&z===gz)continue;                      // portão
    ring.push({x,z,y:gY(x,z)+1});}
  const fz=gz+din*5;
  return{x0,z0,side,din,gx,gz,gy:gY(gx,gz)+1,ring,fx:gx,fz,fy:gY(gx,fz)+1,troughVersion:2,terrainVersion:0,terrainPlan:null,lampVersion:0,open:false,built:false,nextFeed:0,skip:new Set(),
    O2:c(gx,gz-din*4),O1:c(gx,gz-din*2),G:c(gx,gz),I1:c(gx,gz+din),I2:c(gx,gz+din*3),FS:c(gx,gz+din*4),CT:c(x0+4,z0+3)};}
function savePen(p){if(noSave)return false;try{const raw=JSON.stringify({x0:p.x0,z0:p.z0,side:p.side,troughVersion:p.troughVersion||2,terrainVersion:p.terrainVersion===1?1:0,lampVersion:p.lampVersion===1?1:0});localStorage.setItem(PK,raw);return localStorage.getItem(PK)===raw;}catch(e){return false;}}
function clearPen(){if(noSave)return;try{localStorage.removeItem(PK);}catch(e){}}
function loadPen(){if(noSave)return null;
  try{const s=JSON.parse(localStorage.getItem(PK)||'null');
    if(s&&s.terrainVersion===1&&Number.isInteger(s.x0)&&Number.isInteger(s.z0)&&(s.side===1||s.side===-1)&&inb(s.x0-3,s.z0-6)&&inb(s.x0+PW+3,s.z0+PD+6)){const p=makePen(s.x0,s.z0,s.side);p.troughVersion=Number.isInteger(s.troughVersion)?s.troughVersion:1;p.terrainVersion=1;p.lampVersion=s.lampVersion===1?1:0;return p;}}catch(e){}
  return null;}
// Somente cubos inteiros podem ser usados como piso. Rampas, escadas, lajes,
// folhas, cercas, portas, água e blocos funcionais ficam fora da lista.
const PEN_FULL=new Set([1,2,3,4,6,7,9,10,11,12,17,19,34,35,36,37,38,39,41,42,43,44,45,46,47,48,49,50]);
const PEN_FILL_IDS=[2,1,3,6,4,7,9,34,35,36,37,38,39,41,42,43,44,45,47,48,49,50,10,11,12,46,17,19];
// Planeja a área inteira (curral + margem + saída) sem tocar no mundo.
// A impressão digital precisa confirmar que cada coluna continua natural e intacta.
function planPenTerrain(x0,z0,side){
  const origin=typeof window!=='undefined'&&window.MBWorldOrigin;
  if(noSave||!origin||typeof origin.isNatural!=='function'||!chestOK())return null;
  const gx=x0+4,gz=side<0?z0:z0+PD-1,coords=new Map();
  let prevPathY=null;for(let k=0;k<=4;k++){const py=gY(gx,gz+side*k);if(prevPathY!==null&&Math.abs(py-prevPathY)>1)return null;prevPathY=py;}
  for(let x=x0-3;x<=x0+PW+2;x++)for(let z=z0-3;z<=z0+PD+2;z++)if(!inb(x,z)||!origin.isNatural(x,z))return null;
  for(let x=x0-1;x<=x0+PW;x++)for(let z=z0-1;z<=z0+PD;z++)coords.set(x+','+z,[x,z]);
  for(let k=2;k<=4;k++){const z=gz+side*k;coords.set(gx+','+z,[gx,z]);}
  const cells=[],heights=[];
  for(const[x,z]of coords.values()){
    if(!inb(x,z)||!origin.isNatural(x,z)||wet(x+.5,z+.5)||inHouse(x+.5,z+.5)||farmAt(x+.5,z+.5))return null;
    const g=gY(x,z),top=B[idx(x,g,z)];
    if(g<=1||g>=H-5||!PEN_FULL.has(top)||top===4||!solid(x,g,z)||nearMan(x,g+1,z,2))return null;
    for(let y=g+1;y<=g+3;y++)if(B[idx(x,y,z)]!==0)return null;
    heights.push(g);cells.push({x,z,g,top,delta:0});
  }
  heights.sort((a,b)=>a-b);
  if(!heights.length||heights[heights.length-1]-heights[0]>6)return null;
  const mean=heights.reduce((sum,h)=>sum+h,0)/heights.length;
  const highCount=heights.filter(h=>h>mean).length,lowCount=heights.filter(h=>h<mean).length;
  const target=lowCount>highCount?heights[heights.length-1]:heights[0];
  if(target<2||target>H-5)return null;
  let fillCount=0,cutCount=0;
  for(const c of cells){
    c.delta=target-c.g;
    if(c.delta>0)fillCount+=c.delta;
    else if(c.delta<0){
      cutCount-=c.delta;
      for(let y=target;y<c.g;y++)if(!ALL.includes(B[idx(c.x,y,c.z)]))return null;
    }
  }
  const st=store(),fillBlocks=[];
  for(const id of PEN_FILL_IDS){
    const available=Math.max(0,Math.floor(Number(st[id])||0));
    for(let n=0;n<available&&fillBlocks.length<fillCount;n++)fillBlocks.push(id);
    if(fillBlocks.length===fillCount)break;
  }
  if(fillBlocks.length<fillCount)return null;
  return{target,cells,fillBlocks,fillCount,cutCount};
}
// Aplica o plano como uma transação: ou nivela toda a área, ou restaura blocos e estoque.
function applyPenTerrain(p){
  const plan=p&&p.terrainPlan,origin=typeof window!=='undefined'&&window.MBWorldOrigin;
  if(!plan||!origin||!chestOK())return false;
  for(const c of plan.cells){
    if(!origin.isNatural(c.x,c.z)||gY(c.x,c.z)!==c.g||B[idx(c.x,c.g,c.z)]!==c.top)return false;
    for(let y=c.g+1;y<=c.g+3;y++)if(B[idx(c.x,y,c.z)]!==0)return false;
  }
  let oldPenRaw=null;try{oldPenRaw=localStorage.getItem(PK);}catch(e){return false;}
  const st=store(),stockBefore={...st},blockBefore=[],hmBefore=[],changed=[],seen=new Set();
  const write=(x,y,z,id)=>{const i=idx(x,y,z);if(!seen.has(i)){seen.add(i);blockBefore.push([i,B[i]]);}B[i]=id;changed.push([x,y,z]);};
  try{
    let fi=0;
    for(const c of plan.cells){
      if(c.delta>0){
        for(let y=c.g+1;y<=plan.target;y++){
          const id=plan.fillBlocks[fi++];if(!PEN_FULL.has(id)||(st[id]||0)<1)throw new Error('material de aterro indisponível');
          st[id]--;write(c.x,y,c.z,id);
        }
      }else if(c.delta<0){
        const oldTop=B[idx(c.x,plan.target,c.z)];if(!ALL.includes(oldTop))throw new Error('bloco de corte não pode ser devolvido');
        st[oldTop]=(st[oldTop]||0)+1;
        for(let y=plan.target+1;y<c.g;y++){
          const id=B[idx(c.x,y,c.z)];if(!ALL.includes(id))throw new Error('bloco de corte não pode ser devolvido');
          st[id]=(st[id]||0)+1;write(c.x,y,c.z,0);
        }
        write(c.x,plan.target,c.z,c.top);write(c.x,c.g,c.z,0);
      }
      hmBefore.push([c.x,c.z,hm[c.x*D+c.z]]);
    }
    commit(changed);
    for(const c of plan.cells){
      if(gY(c.x,c.z)!==plan.target||!PEN_FULL.has(B[idx(c.x,plan.target,c.z)])||!solid(c.x,plan.target,c.z))throw new Error('nivelamento não ficou uniforme');
      for(let y=plan.target+1;y<=plan.target+3;y++)if(B[idx(c.x,y,c.z)]!==0)throw new Error('espaço superior obstruído');
    }
    const troughVersion=p.troughVersion,fresh=makePen(p.x0,p.z0,p.side);
    if(typeof saveWorldEmergency!=='function'||saveWorldEmergency()!==true)throw new Error('não foi possível confirmar o salvamento do terreno nivelado');
    Object.assign(p,fresh);p.troughVersion=troughVersion;p.terrainVersion=1;p.terrainPlan=null;
    if(savePen(p)!==true){try{if(oldPenRaw===null)localStorage.removeItem(PK);else localStorage.setItem(PK,oldPenRaw);}catch(_){}return false;}
    return true;
  }catch(e){
    for(const[i,v]of blockBefore)B[i]=v;
    for(const k in st)delete st[k];Object.assign(st,stockBefore);
    try{commit(changed);}catch(_){}
    for(const[x,z,v]of hmBefore)hm[x*D+z]=v;
    try{if(oldPenRaw===null)localStorage.removeItem(PK);else localStorage.setItem(PK,oldPenRaw);}catch(_){}
    return false;
  }
}
function siteOK(x0,z0){   // devolve {side,plan} ou 0 se o local não serve
  if(!inb(x0-3,z0-6)||!inb(x0+PW+3,z0+PD+6))return 0;
  for(const b of RANCH.bad)if(Math.abs(b.x0-x0)<PW&&Math.abs(b.z0-z0)<PD)return 0;
  const cx=x0+PW/2,cz=z0+PD/2;
  if(Math.hypot(cx-CX,cz-CZ)<9)return 0;
  for(const h of HOMES){if(Math.abs(h.c.x-cx)<PW/2+6&&Math.abs(h.c.z-cz)<PD/2+6)return 0;
    for(const q of h.path)if(Math.abs(q.x-cx)<PW/2+3&&Math.abs(q.z-cz)<PD/2+3)return 0;}
  const side=CZ<cz?-1:1,plan=planPenTerrain(x0,z0,side);
  return plan?{side,plan}:0;
}
function findSite(){   // do mais perto da praça para o mais longe
  for(let rr=10;rr<=VR+18;rr+=2)for(let k=0;k<28;k++){
    const ang=(k+rr*.31)*TAU2/28,cx=Math.floor(CX+Math.sin(ang)*rr),cz=Math.floor(CZ+Math.cos(ang)*rr),x0=cx-4,z0=cz-3,s=siteOK(x0,z0);
    if(s){const p=makePen(x0,z0,s.side);p.terrainPlan=s.plan;return p;}}
  return null;}
// Migração única dos currais antigos: remove somente a abóbora que o próprio pastor instalava como cocho.
// O ponto de alimentação continua existindo, mas fica no chão, sem bloco que sirva de degrau aos animais.
function migratePenTrough(p){if(noSave||p.troughVersion>=2)return;
  const i=idx(p.fx,p.fy,p.fz);if(B[i]===40){B[i]=0;commit([[p.fx,p.fy,p.fz]]);}
  p.troughVersion=2;savePen(p);}
// O curral não instala mais abóbora/cocho: os animais são alimentados no ponto livre dentro dele.
function penTodo(p){const L=[];
  for(const c of p.ring)if(B[idx(c.x,c.y,c.z)]!==60)L.push({x:c.x,y:c.y,z:c.z,id:60});
  const gb=B[idx(p.gx,p.gy,p.gz)];if(gb<62||gb>67)L.push({x:p.gx,y:p.gy,z:p.gz,id:62});
  return L;}
// Pré-valida toda a cerca e o portão antes de colocar qualquer bloco.
// A construção é atômica: não pula posições nem deixa trechos incompletos.
function applyPenFence(p){
  const changes=[];
  for(const c of p.ring){
    const cur=B[idx(c.x,c.y,c.z)];
    if(cur===60)continue;
    if(cur!==0||!solid(c.x,c.y-1,c.z))return false;
    changes.push([c.x,c.y,c.z,60]);
  }
  const gate=B[idx(p.gx,p.gy,p.gz)];
  if(gate<62||gate>67){
    if(gate!==0||!solid(p.gx,p.gy-1,p.gz))return false;
    changes.push([p.gx,p.gy,p.gz,62]);
  }
  if(!changes.length){p.built=true;return true;}
  const before=changes.map(([x,y,z])=>[idx(x,y,z),B[idx(x,y,z)]]);
  const cells=changes.map(([x,y,z])=>[x,y,z]);
  try{
    for(const[x,y,z,id]of changes)B[idx(x,y,z)]=id;
    commit(cells);
    for(const c of p.ring)if(B[idx(c.x,c.y,c.z)]!==60)throw new Error('cerca incompleta');
    const g=B[idx(p.gx,p.gy,p.gz)];if(g<62||g>67)throw new Error('portão ausente');
    if(typeof saveWorldEmergency!=='function'||saveWorldEmergency()!==true)throw new Error('salvamento da cerca não confirmado');
    p.built=true;return true;
  }catch(e){
    for(const[i,v]of before)B[i]=v;
    try{commit(cells);}catch(_){}
    return false;
  }
}
// Dois lampiões no mesmo lado externo, um em cada extremidade; os postes usam duas tábuas.
function applyPenLamps(p){
  const fail=reason=>{
    p.lampError=reason;
    console.warn('[MiniBlocos][curral] instalação dos lampiões:',reason);
    const now=tnow();
    if(!RANCH.lampNoticeAt||now-RANCH.lampNoticeAt>20){RANCH.lampNoticeAt=now;try{toast('⚠️ Lampiões do curral: '+reason,5000);}catch(_){}}
    return false;
  };
  const z=p.side<0?p.z0+PD:p.z0-1,xs=[p.x0+1,p.x0+PW-2],posts=[];
  for(const x of xs){
    const g=p.gy-1;
    if(!solid(x,g,z))return fail('sem piso de apoio em '+x+','+g+','+z);
    const values=[B[idx(x,g+1,z)],B[idx(x,g+2,z)],B[idx(x,g+3,z)]];
    const complete=values[0]===6&&values[1]===6&&values[2]===15;
    const empty=values.every(v=>v===0);
    if(!complete&&!empty)return fail('espaço ocupado em '+x+','+z+' (blocos '+values.join('/')+')');
    posts.push({x,z,g,complete});
  }
  const changes=[];
  for(const q of posts)if(!q.complete)changes.push([q.x,q.g+1,q.z,6],[q.x,q.g+2,q.z,6],[q.x,q.g+3,q.z,15]);
  if(changes.length){
    const before=changes.map(([x,y,z])=>[idx(x,y,z),B[idx(x,y,z)]]),cells=changes.map(([x,y,z])=>[x,y,z]),lamps=[];
    try{
      for(const[x,y,z,id]of changes)B[idx(x,y,z)]=id;
      commit(cells);
      for(const q of posts)if(!q.complete){if(typeof addLamp!=='function')throw new Error('função addLamp indisponível');addLamp(q.x,q.g+3,q.z);lamps.push([q.x,q.g+3,q.z]);}
      for(const q of posts)if(B[idx(q.x,q.g+1,q.z)]!==6||B[idx(q.x,q.g+2,q.z)]!==6||B[idx(q.x,q.g+3,q.z)]!==15)throw new Error('blocos dos postes não foram confirmados');
      if(typeof saveWorldEmergency!=='function'||saveWorldEmergency()!==true)throw new Error('salvamento do mundo não confirmado');
    }catch(e){
      for(const[i,v]of before)B[i]=v;
      for(const[x,y,z0]of lamps)try{removeFire(x,y,z0);}catch(_){}
      try{commit(cells);}catch(_){}
      return fail(e&&e.message||'erro desconhecido ao instalar');
    }
  }
  p.lampVersion=1;
  if(savePen(p)!==true){p.lampVersion=0;return fail('não foi possível salvar o estado do curral');}
  p.lampError=null;
  return true;
}
// abre/fecha o portão (a folha aberta fica para o lado de fora e não tem colisão)
function gateOpen(p,open){const i=idx(p.gx,p.gy,p.gz),t=B[i];if(t<62||t>67)return;
  let to=62;if(open){to=(B[idx(p.gx,p.gy,p.gz-p.din)]===0)?(p.din>0?65:64):(p.din>0?64:65);}
  if(t===to){p.open=open;return;}
  B[i]=to;p.open=open;redraw(p.gx,p.gy,p.gz);}

// ---- efeitos: emojis que sobem e somem (🌾 comida, ❤️ carinho) ----
const emoTex={},fxList=[];let fxLast=0;
function emoT(ch){if(!emoTex[ch]){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.font='44px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(ch,32,36);emoTex[ch]=new THREE.CanvasTexture(c);}return emoTex[ch];}
function popEmoji(x,y,z,ch){const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:emoT(ch),transparent:true,depthTest:false}));sp.scale.set(.5,.5,1);sp.position.set(x,y,z);sp.renderOrder=10;scene.add(sp);fxList.push({sp,t:0});}
function fxTick(){const n=performance.now(),dt=Math.min(.1,fxLast?(n-fxLast)/1000:.016);fxLast=n;
  for(let i=fxList.length-1;i>=0;i--){const f=fxList[i];f.t+=dt;f.sp.position.y+=.7*dt;f.sp.material.opacity=Math.max(0,1-f.t/1.6);if(f.t>1.6){scene.remove(f.sp);f.sp.material.dispose();fxList.splice(i,1);}}}
// vigia: se o portão ficou aberto sem ninguém cuidando, fecha
function ranchTick(){const p=RANCH.pen;if(!p||!p.open)return;
  if(animals.some(n=>n.k==='nomad'&&n.ai&&n.ai.st==='ranch'&&n.ai.r)){p.oi=0;return;}
  if(!p.oi)p.oi=tnow();if(tnow()-p.oi>6&&!gateBusy(p)){gateOpen(p,false);p.oi=0;}}

// ---- corda: o animal segue o pastor pelo mesmo caminho que ele fez ----
const RGEO=new THREE.BoxGeometry(.05,.05,1),RMAT=new THREE.MeshBasicMaterial({color:0x9b7b45});
function attachAnimal(a,an){const rope=new THREE.Mesh(RGEO,RMAT);rope.frustumCulled=false;scene.add(rope);
  an.rn={n:a,i:0,rope};const r=a.ai.r;r.an=an;r.trail=[{x:a.x,z:a.z}];r.wait=0;}
function freeAnimal(an,p){if(an.rn&&an.rn.rope)scene.remove(an.rn.rope);an.rn=null;an.flee=0;an.tt=.5;
  if(p){an.pen=p;an.nudgeT=tnow()+4;}}
function updRope(a){const r=a.ai&&a.ai.r,an=r&&r.an;if(!an||!an.rn||!an.rn.rope)return;
  const m=an.rn.rope,sx=a.x,sy=a.y+1.0/S,sz=a.z,ex=an.x,ey=an.y+SPEC[an.k].hh/S*.7,ez=an.z,len=Math.hypot(ex-sx,ey-sy,ez-sz);
  m.position.set((sx+ex)/2,(sy+ey)/2,(sz+ez)/2);m.scale.set(1,1,Math.max(.01,len));m.lookAt(ex,ey,ez);}
// animal amarrado: segue as "migalhas" (trilha) deixadas pelo pastor e para perto dele
function leadFollow(a,dt){const rn=a.rn,n=rn.n,r=n&&n.ai&&n.ai.r;
  if(!r||r.an!==a||!animals.includes(n)){freeAnimal(a,null);return;}
  a.trapT=0;a.al=0;a.gz=false;a.tt=Math.max(a.tt||0,1);
  const tr=r.trail;
  while(rn.i<tr.length&&Math.hypot(tr[rn.i].x-a.x,tr[rn.i].z-a.z)<1.1)rn.i++;
  const dn=Math.hypot(n.x-a.x,n.z-a.z);let tx=n.x,tz=n.z;if(rn.i<tr.length){tx=tr[rn.i].x;tz=tr[rn.i].z;}
  a.flee=dn>5?.25:0;   // ficou para trás: trota para alcançar
  if(dn>2.5){a.th=Math.atan2(tx-a.x,tz-a.z);a.mv=true;}else a.mv=false;}
// animal dentro do curral: fica lá, corre para o cocho na hora da comida e abre caminho quando o portão está aberto
function penKeep(a,dt){const p=a.pen;a.trapT=0;
  if(RANCH.pen!==p||!inPen(p,a.x,a.z,2)){a.pen=null;return;}   // escapou (cerca quebrada): volta a ser selvagem
  const now=tnow();
  if(a.nudgeT>now){a.th=Math.atan2(p.CT.x-a.x,p.CT.z-a.z);a.mv=true;a.gz=false;a.tt=Math.max(a.tt||0,.6);return;}
  if(a.feedT>now&&!(a.flee>0)){const dx=p.fx+.5-a.x,dz=p.fz+.5-a.z,d=Math.hypot(dx,dz);a.tt=Math.max(a.tt||0,.6);
    if(d>1.7){a.th=Math.atan2(dx,dz);a.mv=true;a.gz=false;}else{a.mv=false;a.gz=true;a.th=Math.atan2(dx,dz);}return;}
  if(p.open&&inPen(p,a.x,a.z,0)&&Math.hypot(a.x-p.G.x,a.z-p.G.z)<3.4){a.th=Math.atan2(p.CT.x-a.x,p.CT.z-a.z);a.mv=true;a.gz=false;a.tt=Math.max(a.tt||0,.6);}}
function animalRanch(a,dt){if(a.rn)leadFollow(a,dt);else if(a.pen)penKeep(a,dt);}

// ---- escolha de tarefas ----
function findAnimal(a,p,inside){let best=null,bd=1e9;const cnt={};inside.forEach(b=>{cnt[b.k]=(cnt[b.k]||0)+1;});
  for(const an of animals){if(!RULES.kinds[an.k]||an.pen||an.rn||an.leash||an.rider||an.flee>0||(an.badT||0)>tnow())continue;
    if(dVil(an.x,an.z)>searchR()-6||inPen(p,an.x,an.z,1)||Math.abs(an.y-a.y)>6||wet(an.x,an.z))continue;
    const d=Math.hypot(an.x-a.x,an.z-a.z)*(1+.6*(cnt[an.k]||0));   // prefere espécies que ainda não estão no curral
    if(d<bd){bd=d;best=an;}}
  return best;}
const okAnimal=(an,a)=>!!an&&animals.includes(an)&&!an.pen&&!an.leash&&!an.rider&&(!an.rn||an.rn.n===a)&&!(an.flee>.3&&!an.rn);
function startRanch(a,r){const ai=a.ai;r.t=0;r.wait=0;ai.st='ranch';ai.r=r;ai.pp=null;ai.lg=null;ai.sk=0;ai.pd=1e9;ai.pi=undefined;}
function pastorPick(a){
  const now=tnow();if(hour()>16.3)return false;
  if(!RANCH.init){RANCH.init=true;if(!SV&&!noSave)clearPen();const p0=loadPen();if(p0){RANCH.pen=p0;const t=B[idx(p0.gx,p0.gy,p0.gz)];if(t>=64&&t<=67)gateOpen(p0,false);}}
  let p=RANCH.pen;
  if(!p){if(now<RANCH.nextSite)return false;RANCH.nextSite=now+60;p=findSite();if(!p)return false;RANCH.pen=p;}
  if(p.terrainVersion!==1&&p.terrainPlan){startRanch(a,{ph:'bgo'});return true;}
  migratePenTrough(p);
  if(penTodo(p).length){startRanch(a,{ph:'bgo'});return true;}   // construir ou consertar a cerca
  if(p.lampVersion!==1){if(RANCH.lampOwner&&RANCH.lampOwner!==a)return false;RANCH.lampOwner=a;startRanch(a,{ph:'blamp'});return true;}
  p.built=true;
  const inside=penAnimals(p);
  if(inside.length&&now>=p.nextFeed){startRanch(a,{ph:'f0'});return true;}   // hora de alimentar e cuidar
  if(inside.length<RULES.pen&&now>=RANCH.nextFetch){
    const an=findAnimal(a,p,inside);if(an){startRanch(a,{ph:'fgo',an,kind:'lead'});return true;}
    RANCH.nextFetch=now+40;}
  return false;}
// cancelou no meio (noite, perigo, pancada...): larga o animal, tira o pastor de dentro do curral e fecha o portão
function ranchAbort(a){const ai=a.ai,r=ai&&ai.r;if(!r)return;if(RANCH.lampOwner===a)RANCH.lampOwner=null;ai.r=null;const p=RANCH.pen;
  if(r.an&&r.an.rn)freeAnimal(r.an,p&&inPen(p,r.an.x,r.an.z,0)?p:null);
  if(p){
    if(inPen(p,a.x,a.z,.3)){a.x=p.O1.x;a.z=p.O1.z;a.y=p.gy+.01;a.vy=0;}   // estava dentro do curral: leva para fora do portão
    if(p.open&&!gateBusy(p,a))gateOpen(p,false);}}
function ranchFail(a){const ai=a.ai;ranchAbort(a);setIdle(a);ai.cool=3+rnd()*3;}
function spotIn(p){for(let i=0;i<8;i++){const x=p.x0+1+Math.floor(rnd()*(PW-2)),z=p.z0+1+Math.floor(rnd()*(PD-2));if(x===p.fx&&z===p.fz)continue;
    if(standOK(x,gY(x,z)+1,z))return{x:x+.5,z:z+.5};}return null;}
function nearestPenAnimal(a,p){let best=null,bd=1e9;for(const b of penAnimals(p)){const d=Math.hypot(b.x-a.x,b.z-a.z);if(d<bd){bd=d;best=b;}}return best;}
function feedAnimals(a,p){const st=store();
  if(chestOK()){if((st[40]||0)>0)st[40]--;else if(FOOD.apples>0)FOOD.apples--;else if((st[41]||0)>0)st[41]--;}   // gasta uma abóbora, maçã ou feno do baú (se houver); sem estoque, é só capim
  penAnimals(p).forEach((b,i)=>{b.feedT=tnow()+9;if(i<4)popEmoji(b.x,b.y+SPEC[b.k].hh/S+.45,b.z,'🌾');});
  sfx(a,'leaf','dig',.8);}
// ao conduzir: se o animal ficou longe, espera ele chegar perto
function leadPause(a,r,an,dt){const d=Math.hypot(an.x-a.x,an.z-a.z);
  if(d>6.5){a.mv=false;a.gz=false;a.th=Math.atan2(an.x-a.x,an.z-a.z);r.wait+=dt;if(r.wait>35)ranchFail(a);return true;}
  r.wait=0;return false;}

function ranchStep(a,dt){
  const ai=a.ai,r=ai.r,p=RANCH.pen;
  if(!r||!p){ai.r=null;setIdle(a);return;}
  r.t+=dt;r.act=false;
  if(r.t>170){ranchFail(a);return;}
  const LS=1.15;   // passo calmo quando está conduzindo um animal
  switch(r.ph){
  // ----- construir / consertar -----
  case'bgo':{const s=travel(a,p.O2.x,p.O2.z,1.2,WALK);
    if(s==='arrived'){r.ph=p.terrainPlan&&p.terrainVersion!==1?'bflat':'bput';r.tm=0;if(r.ph==='bput')r.todo=penTodo(p);}
    else if(s==='stuck'){if(!p.built&&++RANCH.fails>=3){RANCH.bad.push({x0:p.x0,z0:p.z0});RANCH.pen=null;RANCH.fails=0;RANCH.nextSite=0;clearPen();}ranchFail(a);}
    break;}
  case'bflat':{a.mv=false;a.gz=false;a.th=Math.atan2(p.CT.x-a.x,p.CT.z-a.z);r.act=true;r.tm+=dt;
    if(r.tm>=.3){r.tm=0;if(!applyPenTerrain(p)){RANCH.bad.push({x0:p.x0,z0:p.z0});RANCH.pen=null;RANCH.fails=0;RANCH.nextSite=0;clearPen();ranchFail(a);break;}
      r.ph='bput';r.todo=penTodo(p);}
    break;}
  case'blamp':{a.mv=false;a.gz=false;a.th=Math.atan2(p.CT.x-a.x,p.CT.z-a.z);r.act=true;r.tm+=dt;
    if(r.tm>=.4){r.tm=0;if(!applyPenLamps(p)){ranchFail(a);break;}if(RANCH.lampOwner===a)RANCH.lampOwner=null;ai.r=null;setIdle(a);}
    break;}
  case'bput':{a.mv=false;a.gz=false;a.th=Math.atan2(p.CT.x-a.x,p.CT.z-a.z);r.act=true;r.tm+=dt;
    if(r.tm>=.3){r.tm=0;if(!applyPenFence(p)){if(!p.built){RANCH.bad.push({x0:p.x0,z0:p.z0});RANCH.pen=null;RANCH.fails=0;RANCH.nextSite=0;clearPen();}ranchFail(a);break;}
      RANCH.fails=0;p.nextFeed=Math.max(p.nextFeed,tnow()+20);ai.r=null;setIdle(a);}
    break;}
  // ----- buscar um animal e amarrar -----
  case'fgo':{const an=r.an;if(!okAnimal(an,a)){ranchFail(a);break;}
    const s=travel(a,an.x,an.z,2.4,WALK);
    if(s==='arrived'||Math.hypot(an.x-a.x,an.z-a.z)<2.6){r.ph='tie';r.tm=0;a.mv=false;}
    else if(s==='stuck'){an.badT=tnow()+150;ranchFail(a);}
    break;}
  case'tie':{const an=r.an;if(!okAnimal(an,a)){ranchFail(a);break;}
    a.mv=false;a.gz=false;a.th=Math.atan2(an.x-a.x,an.z-a.z);r.act=true;r.tm+=dt;
    if(Math.hypot(an.x-a.x,an.z-a.z)>4){r.ph='fgo';break;}
    if(r.tm>=1.3){attachAnimal(a,an);sfx(a,'leaf','dig',.7);r.ph='l0';r.t=0;}
    break;}
  // ----- levar até o curral -----
  case'l0':case'l1':case'l2':case'l3':case'l4':{
    const an=r.an;if(!okAnimal(an,a)||!an.rn){ranchFail(a);break;}
    if(leadPause(a,r,an,dt))break;
    const tl=r.trail,lp=tl[tl.length-1];if(Math.hypot(a.x-lp.x,a.z-lp.z)>1)tl.push({x:a.x,z:a.z});   // deixa a trilha para o animal seguir
    let s,nx;
    if(r.ph==='l0'){s=travel(a,p.O2.x,p.O2.z,1.0,LS);nx='l1';}
    else if(r.ph==='l1'){s=walk(a,p.O1.x,p.O1.z,.5,LS,true);nx='lopen';}
    else if(r.ph==='l2'){s=walk(a,p.G.x,p.G.z,.5,LS,true);nx='l3';}
    else if(r.ph==='l3'){s=walk(a,p.I1.x,p.I1.z,.5,LS,true);nx='l4';}
    else{s=walk(a,p.I2.x,p.I2.z,.6,LS,true);nx='lwait';}
    if(s==='arrived'){r.ph=nx;r.tm=0;}else if(s==='stuck')ranchFail(a);
    break;}
  case'lopen':{const an=r.an;if(!okAnimal(an,a)||!an.rn){ranchFail(a);break;}
    a.mv=false;a.th=Math.atan2(p.G.x-a.x,p.G.z-a.z);r.act=true;
    if(leadPause(a,r,an,dt))break;
    r.tm+=dt;if(r.tm>=.7){gateOpen(p,true);sfx(a,'wood','place');r.ph='l2';}
    break;}
  case'lwait':{const an=r.an;if(!okAnimal(an,a)||!an.rn){ranchFail(a);break;}
    a.mv=false;a.gz=false;a.th=Math.atan2(an.x-a.x,an.z-a.z);
    if(inPen(p,an.x,an.z,0)){freeAnimal(an,p);r.an=null;r.ph='x1';p.nextFeed=Math.max(p.nextFeed,tnow()+25);break;}   // chegou: solta o animal no curral
    r.wait+=dt;if(r.wait>25)ranchFail(a);
    break;}
  // ----- alimentar e cuidar -----
  case'f0':{const s=travel(a,p.O2.x,p.O2.z,1.0,WALK);if(s==='arrived')r.ph='f1';else if(s==='stuck')ranchFail(a);break;}
  case'f1':{const s=walk(a,p.O1.x,p.O1.z,.5,WALK,true);if(s==='arrived'){r.ph='fopen';r.tm=0;}else if(s==='stuck')ranchFail(a);break;}
  case'fopen':{a.mv=false;a.th=Math.atan2(p.G.x-a.x,p.G.z-a.z);r.act=true;r.tm+=dt;if(r.tm>=.7){gateOpen(p,true);sfx(a,'wood','place');r.ph='f2';}break;}
  case'f2':{const s=walk(a,p.G.x,p.G.z,.5,WALK,true);if(s==='arrived')r.ph='f3';else if(s==='stuck')ranchFail(a);break;}
  case'f3':{const s=walk(a,p.I1.x,p.I1.z,.5,WALK,true);if(s==='arrived')r.ph='f4';else if(s==='stuck')ranchFail(a);break;}
  case'f4':{const s=walk(a,p.FS.x,p.FS.z,.6,WALK,true);if(s==='arrived'){r.ph='feed';r.tm=0;feedAnimals(a,p);}else if(s==='stuck')ranchFail(a);break;}
  case'feed':{a.mv=false;a.gz=false;a.th=Math.atan2(p.fx+.5-a.x,p.fz+.5-a.z);r.act=true;r.tm+=dt;
    if(r.tm>=5.5){p.nextFeed=tnow()+110+rnd()*70;r.stops=2;r.tp=null;r.ph='tend';}
    break;}
  case'tend':{   // dá uma volta no curral olhando os bichos
    if(!r.tp){if(r.stops<=0){r.ph='x1';break;}r.tp=spotIn(p);r.pause=0;r.fa=null;if(!r.tp){r.ph='x1';break;}}
    if(r.pause>0){r.pause-=dt;a.mv=false;a.gz=false;if(r.fa&&animals.includes(r.fa))a.th=Math.atan2(r.fa.x-a.x,r.fa.z-a.z);if(r.pause<=0){r.tp=null;r.stops--;}break;}
    const s=walk(a,r.tp.x,r.tp.z,.8,WALK,false);
    if(s==='arrived'){r.pause=1.8;const an=nearestPenAnimal(a,p);r.fa=an;if(an)popEmoji(an.x,an.y+SPEC[an.k].hh/S+.5,an.z,'❤️');}
    else if(s==='stuck'){r.tp=null;r.stops--;}
    break;}
  // ----- sair e fechar o portão -----
  case'x1':{const s=walk(a,p.I1.x,p.I1.z,.5,WALK,true);if(s==='arrived')r.ph='x2';else if(s==='stuck')ranchFail(a);break;}
  case'x2':{const s=walk(a,p.G.x,p.G.z,.5,WALK,true);if(s==='arrived')r.ph='x3';else if(s==='stuck')ranchFail(a);break;}
  case'x3':{const s=walk(a,p.O1.x,p.O1.z,.5,WALK,true);if(s==='arrived'){r.ph='xclose';r.tm=0;}else if(s==='stuck')ranchFail(a);break;}
  case'xclose':{a.mv=false;a.th=Math.atan2(p.G.x-a.x,p.G.z-a.z);r.act=true;r.tm+=dt;
    if(r.tm>=.6&&(!gateBusy(p,a)||r.tm>10)){gateOpen(p,false);sfx(a,'wood','place');if(r.kind==='lead')RANCH.nextFetch=tnow()+18;ai.r=null;setIdle(a);}
    break;}
  default:ranchFail(a);}
}

// ============================================================================================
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
function think(a,dt){
  if(a.flee>.02){if(a.ai){a.ai.st='idle';release(a);}return 1;}   // levou pancada: foge como antes
  tickFarm();fxTick();ranchTick();
  const ai=a.ai||newAI(a);ai.dt=dt;ai.t+=dt;ai.sp=WALK;
  // preso dentro da horta (abóboras replantadas fecharam o caminho até a abertura)? 40 s sem colher nada: reaparece do lado de fora
  const fm=farmAt(a.x,a.z);
  if(fm){ai.farmT=(ai.farmT||0)+dt;
    if(ai.farmT>40){ai.farmT=0;release(a);ai.st='idle';ai.cool=1.5;ai.pp=null;ai.lg=null;ai.pi=undefined;a.x=fm.via[0][0];a.z=fm.via[0][1];a.y=Y0+1.01;a.vy=0;}}
  else ai.farmT=0;
  const ph=phase(),live=typeof playing!=='undefined'&&playing&&hp>0,pd=Math.hypot(P.x-a.x,P.z-a.z);

  // presente para o jogador
  ai.gift=Math.max(0,(ai.gift||0)-dt);
  if(live&&RULES.gift&&pd<3.2&&ai.gift<=0&&(FOOD.cooked>0||FOOD.apples>0)&&ai.gw===undefined)ai.gw=1.6;
  if(ai.gw!==undefined){ai.gw-=dt;a.mv=false;a.th=Math.atan2(P.x-a.x,P.z-a.z);
    if(ai.gw<=0){ai.gw=undefined;ai.gift=150+rnd()*60;
      if(FOOD.cooked>0&&(rnd()<.6||FOOD.apples<=0)){const n=Math.min(FOOD.cooked,1+Math.floor(rnd()*2));FOOD.cooked-=n;cooked+=n;toast('🍖 '+a.nm+' te deu '+n+(n>1?' peixes assados!':' peixe assado!'));}
      else if(FOOD.apples>0){const n=Math.min(FOOD.apples,1+Math.floor(rnd()*2));FOOD.apples-=n;apples+=n;toast('🍎 '+a.nm+' te deu '+n+(n>1?' maçãs!':' maçã!'));}}
    return 1;}

  // conversa: fala com o jogador quando ele chega perto ou fica olhando (sem parar o trabalho; o texto e o limite entre falas vêm do nomads.js)
  if(RULES.talk&&window.NOMAD_TALK&&ai.st!=='panic')window.NOMAD_TALK.check(a,false);

  // ferramenta pronta (o artesão fabricou): entrega quando o jogador chega perto
  if(ai.toolHold!==undefined&&live&&pd<3.2&&ai.gw===undefined){const ti=ai.toolHold;ai.toolHold=undefined;
    if(typeof OWN!=='undefined'&&!OWN[ti]){OWN[ti]=true;TD[ti]=TOOLS[ti].mx||0;TWARN[ti]=false;toast('🔨 '+a.nm+' fabricou e te deu: '+TOOLS[ti].n+'!');try{setTool(tool===0?ti:tool);}catch(_){}}}

  // perigo: corre para a fogueira da praça
  if(ai.st!=='panic'&&RULES.panic&&danger(a)&&dVil(a.x,a.z)>5){release(a);ai.st='panic';ai.safeT=0;ai.pi=undefined;}
  if(ai.st==='panic'){ai.safeT=danger(a)?0:ai.safeT+dt;
    const r=travel(a,CX+Math.sin(a.ai.t)*2.5,CZ+2.5,2.2,RUN);if(ai.safeT>5||(r==='arrived'&&!danger(a)))setIdle(a);return RUN;}

  // noite: dorme em casa
  if(ph==='sleep'){
    if(ai.st!=='home'){release(a);ai.st='home';ai.pi=0;ai.pd=1e9;ai.sk=0;ai.h0=hour();}
    if((hour()-ai.h0+24)%24>3&&Math.hypot(a.x-ai.home.c.x,a.z-ai.home.c.z)>8){const d0=ai.home.path[0];a.x=d0.x;a.z=d0.z;a.y=Y0+1.01;a.vy=0;ai.pi=0;ai.h0=hour();ai.pp=null;ai.lg=null;}   // há 3 horas do jogo tentando chegar em casa (ex.: ficou preso num buraco): aparece na porta
    const r=follow(a,ai.home.path,.8);if(r==='arrived'){a.mv=false;a.gz=false;}else if(r==='stuck'){ai.pi=0;}
    return ai.sp;}
  if(ai.st==='home'){release(a);ai.st='exit';ai.q=0;ai.pi=0;ai.pd=1e9;ai.sk=0;ai.ex=ai.home.path.slice().reverse();}   // amanheceu: sai pela porta e ganha nova cota do dia

  // fim da tarde: leva o que carrega ao baú e se reúne na fogueira
  if(ph==='social'){
    if(carried(a)>0&&chestOK()&&ai.st!=='deposit'){release(a);ai.st='deposit';ai.pi=undefined;ai.wt=0;}
    if(ai.st!=='deposit'){
      if(ai.st!=='social'){release(a);ai.st='social';ai.seat=wander(a,2.8,5);ai.pd=1e9;ai.sk=0;}
      const r=travel(a,ai.seat.x,ai.seat.z,.9,WALK);if(r==='arrived'){a.mv=false;a.gz=false;a.th=Math.atan2(CX-a.x,CZ-a.z);}else if(r==='stuck'){ai.seat=wander(a,3,5);}
      return ai.sp;}}

  // dia: trabalho
  const canEdit=!online();
  switch(ai.st){
    case'idle':{
      ai.cool-=dt;a.mv=false;
      if(pd<5&&live){a.th=Math.atan2(P.x-a.x,P.z-a.z);}
      if(ai.cool>0)break;
      if(carried(a)>=CAP[ai.job]&&CAP[ai.job]>0||(carried(a)>0&&ai.job!=='artesao'&&ai.nojob>2)){if(chestOK()){ai.st='deposit';ai.pi=undefined;ai.wt=0;ai.nojob=0;break;}}
      let tg=null;
      if(ai.job==='lenhador'&&canEdit&&RULES.tree&&ai.q<QUOTA.tree)tg=findTree(a,false);
      else if(ai.job==='minerador'&&canEdit&&RULES.rock&&ai.q<QUOTA.rock)tg=findRock(a);
      else if(ai.job==='pescador'&&RULES.fish)tg=findShore(a);
      else if(ai.job==='coletor')tg=(canEdit&&RULES.pump&&findPumpkin(a))||(RULES.fruit&&findTree(a,true))||null;
      else if(ai.job==='pastor'){if(canEdit&&RULES.ranch&&pastorPick(a))break;}
      else if(ai.job==='construtor'){if(canEdit&&RULES.build&&builderPick(a))break;}
      else if(ai.job==='artesao'&&(RULES.craft||RULES.tools)){
        if(RULES.craft&&FOOD.fish>0){ai.tg={kind:'cook',key:'cook',x:CX,z:CZ,stand:{x:CX,z:CZ+1.6,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}   // peixe primeiro (vira presente)
        const tr=(RULES.tools&&chestOK()&&ai.toolHold===undefined)?pickTool():null;   // ferramenta que o jogador não tem
        if(tr){ai.tg={kind:'tool',key:'tool',rc:tr,x:BENCH.x+.5,z:BENCH.z+.5,stand:{x:BENCH.x+.5+1.3,z:BENCH.z+.5,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}
        const rc=(RULES.craft&&chestOK())?pickCraft():null;
        if(rc){ai.tg={kind:'craft',key:'craft',rc,x:BENCH.x+.5,z:BENCH.z+.5,stand:{x:BENCH.x+.5+1.3,z:BENCH.z+.5,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}}
      if(tg){claims.set(tg.key,a);ai.tg=tg;ai.st='goto';ai.pd=1e9;ai.sk=0;ai.nojob=0;break;}
      ai.nojob=(ai.nojob||0)+1;ai.st='wander';ai.wp=wander(a,4,ai.job==='artesao'?7:16);ai.pd=1e9;ai.sk=0;break;}
    case'exit':{const r=follow(a,ai.ex,1.2);if(r==='arrived'||r==='stuck')setIdle(a);break;}
    case'wander':{const r=travel(a,ai.wp.x,ai.wp.z,1.2,1);if(r!=='moving')setIdle(a);break;}
    case'goto':{const tg=ai.tg;if(!tg||!valid(tg)){setIdle(a);break;}
      const r=travel(a,tg.stand.x,tg.stand.z,.7,WALK);
      if(r==='arrived'||(r==='moving'&&Math.hypot(a.x-tg.stand.x,a.z-tg.stand.z)<.9&&Math.abs(a.y-(tg.stand.y+.01))<1.6)){ai.st='work';ai.wt=0;a.mv=false;}
      else if(r==='stuck'){markBad(tg.key,120);setIdle(a);}
      break;}
    case'work':{const tg=ai.tg;if(!tg||!valid(tg)){setIdle(a);break;}
      a.mv=false;a.gz=false;a.th=Math.atan2(tg.x-a.x,tg.z-a.z);ai.wt+=dt;
      if(tg.kind==='craft'){if(ai.wt%.7<dt)sfx(a,'wood','dig');if(ai.wt>=5){const rc=tg.rc,st=store();
          if(chestOK()&&Object.keys(rc.inp).every(k=>(st[k]||0)>=rc.inp[k]*1)){for(const k in rc.inp)st[k]-=rc.inp[k];st[rc.out[0]]=(st[rc.out[0]]||0)+rc.out[1];sfx(a,'wood','place');}setIdle(a);}break;}
      if(tg.kind==='tool'){if(ai.wt%.6<dt)sfx(a,'wood','dig');if(ai.wt>=6){const rc=tg.rc,st=store();
          if(chestOK()&&!OWN[rc.tool]&&Object.keys(rc.inp).every(k=>(st[k]||0)>=rc.inp[k])){for(const k in rc.inp)st[k]-=rc.inp[k];ai.toolHold=rc.tool;toolCd[rc.tool]=tnow()+400;sfx(a,'wood','place');}setIdle(a);}break;}
      if(tg.kind==='cook'){if(ai.wt%.9<dt)sfx(a,'leaf','dig',.5);if(ai.wt>=4){if(FOOD.fish>0){FOOD.fish--;FOOD.cooked++;}setIdle(a);}break;}
      tick(a,tg);
      if(ai.wt>=DUR[tg.kind]*(tg.kind==='fish'?(.7+rnd()*.6):1)){finish(a,tg);const k=tg.key;release(a);
        if(tg.kind==='fish'&&carried(a)<CAP.pescador&&phase()==='work'){ai.tg=tg;claims.set(k,a);ai.wt=0;}   // continua pescando no mesmo lugar
        else setIdle(a);}
      break;}
    case'deposit':{const r=travel(a,CHEST.x+.5-1.3,CHEST.z+.5,.8,WALK);
      if(r==='arrived'){a.mv=false;a.th=Math.atan2(CHEST.x+.5-a.x,CHEST.z+.5-a.z);ai.wt+=dt;if(ai.wt>1.3){deposit(a);setIdle(a);}}
      else if(r==='stuck'){setIdle(a);}
      break;}
    case'ranch':ranchStep(a,dt);break;
    case'obra':obraStep(a,dt);break;
    default:setIdle(a);}
  return ai.sp;
}
const toolCd={};   // ferramentas fabricadas há pouco (não repete)
function pickTool(){if(typeof TOOL_RECIPES==='undefined'||typeof OWN==='undefined')return null;const st=store();
  for(const r of TOOL_RECIPES){if(OWN[r.tool]||(toolCd[r.tool]||0)>tnow())continue;
    if(Object.keys(r.inp).every(k=>(st[k]||0)>=r.inp[k]))return r;}
  return null;}
function pickCraft(){const st=store();
  for(const n of CRAFTS){const r=RECIPES.find(q=>q.n===n);if(!r)continue;if((st[r.out[0]]||0)>=(r.out[0]===6&&RULES.build&&RULES.bcost?160:40))continue;   // tábuas: junta mais quando há obras para pagar
    if(Object.keys(r.inp).every(k=>(st[k]||0)>=r.inp[k]*2))return r;}   // só fabrica se sobrar o dobro: guarda matéria-prima
  return null;}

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
