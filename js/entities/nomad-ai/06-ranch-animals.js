// PARTE 6/9 — Condução por corda, entrada no curral, alimentação e rotina dos animais.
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
  if(!p){if(now<RANCH.nextSite)return false;RANCH.nextSite=now+60;const diag={reasons:{},tested:0};p=findSite(diag);if(!p){ranchDiagToast(diag);return false;}RANCH.pen=p;}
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