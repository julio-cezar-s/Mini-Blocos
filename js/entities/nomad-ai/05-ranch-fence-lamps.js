// PARTE 5/9 — Construção atômica da cerca, portão e instalação dos dois lampiões.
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