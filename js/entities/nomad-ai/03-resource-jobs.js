// PARTE 3/9 — Trabalhos, coleta de recursos, depósito e inicialização dos nômades.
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