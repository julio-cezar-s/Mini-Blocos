/* MiniBlocos · Nômades inteligentes: cada nômade tem um OFÍCIO e uma rotina.
   🪓 lenhador (derruba árvores) · ⛏️ minerador (pedra e minérios) · 🎣 pescador · 🧺 coletor (maçãs e abóboras) · 🔨 artesão (fabrica na bancada e assa peixe na fogueira)
   Rotina: de dia trabalham e levam o que juntaram para o BAÚ DA ALDEIA (na praça, ao lado da bancada); no fim da tarde se reúnem na fogueira;
   à noite dormem em casa. Fogem dos predadores para a fogueira. Desviam de obstáculos (paredes, água, buracos), pulam degraus de 1 bloco e desistem de alvos inalcançáveis.
   Eles dão ao jogador comida pronta (peixe assado, maçã) e o baú pode ser aberto por você (madeira, tábuas, cercas, pedra, minérios...).
   Carregue DEPOIS de js/entities/nomads.js (e depois do sound.js/leash.js, se usar) e ANTES de js/main.js. No multijogador eles não mexem nos blocos. */
(function(){
if(typeof VILLAGE==='undefined'||!VILLAGE||!SPEC.nomad)return;

// ---------- ajustes ----------
const WALK=1.8,RUN=3.2;      // multiplicadores da velocidade (1 = o andar lento original)
const VR=VILLAGE.R?VILLAGE.R+4:21;   // raio protegido da vila (blocos): ninguém corta nem minera aqui
const SEARCH=VR+32;           // até que distância da praça procuram trabalho
const CAP={lenhador:8,minerador:6,pescador:3,coletor:4,artesao:0};   // quanto carregam antes de levar ao baú
const CRAFTS=['Tábua','Cerca','Pedra lapidada','Fogueira'];            // receitas (nomes de RECIPES) que o artesão sabe fazer
const QUOTA={tree:2,rock:24};   // por nômade e por dia: evita desmatar a região e esburacar as montanhas
const JOBS=['lenhador','minerador','pescador','coletor','artesao'];
const ICON={lenhador:'🪓',minerador:'⛏️',pescador:'🎣',coletor:'🧺',artesao:'🔨'};
const rnd=Math.random,CX=VILLAGE.cx,CZ=VILLAGE.cz,Y0=VILLAGE.y0,TAU2=Math.PI*2;
const online=()=>noSave||(typeof netOn!=='undefined'&&netOn);
const hour=()=>typeof dayT==='number'?(dayT*24)%24:12;
const tnow=()=>performance.now()/1000;
const phase=()=>{const h=hour();return(h>=6.2&&h<17.5)?'work':(h>=17.5&&h<21)?'social':'sleep';};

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
const floorOK=(x,y,z)=>{const t=get(x,y-1,z);return t>0&&t!==8&&solid(x,y-1,z);};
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
// o caminho numa direção está livre até 'dist' blocos? (amostras de 0,8 em 0,8: o corpo tem ~0,85 de largura, então não passa nada entre elas)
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
function segClear(p,q,ok){const dx=q.x-p.x,dz=q.z-p.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.5)),r=SPEC.nomad.r/S+.3,hh=SPEC.nomad.hh/S,y=Math.min(p.y,q.y)+.01;   // r maior: o atalho precisa passar com folga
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
function release(a){const t=a.ai&&a.ai.tg;if(t&&claims.get(t.key)===a)claims.delete(t.key);if(a.ai)a.ai.tg=null;}
const free=(k,a)=>(!claims.has(k)||claims.get(k)===a)&&!isBad(k);
const fruitCd=new Map();

// ---------- procura de alvos ----------
function scanArea(fn){const R=SEARCH,x0=Math.max(2,Math.floor(CX-R)),x1=Math.min(W-3,Math.floor(CX+R)),z0=Math.max(2,Math.floor(CZ-R)),z1=Math.min(D-3,Math.floor(CZ+R));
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
const DUR={tree:3.4,rock:2.4,fish:9,fruit:2.6,pumpkin:1.6};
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
  else if(tg.kind==='pumpkin'){if(B[idx(tg.bx,tg.by,tg.bz)]===40){B[idx(tg.bx,tg.by,tg.bz)]=0;commit([[tg.bx,tg.by,tg.bz]]);gain(a,40,1);if(tg.farm)regrow.push({x:tg.bx,y:tg.by,z:tg.bz,t:tnow()+150+rnd()*60});}}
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
    default:g.add(bx(.05,.4,.05,w,0,-.78,.04));g.add(bx(.2,.1,.12,m,0,-.98,.04));}
  arm.add(g);a.ai.arm=arm;}
function pose(a,dt){const ai=a.ai;if(!ai)return;
  if(ai.lb){const d=Math.hypot(a.x-P.x,a.z-P.z);ai.lb.visible=d<14;}
  if(!ai.arm)return;const t=performance.now()/1000;
  if(ai.st==='work'){const j=ai.job;
    if(j==='pescador')ai.arm.rotation.x=-1.0+Math.sin(t*1.5)*.06;
    else if(j==='coletor')ai.arm.rotation.x=-.7+Math.sin(t*5)*.35;
    else ai.arm.rotation.x=-.5-(.5+.5*Math.sin(t*9))*1.2;}}

function danger(a){for(const b of animals){const s=SPEC[b.k];if(!s||!s.pred)continue;if(Math.abs(b.y-a.y)<8&&Math.hypot(b.x-a.x,b.z-a.z)<13)return true;}return false;}
function setIdle(a){const ai=a.ai;release(a);ai.st='idle';ai.cool=1+rnd()*2;ai.pi=undefined;ai.pd=1e9;ai.sk=0;ai.wt=0;ai.vi=0;ai.pp=null;ai.lg=null;}
// ponto de passeio válido: chão livre (sem árvore, pedra, parede ou água) — tenta várias vezes
function spotOK(x,z){const xi=Math.floor(x),zi=Math.floor(z);if(!inb(xi,zi)||wet(x,z))return false;const y=topY(xi,zi)+1;return standOK(xi,y,zi)&&standOK(Math.floor(x+.5),y,zi)&&standOK(Math.floor(x-.5),y,zi)&&standOK(xi,y,Math.floor(z+.5))&&standOK(xi,y,Math.floor(z-.5));}
function wander(a,R0,R1){let p=null;for(let i=0;i<10;i++){const ang=rnd()*TAU2,r=R0+rnd()*(R1-R0);p={x:CX+Math.sin(ang)*r,z:CZ+Math.cos(ang)*r};if(spotOK(p.x,p.z))return p;}return{x:CX+(rnd()-.5)*4,z:CZ+3+rnd()*2};}

function think(a,dt){
  if(a.flee>.02){if(a.ai){a.ai.st='idle';release(a);}return 1;}   // levou pancada: foge como antes
  tickFarm();
  const ai=a.ai||newAI(a);ai.dt=dt;ai.t+=dt;ai.sp=WALK;
  const ph=phase(),live=typeof playing!=='undefined'&&playing&&hp>0,pd=Math.hypot(P.x-a.x,P.z-a.z);

  // presente para o jogador
  ai.gift=Math.max(0,(ai.gift||0)-dt);
  if(live&&pd<3.2&&ai.gift<=0&&(FOOD.cooked>0||FOOD.apples>0)&&ai.gw===undefined)ai.gw=1.6;
  if(ai.gw!==undefined){ai.gw-=dt;a.mv=false;a.th=Math.atan2(P.x-a.x,P.z-a.z);
    if(ai.gw<=0){ai.gw=undefined;ai.gift=150+rnd()*60;
      if(FOOD.cooked>0&&(rnd()<.6||FOOD.apples<=0)){const n=Math.min(FOOD.cooked,1+Math.floor(rnd()*2));FOOD.cooked-=n;cooked+=n;toast('🍖 '+a.nm+' te deu '+n+(n>1?' peixes assados!':' peixe assado!'));}
      else if(FOOD.apples>0){const n=Math.min(FOOD.apples,1+Math.floor(rnd()*2));FOOD.apples-=n;apples+=n;toast('🍎 '+a.nm+' te deu '+n+(n>1?' maçãs!':' maçã!'));}}
    return 1;}

  // perigo: corre para a fogueira da praça
  if(ai.st!=='panic'&&danger(a)&&dVil(a.x,a.z)>5){release(a);ai.st='panic';ai.safeT=0;ai.pi=undefined;}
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
      if(ai.job==='lenhador'&&canEdit&&ai.q<QUOTA.tree)tg=findTree(a,false);
      else if(ai.job==='minerador'&&canEdit&&ai.q<QUOTA.rock)tg=findRock(a);
      else if(ai.job==='pescador')tg=findShore(a);
      else if(ai.job==='coletor')tg=(canEdit&&findPumpkin(a))||findTree(a,true);
      else if(ai.job==='artesao'){
        if(FOOD.fish>0){ai.tg={kind:'cook',key:'cook',x:CX,z:CZ,stand:{x:CX,z:CZ+1.6,y:cy}};ai.st='goto';ai.pd=1e9;ai.sk=0;break;}   // peixe primeiro (vira presente)
        const rc=chestOK()?pickCraft():null;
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
    default:setIdle(a);}
  return ai.sp;
}
function pickCraft(){const st=store();
  for(const n of CRAFTS){const r=RECIPES.find(q=>q.n===n);if(!r)continue;if((st[r.out[0]]||0)>=40)continue;
    if(Object.keys(r.inp).every(k=>(st[k]||0)>=r.inp[k]*2))return r;}   // só fabrica se sobrar o dobro: guarda matéria-prima
  return null;}

// ---------- liga na atualização dos animais ----------
const _updA=updA;
updA=function(a,dt){
  if(a.k!=='nomad'||a.rider){_updA(a,dt);return;}
  let mult=1;
  try{mult=think(a,dt)||1;}catch(e){warn(e);if(a.ai){try{release(a);}catch(_){}a.ai.st='idle';}mult=1;}
  a.tt=Math.max(a.tt||0,.5);            // impede o passeio aleatório dos animais: quem decide é a IA
  if(!(a.flee>0))a.flee=1e-4;          // pula a lógica antiga de "cumprimentar / voltar para a aldeia"
  const s=SPEC.nomad,o=s.v;s.v=o*mult;
  try{_updA(a,dt);}finally{s.v=o;}
  try{pose(a,dt);}catch(e){warn(e);}
};
window.NOMAD_AI={FOOD,CHEST,BENCH,claims};
})();
